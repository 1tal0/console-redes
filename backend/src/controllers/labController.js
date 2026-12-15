const { getLabService } = require('../services/labService');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function fail(res, error) {
  const status = error.status || 500;
  const message = error.status ? error.message : 'Falha ao executar a operação do Laboratório.';
  if (!error.status) console.error('Laboratório:', error.message);
  res.locals.auditReason = message;
  return res.status(status).json({ error: message });
}

const handle = fn => async (req, res) => {
  try {
    return await fn(req, res);
  } catch (error) {
    return fail(res, error);
  }
};

function instanceId(req) {
  const { id } = req.params;
  if (!UUID.test(id)) throw Object.assign(new Error('Identificador de instância inválido.'), { status: 400 });
  return id;
}

module.exports = {
  overview: handle(async (req, res) => res.set('Cache-Control', 'no-store').json(await getLabService().overview(req.user))),
  history: handle(async (req, res) => res.json({ instances: await getLabService().history(req.user) })),
  logs: handle(async (req, res) => res.set('Cache-Control', 'no-store').json(await getLabService().agentLogs(req.user, req.query))),
  metrics: handle(async (req, res) => res.set('Cache-Control', 'no-store').json(await getLabService().metrics(req.user))),
  transitions: handle(async (req, res) => res.json({ transitions: await getLabService().transitions(req.user, instanceId(req)) })),
  task: handle(async (req, res) => {
    if (!UUID.test(req.params.operationId)) return res.status(400).json({ error: 'Operação inválida.' });
    return res.json(await getLabService().task(req.user, req.params.operationId));
  }),
  connection: handle(async (req, res) => {
    const id = instanceId(req);
    const data = await getLabService().connection(req.user, id);
    res.locals.auditResource = data.name;
    res.locals.auditReason = 'Dados de conexão RDP entregues ao usuário autorizado (credencial não registrada).';
    return res.set('Cache-Control', 'no-store').json(data);
  }),
  provision: handle(async (req, res) => {
    const { profileId, ownerId, ttlMinutes, requestId } = req.body || {};
    const result = await getLabService().requestInstance(req.user, { profileId, ownerId, ttlMinutes, requestId }, req.correlationId);
    res.locals.auditResource = result.instance.name;
    res.locals.auditDiff = JSON.stringify({ antes: null, depois: { perfil: result.instance.profileId, proprietario: result.instance.owner,
      vcpu: result.instance.assigned.vcpu, ramMb: result.instance.assigned.ramMb, validadeMin: result.instance.ttlMinutes } });
    if (result.replay) res.locals.auditReason = 'Repetição da mesma solicitação (requestId): nenhuma VM nova.';
    return res.status(result.replay ? 200 : 202).json(result);
  }),
  action: type => handle(async (req, res) => {
    const instance = await getLabService().enqueue(req.user, instanceId(req), type, req.correlationId);
    res.locals.auditResource = instance.name;
    return res.status(202).json(instance);
  }),
  getQuota: handle(async (req, res) => res.json(await getLabService().getQuota(req.user, Number(req.params.userId)))),
  setQuota: handle(async (req, res) => {
    const result = await getLabService().setQuota(req.user, Number(req.params.userId), req.body || {}, req.correlationId);
    res.locals.auditResource = `Usuário #${result.userId}`;
    res.locals.auditDiff = JSON.stringify({ antes: result.before, depois: result.after });
    return res.json(result);
  })
};
