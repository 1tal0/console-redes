const operations = require('../services/operationService');
const { reconcileServiceOperation } = require('../services/serviceControlService');
const { reconcileConfigOperation } = require('../services/configService');
const { reconcileDhcpOperation } = require('../services/dhcpService');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RESOURCE = /^[a-z0-9_.-]{1,40}$/;

function scope(user) {
  return user.role === 'admin' ? undefined : user.id;
}

async function list(req, res) {
  const { resourceType, resourceId, limit } = req.query;
  if ((resourceType !== undefined && !RESOURCE.test(resourceType)) || (resourceId !== undefined && !RESOURCE.test(resourceId))) {
    return res.status(400).json({ error: 'Filtro inválido.' });
  }
  const rows = await operations.listOperations({ resourceType, resourceId, actorId: scope(req.user), limit });
  return res.set('Cache-Control', 'no-store').json({ operations: rows });
}

async function find(req, res) {
  if (!UUID.test(req.params.id)) return res.status(400).json({ error: 'Operação inválida.' });
  const operation = await operations.findOperation(req.params.id);
  if (!operation || (scope(req.user) !== undefined && operation.actor !== req.user.username)) {
    return res.status(404).json({ error: 'Operação não encontrada.' });
  }
  return res.set('Cache-Control', 'no-store').json(operation);
}

// Reconciliação antes de repetir (seção 6, item 4): consulta o estado real do recurso.
async function reconcile(req, res) {
  if (!UUID.test(req.params.id)) return res.status(400).json({ error: 'Operação inválida.' });
  const current = await operations.findOperation(req.params.id);
  if (!current || (req.user.role !== 'admin' && current.actor !== req.user.username)) {
    return res.status(404).json({ error: 'Operação não encontrada.' });
  }
  res.locals.auditResource = `${current.resourceType}/${current.resourceId}`;
  const probe = current.resourceType === 'dhcp' ? reconcileDhcpOperation
    : current.action.startsWith('config.') ? reconcileConfigOperation : reconcileServiceOperation;
  try {
    const operation = await operations.reconcile(current.id, probe);
    res.locals.auditReason = `Operação ${operation.id}: ${current.state} → ${operation.state}.`;
    return res.json(operation);
  } catch (error) {
    res.locals.auditReason = 'Reconciliação sem resposta do recurso; operação continua com resultado desconhecido.';
    return res.status(error.status || 502).json({ error: 'Não foi possível consultar o estado real; a operação continua com resultado desconhecido.' });
  }
}

module.exports = { list, find, reconcile };
