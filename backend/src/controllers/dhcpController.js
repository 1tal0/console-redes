const { listDhcp, listLeases, changeDhcp } = require('../services/dhcpService');

function validId(value) {
  return typeof value === 'string' && /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value));
}

function failure(res, error) {
  const status = error.status || 500;
  const message = error.status ? error.message : 'Não foi possível concluir a operação DHCP.';
  res.locals.auditReason = message;
  res.locals.completeConfigAudit?.(status);
  return res.status(status).json({ error: message });
}

async function read(req, res) {
  const { before } = req.query;
  if (before !== undefined && !validId(before)) return res.status(400).json({ error: 'Cursor inválido.' });
  try {
    return res.set('Cache-Control', 'no-store').json(await listDhcp(before && Number(before)));
  } catch (error) {
    return failure(res, error);
  }
}

async function leases(req, res) {
  try {
    return res.set('Cache-Control', 'no-store').json(await listLeases());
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
    const result = await changeDhcp(operation, req.body, Number(versionId), req.user.username,
      { actor: req.user, idempotencyKey: req.headers['idempotency-key'], correlationId: req.correlationId });
    res.locals.auditDiff = result.difference ? JSON.stringify(result.difference) : undefined;
    const difference = result.difference ? JSON.stringify(result.difference) : `Backup anterior à operação #${versionId}.`;
    res.locals.auditReason = `Versão #${result.id}. ${difference}`;
    res.locals.completeConfigAudit?.(201);
    return res.status(201).json(result);
  } catch (error) {
    return failure(res, error);
  }
};

module.exports = { read, leases, mutate };
