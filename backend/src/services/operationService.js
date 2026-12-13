// Contrato de execução da seção 6 (p.4): registrar a solicitação antes da execução,
// impedir repetição acidental e concorrência no mesmo recurso, distinguir
// solicitada / em execução / concluída / falha / resultado desconhecido e reconciliar.
const { randomUUID } = require('node:crypto');
const { run, get, all, transaction } = require('../database/dbAsync');
const { sanitize } = require('../utils/sanitize');

const STATES = ['requested', 'running', 'succeeded', 'failed', 'unknown'];
const ACTIVE = ['requested', 'running', 'unknown'];
const KEY = /^[A-Za-z0-9_-]{8,80}$/;

let ready;
function ensureSchema() {
  ready ??= (async () => {
    await run(`CREATE TABLE IF NOT EXISTS operations (
      id TEXT PRIMARY KEY,
      correlation_id TEXT,
      idempotency_key TEXT,
      actor_id INTEGER,
      actor_username TEXT,
      resource_type TEXT NOT NULL,
      resource_id TEXT NOT NULL,
      action TEXT NOT NULL,
      state TEXT NOT NULL CHECK(state IN ('requested','running','succeeded','failed','unknown')),
      params_sanitized TEXT,
      result TEXT,
      error TEXT,
      requested_at TEXT NOT NULL,
      started_at TEXT,
      finished_at TEXT,
      duration_ms INTEGER
    )`);
    await run(`CREATE UNIQUE INDEX IF NOT EXISTS operations_idempotency
      ON operations(actor_id, idempotency_key) WHERE idempotency_key IS NOT NULL`);
    // Uma única operação ativa por recurso: o bloqueio sobrevive a reinício.
    await run(`CREATE UNIQUE INDEX IF NOT EXISTS operations_one_active
      ON operations(resource_type, resource_id) WHERE state IN ('requested','running','unknown')`);
    await run('CREATE INDEX IF NOT EXISTS operations_resource ON operations(resource_type, resource_id, requested_at)');
    // Operações interrompidas por reinício do backend passam a resultado desconhecido.
    await run(`UPDATE operations SET state = 'unknown', error = 'Backend reiniciado durante a execução.'
      WHERE state IN ('requested','running')`);
  })();
  return ready;
}

function operationError(status, message, extra = {}) {
  return Object.assign(new Error(message), { status, ...extra });
}

function publicOperation(row) {
  if (!row) return null;
  const parse = value => { try { return value ? JSON.parse(value) : null; } catch { return null; } };
  return {
    id: row.id, correlationId: row.correlation_id, resourceType: row.resource_type, resourceId: row.resource_id,
    action: row.action, state: row.state, actor: row.actor_username, params: parse(row.params_sanitized),
    result: parse(row.result), error: row.error, requestedAt: row.requested_at, startedAt: row.started_at,
    finishedAt: row.finished_at, durationMs: row.duration_ms
  };
}

function validateKey(idempotencyKey) {
  if (idempotencyKey === undefined || idempotencyKey === null) return null;
  if (typeof idempotencyKey !== 'string' || !KEY.test(idempotencyKey)) {
    throw operationError(400, 'Idempotency-Key inválida (8 a 80 caracteres alfanuméricos, - ou _).');
  }
  return idempotencyKey;
}

// Registra a solicitação. Devolve { operation, replay } — replay=true quando a mesma chave já foi usada.
async function begin({ actor, resourceType, resourceId, action, idempotencyKey, correlationId, params }) {
  await ensureSchema();
  const key = validateKey(idempotencyKey);
  return transaction(async tx => {
    if (key) {
      const previous = await tx.get('SELECT * FROM operations WHERE actor_id IS ? AND idempotency_key = ?', [actor?.id ?? null, key]);
      if (previous) {
        if (previous.resource_type !== resourceType || previous.resource_id !== resourceId || previous.action !== action) {
          throw operationError(422, 'Idempotency-Key já usada em outra operação.');
        }
        return { operation: publicOperation(previous), replay: true };
      }
    }
    const active = await tx.get(`SELECT * FROM operations WHERE resource_type = ? AND resource_id = ?
      AND state IN ('requested','running','unknown')`, [resourceType, resourceId]);
    if (active) {
      throw operationError(409, active.state === 'unknown'
        ? 'Há uma operação com resultado desconhecido neste recurso. Reconcilie antes de repetir.'
        : 'Já existe uma operação em andamento neste recurso.', { operation: publicOperation(active) });
    }
    const id = randomUUID();
    await tx.run(`INSERT INTO operations (id, correlation_id, idempotency_key, actor_id, actor_username,
      resource_type, resource_id, action, state, params_sanitized, requested_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'requested', ?, ?)`,
    [id, correlationId ?? null, key, actor?.id ?? null, actor?.username ?? 'SYSTEM', resourceType, resourceId,
      action, params === undefined ? null : JSON.stringify(sanitize(params)), new Date().toISOString()]);
    return { operation: publicOperation(await tx.get('SELECT * FROM operations WHERE id = ?', [id])), replay: false };
  });
}

