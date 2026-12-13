const { controlService, getServiceStatus, probeHealth, safeStatus, SERVICES } = require('../services/serviceControlService');
const { listOperations } = require('../services/operationService');

async function executeServiceAction(req, res) {
  const { serviceName, action } = req.params;
  res.locals.auditResource = serviceName;
  try {
    const before = await safeStatus(serviceName);
    const { operation, result, replay } = await controlService(serviceName, action, {
      actor: req.user, idempotencyKey: req.headers['idempotency-key'], correlationId: req.correlationId
    });
    res.locals.auditDiff = JSON.stringify({ antes: before.activeState, depois: (result || operation.result)?.activeState ?? null });
    if (replay) res.locals.auditReason = `Repetição da operação ${operation.id}: nenhuma nova execução.`;
    return res.status(replay ? 200 : 200).json({ serviceName, action, operation, replay, ...(result || operation.result || {}) });
  } catch (error) {
    if (error.cause) console.error('Falha no controle de serviço:', error.cause.message);
    res.locals.auditReason = error.status ? error.message : 'Erro interno ao controlar o serviço.';
    return res.status(error.status || 500).json({
      error: error.status ? error.message : 'Erro interno ao controlar o serviço.', operation: error.operation
    });
  }
}

async function describeService(serviceName) {
  const [status, health] = await Promise.all([safeStatus(serviceName), probeHealth(serviceName)]);
  return { serviceName, ...status, health };
}

async function listServices(req, res) {
  const services = await Promise.all(SERVICES.map(describeService));
  return res.set('Cache-Control', 'no-store').json({ services, collectedAt: new Date().toISOString() });
}

async function getService(req, res) {
  const { serviceName } = req.params;
  if (!SERVICES.includes(serviceName)) return res.status(404).json({ error: 'Serviço não gerenciado.' });
  const [detail, operations] = await Promise.all([
    describeService(serviceName),
    listOperations({ resourceType: 'service', resourceId: serviceName, actorId: req.user.role === 'admin' ? undefined : req.user.id, limit: 20 })
  ]);
  return res.set('Cache-Control', 'no-store').json({ ...detail, operations, collectedAt: new Date().toISOString() });
}

module.exports = { executeServiceAction, listServices, getService, getServiceStatus };
