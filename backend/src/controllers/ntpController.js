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
    const result = await changeNtp(operation, req.body, Number(versionId), req.user.username);
    const detail = result.difference
      ? `${result.difference.kind} ${result.difference.host}`
      : `Backup anterior à operação #${versionId}.`;
    res.locals.auditReason = `Versão #${result.id}. ${detail}`;
    res.locals.completeConfigAudit?.(201);
    return res.status(201).json(result);
  } catch (error) {
    return failure(res, error);
  }
};

module.exports = { read, telemetry, action, mutate };