async function markRunning(id) {
  await run(`UPDATE operations SET state = 'running', started_at = ? WHERE id = ? AND state = 'requested'`,
    [new Date().toISOString(), id]);
}

async function finish(id, state, { result, error } = {}) {
  if (!['succeeded', 'failed', 'unknown'].includes(state)) throw new Error(`Estado final inválido: ${state}`);
  const finishedAt = new Date().toISOString();
  await run(`UPDATE operations SET state = ?, result = ?, error = ?, finished_at = ?,
      duration_ms = CAST((julianday(?) - julianday(COALESCE(started_at, requested_at))) * 86400000 AS INTEGER)
    WHERE id = ?`,
  [state, result === undefined ? null : JSON.stringify(sanitize(result)), error ?? null, finishedAt, finishedAt, id]);
  return publicOperation(await get('SELECT * FROM operations WHERE id = ?', [id]));
}

// Executa o ciclo completo: requested → running → (verify) → succeeded|failed|unknown.
// execute() lança erro com .unknown=true quando a execução remota pode ter ocorrido (timeout).
async function execute(descriptor, executeFn, verifyFn) {
  const { operation, replay } = await begin(descriptor);
  if (replay) return { operation, replay: true };
  await markRunning(operation.id);
  let outcome;
  try {
    outcome = await executeFn(operation);
  } catch (error) {
    if (error.unknown) {
      const final = await finish(operation.id, 'unknown', { error: error.message });
      throw Object.assign(error, { operation: final, status: error.status || 504 });
    }
    const final = await finish(operation.id, 'failed', { error: error.message });
    throw Object.assign(error, { operation: final });
  }
  let verified = outcome;
  if (verifyFn) {
    try {
      verified = await verifyFn(outcome, operation);
    } catch (error) {
      if (error.confirmed) {
        // A verificação observou o estado real e ele contradiz a ação: falha confirmada.
        const final = await finish(operation.id, 'failed', { result: error.status ?? outcome, error: error.message });
        throw Object.assign(error, { operation: final, status: 502 });
      }
      const final = await finish(operation.id, 'unknown', { result: outcome, error: `Verificação posterior falhou: ${error.message}` });
      throw Object.assign(operationError(502, 'A ação foi enviada, mas o estado real não pôde ser confirmado.'), { operation: final });
    }
  }
  return { operation: await finish(operation.id, 'succeeded', { result: verified }), result: verified, replay: false };
}

// Reconcilia uma operação com resultado desconhecido consultando o estado real.
// probeFn(operation) devolve { state: 'succeeded'|'failed', result } ou lança erro (continua unknown).
async function reconcile(id, probeFn) {
  await ensureSchema();
  const row = await get('SELECT * FROM operations WHERE id = ?', [id]);
  if (!row) throw operationError(404, 'Operação não encontrada.');
  if (row.state !== 'unknown') return publicOperation(row);
  const observed = await probeFn(publicOperation(row));
  return finish(id, observed.state, { result: observed.result, error: observed.state === 'failed' ? observed.error || 'Efeito não observado no recurso.' : null });
}

async function findOperation(id) {
  await ensureSchema();
  return publicOperation(await get('SELECT * FROM operations WHERE id = ?', [id]));
}

async function listOperations({ resourceType, resourceId, actorId, limit = 50 } = {}) {
  await ensureSchema();
  const where = [];
  const args = [];
  if (resourceType) { where.push('resource_type = ?'); args.push(resourceType); }
  if (resourceId) { where.push('resource_id = ?'); args.push(resourceId); }
  if (actorId !== undefined) { where.push('actor_id = ?'); args.push(actorId); }
  const rows = await all(`SELECT * FROM operations ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY requested_at DESC LIMIT ?`, [...args, Math.min(Math.max(Number(limit) || 50, 1), 200)]);
  return rows.map(publicOperation);
}

module.exports = {
  STATES, ACTIVE, ensureSchema, begin, markRunning, finish, execute, reconcile, findOperation, listOperations,
  publicOperation, operationError
};
