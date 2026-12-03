const { randomBytes, createHash } = require('node:crypto');

const problem = (status, message) => Object.assign(new Error(message), { status });

function configOperations(table, sql, helper, commit) {
  let executing = false;
  async function reconcile() {
    const row = await sql('get', `SELECT * FROM ${table} WHERE status IN ('running','unknown')`);
    if (!row || executing) return row;
    // Another API process may still be dispatching. The helper lock serializes inspection.
    if (row.status === 'running' && Date.now() - Date.parse(row.created_at.replace(' ', 'T') + 'Z') < 310000) return row;
    try {
      const receipt = await helper({ operation: 'reconcile', key: row.operation_key });
      if (receipt.state === 'applied') await commit(row.id, receipt.result);
      else if (receipt.state === 'failed') {
        await sql('run', `UPDATE ${table} SET status='failed' WHERE id=?`, [row.id]);
      } else throw new Error('Unconfirmed');
      return null;
    } catch {
      await sql('run', `UPDATE ${table} SET status='unknown' WHERE id=? AND status='running'`, [row.id]);
      return row;
    }
  }

  async function execute(payload, username, requestId) {
    if (requestId != null && !/^[a-f0-9]{32}$/.test(requestId)) throw problem(400, 'Identificador de solicitação inválido.');
    const pending = await reconcile();
    if (pending) throw problem(409, `Operação #${pending.id} pendente de confirmação. Atualize o histórico antes de repetir.`);
    const signature = createHash('sha256').update(JSON.stringify(payload)).digest('hex');
    if (requestId) {
      const prior = await sql('get', `SELECT * FROM ${table} WHERE created_by=? AND request_id=?`, [username, requestId]);
      if (prior) {
        if (signature !== prior.signature) throw problem(409, 'Identificador já usado para outra solicitação.');
        if (prior.status === 'applied') return JSON.parse(prior.response);
        throw problem(409, `Operação #${prior.id} já encerrada com falha.`);
      }
    }
    const key = randomBytes(16).toString('hex');
    let id;
    let dispatched = false;
    executing = true;
    try {
      try {
        id = await sql('run', `INSERT INTO ${table}
          (operation,created_by,status,operation_key,request_id,signature) VALUES (?,?,'running',?,?,?)`,
          [payload.operation, username, key, requestId ?? null, signature]);
      } catch (err) {
        if (err.code === 'SQLITE_CONSTRAINT') throw problem(409, 'Outra solicitação foi registrada. Atualize o histórico.');
        throw err;
      }
      // A protocol probe prevents an older installed helper from applying an untracked write.
      const probe = await helper({ operation: 'protocol' }).catch(() => ({}));
      if (probe.version !== 1) throw problem(412, 'Verifique a instalação e a versão do auxiliar no Debian.');
      dispatched = true;
      const result = await helper({ ...payload, key });
      return await commit(id, result);
    } catch (err) {
      if (!id) throw err;
      const refused = !dispatched || (err.status >= 400 && err.status < 500);
      await sql('run', `UPDATE ${table} SET status=? WHERE id=?`, [refused ? 'failed' : 'unknown', id]);
      if (refused) throw err;
      throw problem(503, `Resultado desconhecido da operação #${id}. Atualize o histórico para reconciliar com o Debian.`);
    } finally {
      executing = false;
    }
  }
  return { execute, reconcile };
}

module.exports = { configOperations };
