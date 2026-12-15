const { recordAuditEvent } = require('../services/auditService');
const { SERVICES } = require('../services/serviceControlService');

const SERVICE_ACTIONS = new Map([['start', 'Iniciar serviço'], ['stop', 'Parar serviço'], ['restart', 'Reiniciar serviço']]);
// Leituras repetidas pelas telas (startPolling, sessão a cada 15 s, métricas a cada 5 s). A primeira carga e as
// atualizações pedidas pelo usuário são auditadas normalmente (seção 7.3: ações iniciadas por usuários). As repetições
// automáticas chegam com X-Console-Polling: 1 e só entram na trilha quando recusadas ou com falha. O cabeçalho só tem
// efeito nas rotas GET marcadas abaixo; nunca em alterações, exportações, credenciais, logs ou auditoria.
const POLLING_HEADER = 'x-console-polling';
const ROUTES = [
  ['GET', /^\/lab\/overview$/, 'Laboratório', 'Consultar laboratório', { quietWhenPolling: true }],
  ['GET', /^\/lab\/history$/, 'Laboratório', 'Consultar histórico de VMs', { quietWhenPolling: true }],
  ['GET', /^\/lab\/logs$/, 'Laboratório', 'Consultar logs do agente', { quietWhenPolling: true }],
  ['GET', /^\/lab\/metrics$/, 'Laboratório', 'Consultar métricas medidas', { quietWhenPolling: true }],
  ['GET', /^\/lab\/tasks\/([^/]+)$/, 'Laboratório', 'Acompanhar tarefa'],
  ['GET', /^\/lab\/instances\/([^/]+)\/transitions$/, 'Laboratório', 'Consultar transições'],
  ['GET', /^\/lab\/instances\/([^/]+)\/connection$/, 'Laboratório', 'Obter dados de conexão'],
  ['POST', /^\/lab\/instances$/, 'Laboratório', 'Solicitar VM'],
  ['POST', /^\/lab\/instances\/([^/]+)\/start$/, 'Laboratório', 'Iniciar VM'],
  ['POST', /^\/lab\/instances\/([^/]+)\/stop$/, 'Laboratório', 'Desligar VM'],
  ['DELETE', /^\/lab\/instances\/([^/]+)$/, 'Laboratório', 'Excluir VM'],
  ['GET', /^\/lab\/quotas\/([^/]+)$/, 'Laboratório', 'Consultar cota'],
  ['PUT', /^\/lab\/quotas\/([^/]+)$/, 'Laboratório', 'Alterar cota'],
  ['POST', /^\/ntp\/export$/, 'NTP', 'Exportar amostras CSV'],
  ['GET', /^\/ntp$/, 'NTP', 'Consultar estado do Chrony'],
  // Coleta automática da tela NTP (a cada ~5 s): só recusas e falhas vão para a trilha, para que as ações
  // administrativas não fiquem soterradas por leituras rotineiras bem-sucedidas.
  ['GET', /^\/ntp\/telemetry$/, 'NTP', 'Coletar telemetria', { onlyUnsuccessful: true }],
  ['POST', /^\/ntp\/sources$/, 'NTP', 'Adicionar fonte'],
  ['DELETE', /^\/ntp\/sources$/, 'NTP', 'Remover fonte'],
  ['POST', /^\/ntp\/clients$/, 'NTP', 'Adicionar regra de cliente'],
  ['DELETE', /^\/ntp\/clients$/, 'NTP', 'Remover regra de cliente'],
  ['POST', /^\/ntp\/action$/, 'NTP', 'Executar ação operacional'],
  ['POST', /^\/ntp\/restore\/[^/]+$/, 'NTP', 'Restaurar configuração'],
  ['GET', /^\/dhcp$/, 'DHCP', 'Consultar configuração', { quietWhenPolling: true }],
  ['GET', /^\/dhcp\/leases$/, 'DHCP', 'Consultar concessões', { quietWhenPolling: true }],
  ['POST', /^\/dhcp\/reservations$/, 'DHCP', 'Criar reserva'],
  ['PUT', /^\/dhcp\/reservations$/, 'DHCP', 'Alterar reserva'],
  ['DELETE', /^\/dhcp\/reservations$/, 'DHCP', 'Excluir reserva'],
  ['POST', /^\/dhcp\/restore\/[^/]+$/, 'DHCP', 'Restaurar configuração'],
  ['GET', /^\/dns$/, 'DNS', 'Consultar zonas', { quietWhenPolling: true }],
  ['GET', /^\/dns\/query$/, 'DNS', 'Testar resolução'],
  ['POST', /^\/dns$/, 'DNS', 'Criar registro'],
  ['PUT', /^\/dns$/, 'DNS', 'Alterar registro'],
  ['DELETE', /^\/dns$/, 'DNS', 'Excluir registro'],
  ['POST', /^\/dns\/restore$/, 'DNS', 'Restaurar zonas'],
  ['POST', /^\/auth\/login$/, 'Sessão', 'Entrar'],
  ['POST', /^\/auth\/logout$/, 'Sessão', 'Sair'],
  ['GET', /^\/auth\/me$/, 'Sessão', 'Consultar sessão', { quietWhenPolling: true }],
  ['GET', /^\/metrics$/, 'Observabilidade', 'Coletar métricas', { quietWhenPolling: true }],
  ['GET', /^\/servers$/, 'Observabilidade', 'Consultar servidores', { quietWhenPolling: true }],
  ['POST', /^\/services\/[^/]+\/[^/]+$/, 'Serviços', 'Controlar serviço'],
  ['GET', /^\/services$/, 'Serviços', 'Consultar estado e saúde dos serviços', { quietWhenPolling: true }],
  ['GET', /^\/services\/[^/]+$/, 'Serviços', 'Consultar serviço', { quietWhenPolling: true }],
  ['GET', /^\/operations$/, 'Serviços', 'Consultar operações', { quietWhenPolling: true }],
  ['GET', /^\/operations\/[^/]+$/, 'Serviços', 'Acompanhar operação'],
  ['POST', /^\/operations\/[^/]+\/reconcile$/, 'Serviços', 'Reconciliar operação'],
  ['GET', /^\/configs\/postfix\/queue$/, 'Serviços', 'Consultar fila do Postfix'],
  ['GET', /^\/configs\/[^/]+$/, 'Serviços', 'Consultar configuração'],
  ['PUT', /^\/configs\/[^/]+$/, 'Serviços', 'Aplicar configuração'],
  ['POST', /^\/configs\/[^/]+\/restore\/[^/]+$/, 'Serviços', 'Restaurar configuração'],
  ['GET', /^\/files$/, 'FTP', 'Listar arquivos'],
  ['POST', /^\/files\/upload$/, 'FTP', 'Enviar arquivo'],
  ['GET', /^\/files\/download\/[^/]+$/, 'FTP', 'Baixar arquivo'],
  ['GET', /^\/files\/integrity\/[^/]+$/, 'FTP', 'Verificar integridade'],
  ['GET', /^\/mail$/, 'Correio', 'Listar mensagens'],
  ['GET', /^\/mail\/message$/, 'Correio', 'Ler mensagem'],
  ['POST', /^\/mail\/send$/, 'Correio', 'Enviar mensagem'],
  ['GET', /^\/ssh\/info$/, 'SSH', 'Consultar servidor'],
  ['POST', /^\/ssh\/hostname$/, 'SSH', 'Alterar e restaurar hostname'],
  ['GET', /^\/logs$/, 'Logs', 'Consultar logs'],
  ['GET', /^\/logs\/sources$/, 'Logs', 'Listar fontes de log'],
  ['GET', /^\/users$/, 'Usuários', 'Listar usuários'],
  ['POST', /^\/users$/, 'Usuários', 'Criar usuário'],
  ['PUT', /^\/users\/([0-9]+)$/, 'Usuários', 'Atualizar usuário'],
  ['DELETE', /^\/users\/([0-9]+)$/, 'Usuários', 'Excluir usuário'],
  ['GET', /^\/audit$/, 'Auditoria', 'Consultar auditoria'],
  ['GET', /^\/health$/, 'API', 'Verificar disponibilidade']
];

