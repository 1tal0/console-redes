const { getConfig, getPostfixQueue, applyConfig, restoreConfig } = require('../services/configService');

function positiveId(value) {
  const id = Number(value);
  return typeof value === 'string' && /^[1-9]\d*$/.test(value) && Number.isSafeInteger(id) ? id : null;
}

function errorResponse(error, res) {
  const status = error.status || 500;
  const message = error.status ? error.message : 'Erro ao consultar ou gravar configurações.';
  res.locals.auditReason = error.versionId ? `Versão #${error.versionId}: ${message}` : message;
  res.locals.completeConfigAudit?.(status);
  return res.status(status).json({ error: message, versionId: error.versionId, operation: error.operation });
}

async function readConfig(req, res) {
  const { before } = req.query;
  if (before !== undefined && !positiveId(before)) {
    return res.status(400).json({ error: 'Cursor de versões inválido.' });
  }
  try {
    return res.set('Cache-Control', 'no-store').json(await getConfig(req.params.service, positiveId(before)));
  } catch (error) {
    return errorResponse(error, res);
  }
}

async function queue(req, res) {
  try {
    return res.set('Cache-Control', 'no-store').json(await getPostfixQueue());
  } catch (error) {
    return errorResponse(error, res);
  }
}

function context(req) {
  return { actor: req.user, idempotencyKey: req.headers['idempotency-key'], correlationId: req.correlationId };
}

async function mutate(res, operation) {
  res.locals.deferConfigAudit = true;
  try {
    const result = await operation();
    res.locals.auditReason = `Versão ${result.version.version_number} (ID ${result.version.id}).${result.newConnectionVerified ? ' Nova conexão SSH confirmada.' : ''}`;
    res.locals.auditDiff = JSON.stringify({ antes: result.version.previous_value, depois: result.version.applied_value,
      parametro: result.version.parameter_key });
    res.locals.completeConfigAudit?.(201);
    return res.status(201).json(result);
  } catch (error) {
    return errorResponse(error, res);
  }
}

function updateConfig(req, res) {
  if (!req.body || Object.keys(req.body).length !== 1 || !Object.hasOwn(req.body, 'value')) {
    return res.status(400).json({ error: 'Envie somente o campo numérico value.' });
  }
  return mutate(res, () => applyConfig(req.params.service, req.body.value, req.user.username, context(req)));
}

function restoreVersion(req, res) {
  const id = positiveId(req.params.versionId);
  if (!id) return res.status(400).json({ error: 'ID de versão inválido.' });
  return mutate(res, () => restoreConfig(req.params.service, id, req.user.username, context(req)));
}

module.exports = { readConfig, queue, updateConfig, restoreVersion };
