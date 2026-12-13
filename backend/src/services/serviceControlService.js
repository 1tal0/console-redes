const { execFile } = require('node:child_process');
const net = require('node:net');
const { promisify } = require('node:util');
const operations = require('./operationService');

const execFileAsync = promisify(execFile);
const SYSTEMCTL = '/bin/systemctl';
const SERVICES = Object.freeze(['apache2', 'vsftpd', 'postfix', 'dovecot', 'ssh']);
const ACTIONS = ['start', 'stop', 'restart'];
const HOST = process.env.SERVICES_HOST || '192.168.100.10';

// Saúde de aplicação (seção 5, p.3): resposta do protocolo, não apenas o estado do systemd.
const HEALTH = {
  apache2: { port: 80, send: 'HEAD / HTTP/1.0\r\nHost: site.empresa.test\r\n\r\n', expect: /^HTTP\/1\.[01] [23]\d\d/, label: 'HTTP 80' },
  vsftpd: { port: 21, expect: /^220[ -]/, label: 'FTP 21 (banner 220)' },
  postfix: { port: 25, expect: /^220[ -]/, label: 'SMTP 25 (banner 220)' },
  dovecot: { port: 143, expect: /^\* OK/, label: 'IMAP 143 (* OK)' },
  ssh: { port: 22, expect: /^SSH-2\.0-/, label: 'SSH 22 (banner SSH-2.0)' }
};

function controlError(status, message, cause) {
  return Object.assign(new Error(message, { cause }), { status });
}

function validateService(serviceName) {
  if (!SERVICES.includes(serviceName)) throw controlError(400, 'Serviço não permitido.');
}

// Quatro estados distintos (seção 5, p.3): ativo, inativo, falha e desconhecido.
function mapState(activeState) {
  switch (activeState) {
    case 'active': return 'ativo';
    case 'inactive': return 'inativo';
    case 'failed': return 'falha';
    case 'activating':
    case 'deactivating':
    case 'reloading':
    case 'refreshing': return 'em transição';
    default: return 'desconhecido';
  }
}

const UNKNOWN_STATUS = Object.freeze({ state: 'desconhecido', activeState: 'unknown', subState: 'sem resposta' });

async function getServiceStatus(serviceName) {
  validateService(serviceName);
  const { stdout } = await execFileAsync(
    SYSTEMCTL, ['show', serviceName, '-p', 'Id', '-p', 'ActiveState', '-p', 'SubState', '-p', 'MainPID', '-p', 'ActiveEnterTimestamp'],
    { timeout: 5000 }
  );
  const properties = Object.fromEntries(stdout.trim().split(/\r?\n/).map(line => {
    const index = line.indexOf('=');
    return [line.slice(0, index), line.slice(index + 1)];
  }));
  if (!properties.ActiveState || !properties.SubState) throw new Error('Resposta incompleta do systemctl show.');
  return {
    unit: properties.Id || `${serviceName}.service`,
    state: mapState(properties.ActiveState),
    activeState: properties.ActiveState,
    subState: properties.SubState,
    mainPid: Number(properties.MainPID) || null,
    since: properties.ActiveEnterTimestamp || null
  };
}

async function safeStatus(serviceName) {
  try {
    return await getServiceStatus(serviceName);
  } catch {
    return { ...UNKNOWN_STATUS, unit: `${serviceName}.service` };
  }
}

function probeHealth(serviceName, { host = HOST, timeoutMs = 3000 } = {}) {
  validateService(serviceName);
  const { port, send, expect, label } = HEALTH[serviceName];
  const started = process.hrtime.bigint();
  return new Promise(resolve => {
    const socket = net.createConnection({ host, port, timeout: timeoutMs });
    let buffer = '';
    const finish = (healthy, detail) => {
      socket.destroy();
      resolve({ healthy, check: label, detail, latencyMs: Number((process.hrtime.bigint() - started) / 1000000n), checkedAt: new Date().toISOString() });
    };
    socket.once('connect', () => { if (send) socket.write(send); });
    socket.on('data', chunk => {
      buffer += chunk.toString('latin1');
      if (buffer.includes('\n')) finish(expect.test(buffer), buffer.split(/\r?\n/)[0].slice(0, 80));
    });
    socket.once('timeout', () => finish(false, 'sem resposta no tempo limite'));
    socket.once('error', error => finish(false, error.code || 'erro de conexão'));
  });
}

const EXPECTED = { start: ['active'], restart: ['active'], stop: ['inactive', 'failed'] };

async function waitFor(serviceName, action, { attempts = 10, delayMs = 1000 } = {}) {
  let status;
  for (let i = 0; i < attempts; i += 1) {
    status = await getServiceStatus(serviceName);
    if (EXPECTED[action].includes(status.activeState)) return status;
    if (!['activating', 'deactivating', 'reloading'].includes(status.activeState)) break;
    await new Promise(resolve => setTimeout(resolve, delayMs));
  }
  return status;
}

// Fluxo da seção 6: registra antes, executa com conta técnica (sudo restrito), consulta de novo
// e só então conclui; em timeout, resultado desconhecido até a reconciliação.
async function controlService(serviceName, action, context = {}) {
  validateService(serviceName);
  if (!ACTIONS.includes(action)) throw controlError(400, 'Ação não permitida.');
  return operations.execute({
    actor: context.actor, resourceType: 'service', resourceId: serviceName, action,
    idempotencyKey: context.idempotencyKey, correlationId: context.correlationId, params: { serviceName, action }
  }, async () => {
    try {
      await execFileAsync('/usr/bin/sudo', ['-n', SYSTEMCTL, action, serviceName], { timeout: context.timeoutMs ?? 120000 });
    } catch (error) {
      if (error.killed) {
        throw Object.assign(controlError(504, 'Tempo limite atingido: a ação pode ter sido executada. Resultado desconhecido até a reconciliação.', error), { unknown: true });
      }
      throw controlError(500, 'Falha ao executar a ação no serviço.', error);
    }
  }, async () => {
    const status = await waitFor(serviceName, action);
    if (!EXPECTED[action].includes(status.activeState)) {
      throw Object.assign(controlError(502, `O serviço ficou em ${status.activeState}/${status.subState} após ${action}.`), { confirmed: true, status });
    }
    return status;
  });
}

// Reconciliação: o estado real do systemd decide se a operação teve efeito.
async function reconcileServiceOperation(operation) {
  const status = await getServiceStatus(operation.resourceId);
  const done = EXPECTED[operation.action]?.includes(status.activeState);
  return { state: done ? 'succeeded' : 'failed', result: status,
    error: done ? null : `Estado observado ${status.activeState}/${status.subState} não corresponde a ${operation.action}.` };
}

module.exports = {
  SERVICES, HEALTH, mapState, getServiceStatus, safeStatus, probeHealth, controlService, reconcileServiceOperation, UNKNOWN_STATUS
};
