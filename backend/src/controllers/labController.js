const labService = require('../services/labService');

async function overview(req, res) {
  try {
    const data = await labService.getOverview();
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: 'Falha ao consultar o Laboratório.' });
  }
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
    res.status(202).json(record);
  } catch (err) {
    res.status(err.status || 500).json({ error: err.status ? err.message : 'Falha ao executar operação do Laboratório.' });
  }
}

async function power(req, res) {
  try {
    const actor = req.user.username;
    const vm = await labService.controlPower(req.params.name, req.body?.action, actor);
    res.json(vm);
  } catch (err) {
    res.status(err.status || 500).json({ error: err.status ? err.message : 'Falha ao executar operação do Laboratório.' });
  }
}

async function remove(req, res) {
  try {
    const actor = req.user.username;
    const result = await labService.destroyInstance(req.params.name, actor);
    res.json(result);
  } catch (err) {
    res.status(err.status || 500).json({ error: err.status ? err.message : 'Falha ao executar operação do Laboratório.' });
  }
}

module.exports = {
  overview,
  provision,
  power,
  remove,
};