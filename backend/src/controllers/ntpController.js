const { listNtp, readTelemetry, runAction, changeNtp } = require('../services/ntpService');

function validId(value) {
  return typeof value === 'string' && /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value));
}

function failure(res, error) {
  const status = error.status || 500;
  const message = error.status ? error.message : 'Não foi possível concluir a operação NTP.';
  res.locals.auditReason = message;
  res.locals.completeConfigAudit?.(status);
  return res.status(status).json({ error: message });
}

async function read(req, res) {
  const { before } = req.query;
  if (before !== undefined && !validId(before)) return res.status(400).json({ error: 'Cursor inválido.' });
  try {
    return res.set('Cache-Control', 'no-store').json(await listNtp(before && Number(before)));
  } catch (error) {
    return failure(res, error);
  }
}

async function telemetry(req, res) {
  try {
    return res.set('Cache-Control', 'no-store').json(await readTelemetry());
  } catch (error) {
    return failure(res, error);
  }
}

async function action(req, res) {
  res.locals.deferConfigAudit = true;
  try {
    const result = await runAction(req.body?.action);
    res.locals.auditReason = result.message ? `${result.action}: ${result.message}` : result.action;
    res.locals.auditPartial = result.partial;
    res.locals.completeConfigAudit?.(200);
    return res.json(result);
  } catch (error) {
    return failure(res, error);
  }
}

const mutate = operation => async (req, res) => {
  const { versionId } = req.params;
  if (operation === 'restore' && !validId(versionId)) {
    return res.status(400).json({ error: 'Versão inválida.' });
  }
  res.locals.deferConfigAudit = true;
  try {
    const result = await changeNtp(operation, req.body, Number(versionId), req.user.username, req.get('Idempotency-Key'));
    const detail = result.difference
      ? (result.difference.directive ? `${result.difference.directive} ${result.difference.subnet}` : `${result.difference.kind} ${result.difference.host}`)
      : `Backup anterior à operação #${versionId}.`;
    if (result.difference) res.locals.auditDiff = JSON.stringify({ operacao: operation, ...result.difference });
    res.locals.auditReason = `Versão #${result.id}. ${detail}`;
    res.locals.completeConfigAudit?.(201);
    return res.status(201).json(result);
  } catch (error) {
    return failure(res, error);
  }
};

function exportSamples(req, res) {
  const phases = new Map([['baseline', 'Referência'], ['offline', 'Indisponibilidade'], ['recovery', 'Recuperação']]);
  const rows = req.body?.rows;
  if (!Array.isArray(rows) || !rows.length || rows.length > 720) {
    return res.status(400).json({ error: 'Envie de 1 a 720 amostras.' });
  }
  const lines = ['utc,tempo_s,fase,offset_ms,stratum,sincronizado'];
  for (const row of rows) {
    if (!Array.isArray(row) || row.length !== 6) return res.sendStatus(400);
    const [at, elapsed, phase, offset, stratum, sync] = row;
    if (typeof at !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(at)
        || !Number.isFinite(Date.parse(at)) || !Number.isFinite(elapsed) || elapsed < 0
        || !phases.has(phase) || (offset !== null && !Number.isFinite(offset))
        || (stratum !== null && (!Number.isInteger(stratum) || stratum < 0 || stratum > 16))
        || typeof sync !== 'boolean') return res.status(400).json({ error: 'Amostra inválida.' });
    lines.push([at, elapsed.toFixed(2), phases.get(phase), offset, stratum, sync ? 'sim' : 'não'].join(','));
  }
  res.locals.auditReason = String(rows.length) + ' amostra(s) exportada(s).';
  return res.set('Cache-Control', 'no-store').attachment('experimento-ntp.csv').type('text/csv').send(lines.join('\n'));
}

module.exports = { read, telemetry, action, mutate, exportSamples };