function decodeSegment(segment) {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

function describeRequest(method, path) {
  for (const [verb, pattern, module, label, options = {}] of ROUTES) {
    if (method !== verb && !(method === 'HEAD' && verb === 'GET')) continue;
    const match = pattern.exec(path.toLowerCase());
    if (!match) continue;
    if (options.onlyUnsuccessful) return { module, action: label, resource: 'chrony.service', onlyUnsuccessful: true };
    const described = describeMatch(module, label, match, path);
    return options.quietWhenPolling ? { ...described, quietWhenPolling: true } : described;
  }
  return { module: 'API', action: 'Requisição sem ação catalogada' };
}

function describeMatch(module, label, match, path) {
  if (module === 'Laboratório') {
    return { module, action: label, resource: match[1] ? decodeSegment(path.split('/')[3]) : null };
  }
  if (module === 'DNS') return { module, action: label, resource: 'empresa.test / 100.168.192.in-addr.arpa' };
  if (module === 'DHCP') return { module, action: label, resource: 'enp0s8 / 192.168.100.0/24' };
  if (module === 'NTP') return { module, action: label, resource: 'chrony.service' };
  if (module === 'Serviços') {
    const [, scope, service, action] = path.split('/').map(decodeSegment);
    return {
      module,
      action: scope.toLowerCase() === 'services' ? SERVICE_ACTIONS.get(action) || label : label,
      resource: SERVICES.includes(service) ? service : null
    };
  }
  return { module, action: label, resource: match[1] && `Usuário #${match[1].slice(0, 20)}` };
}

function classify(status, interrupted, partial) {
  if (interrupted) return 'interrompido';
  if (status === 401 || status === 403) return 'negado';
  if (status >= 400) return 'falha';
  return partial ? 'parcial' : 'sucesso';
}

function auditRequest(req, res, next) {
  if (req.method === 'OPTIONS') return next();
  const event = describeRequest(req.method, req.path.replace(/\/$/, ''));
  const automatic = req.headers?.[POLLING_HEADER] === '1';
  const start = process.hrtime.bigint();
  const sourceIp = req.ip;

  let recorded = false;
  function record(interrupted, status = interrupted && !res.headersSent ? null : res.statusCode) {
    if (recorded) return;
    recorded = true;
    const outcome = classify(status, interrupted, res.locals.auditPartial);
    const { onlyUnsuccessful, quietWhenPolling, ...fields } = event;
    if (outcome === 'sucesso' && (onlyUnsuccessful || (quietWhenPolling && automatic))) return;
    const actor = req.user;
    recordAuditEvent({
      ...fields,
      occurredAt: new Date().toISOString(),
      actor,
      attemptedUsername: actor ? null : res.locals.auditAttemptedUsername,
      resource: res.locals.auditResource ?? event.resource,
      outcome,
      reason: interrupted ? 'Conexão encerrada antes de concluir a resposta.' : res.locals.auditReason,
      method: req.method,
      httpStatus: status,
      durationMs: Number((process.hrtime.bigint() - start) / 1000000n),
      sourceIp,
      correlationId: req.correlationId,
      diff: res.locals.auditDiff
    });
  }

  res.locals.completeConfigAudit = (status) => {
    if (res.locals.deferConfigAudit) record(false, status);
  };
  res.once('finish', () => record(false));
  res.once('close', () => {
    if (!res.writableFinished && !res.locals.deferConfigAudit) record(true);
  });
  return next();
}

module.exports = { auditRequest };
