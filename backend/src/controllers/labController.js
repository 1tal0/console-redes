const labService = require('../services/labService');

async function overview(req, res) {
  try {
    const data = await labService.getOverview();
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: 'Falha ao consultar o Laboratório.' });
  }
}

function history(req, res) {
  try {
    res.json({ instances: labService.getHistory() });
  } catch {
    res.status(500).json({ error: 'Falha ao consultar o histórico do Laboratório.' });
  }
}

function sendOperationError(res, error) {
  const reason = error.status ? error.message : 'Falha ao executar operação do Laboratório.';
  res.locals.auditReason = reason;
  res.status(error.status || 500).json({ error: reason });
}

async function provision(req, res) {
  try {
    const { profileId, ownerUsername = req.user.username, ttlMinutes } = req.body || {};
    const actor = req.user.username;
    const record = await labService.requestProvision({
      profileId,
      ownerUsername,
      actor,
      ttlMinutes,
    });
    res.locals.auditResource = record.instanceName;
    res.status(202).json(record);
  } catch (err) {
    sendOperationError(res, err);
  }
}

async function power(req, res) {
  try {
    const actor = req.user.username;
    const vm = await labService.controlPower(req.params.name, req.body?.action, actor);
    res.json(vm);
  } catch (err) {
    sendOperationError(res, err);
  }
}

async function remove(req, res) {
  try {
    const actor = req.user.username;
    const result = await labService.destroyInstance(req.params.name, actor);
    res.json(result);
  } catch (err) {
    sendOperationError(res, err);
  }
}

module.exports = {
  overview,
  history,
  provision,
  power,
  remove,
};