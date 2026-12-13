const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { posix } = require('node:path');
const db = require('../database/init');
const { getServiceStatus } = require('./serviceControlService');
const operations = require('./operationService');

const execFileAsync = promisify(execFile);
const HELPER = '/usr/local/sbin/console-redes-config';
const BACKUP_DIR = '/var/backups/console-redes';
const LEGACY_BACKUP_DIR = '/var/backups/console-n2';
const CONFIGS = new Map([
  ['vsftpd', { key: 'max_clients', min: 5, max: 200 }],
  ['postfix', { key: 'message_size_limit', min: 1048576, max: 52428800 }],
  ['dovecot', { key: 'mail_max_userip_connections', min: 2, max: 50 }],
  ['ssh', { key: 'MaxAuthTries', min: 2, max: 10 }]
]);
const ERRORS = {
  config_missing: 'Arquivo de configuração ausente no Debian. Verifique a instalação do serviço.',
  backup_missing: 'O backup desta versão não está disponível no Debian.',
  invalid_config: 'A configuração não passou na validação.',
  ineffective_value: 'A configuração não produziu o valor solicitado.',
  busy: 'Já existe uma operação de configuração para este serviço.',
  unhealthy: 'O serviço não ficou ativo. A configuração anterior foi restaurada.',
  apply_failed: 'Falha ao aplicar a configuração. A configuração anterior foi restaurada.',
  rollback_failed: 'Falha na reversão automática. Verifique o serviço pelo console local.',
  unsafe_file: 'O arquivo ou diretório de configuração não atende aos requisitos de segurança.'
};

function configError(status, message, versionId) {
  return Object.assign(new Error(message), { status, versionId });
}

function definition(service) {
  const config = CONFIGS.get(service);
  if (!config) throw configError(400, 'Serviço de configuração não permitido.');
  return config;
}

function callHelper(payload) {
  return new Promise((resolve, reject) => {
    const child = execFile('/usr/bin/sudo', ['-n', HELPER], { timeout: 360000, maxBuffer: 8192 }, (error, stdout) => {
      if (error) {
        return reject(Object.assign(configError(error.killed ? 504 : 502, error.killed
          ? 'O auxiliar de configuração não respondeu a tempo; resultado desconhecido.'
          : 'Falha ao executar o auxiliar local de configuração.'), { helperTimeout: Boolean(error.killed) }));
      }
      try {
        return resolve(JSON.parse(stdout));
      } catch {
        return reject(configError(502, 'Resposta inválida do auxiliar local de configuração.'));
      }
    });
    child.stdin.on('error', () => {});
    child.stdin.end(JSON.stringify(payload));
  });
}

function throwHelperError(result, versionId) {
  if (result.status) {
    throw configError(result.status, ERRORS[result.reason] || 'Falha no auxiliar local de configuração.', versionId);
  }
}

function query(method, sql, params) {
  return new Promise((resolve, reject) => {
    db[method](sql, params, function (error, rows) {
      if (error) return reject(error);
      return resolve(method === 'run' ? this.lastID : rows);
    });
  });
}

async function getPostfixQueue() {
  try {
    const { stdout } = await execFileAsync('/usr/sbin/postqueue', ['-p'], {
      timeout: 10000, maxBuffer: 8 * 1024 * 1024, env: { LC_ALL: 'C' }
    });
    if (stdout.trim() === 'Mail queue is empty') return { requests: 0, sizeKiB: 0 };
    const summary = stdout.trimEnd().split('\n').at(-1).match(/^--\s+(\d+)\s+Kbytes\s+in\s+(\d+)\s+Requests?\.?$/i);
    if (!summary) throw new Error('Unrecognized summary');
    return { sizeKiB: Number(summary[1]), requests: Number(summary[2]) };
  } catch {
    throw configError(502, 'Não foi possível consultar o resumo da fila do Postfix.');
  }
}

async function getConfig(service, before = null) {
  const parameter = definition(service);
  const [current, versions, queue] = await Promise.all([
    callHelper({ service, operation: 'read' }).catch(() => ({ reason: 'helper_failed', status: 502 })),
    query('all', `SELECT id, version_number, parameter_key, previous_value, applied_value,
      status, created_by, created_at FROM service_config_versions
      WHERE service_name = ? AND version_number < COALESCE(?, 9223372036854775807)
      ORDER BY version_number DESC LIMIT 51`, [service, before]),
    service === 'postfix' ? getPostfixQueue().catch(() => ({ unavailable: true })) : undefined
  ]);
  const state = current.state ?? await getServiceStatus(service).catch(() => null);
  return {
    service, parameter, value: current.value ?? null, state, queue,
    readError: current.status ? ERRORS[current.reason] || 'Não foi possível ler o valor atual.' : null,
    versions: versions.slice(0, 50),
    nextBefore: versions.length > 50 ? versions[49].version_number : null
  };
}

async function saveVersion(service, config, payload, username) {
  const id = await query('run', `INSERT INTO service_config_versions
    (service_name, version_number, parameter_key, applied_value, status, created_by)
    SELECT ?, COALESCE(MAX(version_number), 0) + 1, ?, ?, 'failed', ?
    FROM service_config_versions WHERE service_name = ?`,
  [service, config.key, payload.value == null ? null : String(payload.value), username, service]);

  let result;
  try {
    result = await callHelper({ service, ...payload });
  } catch (error) {
    error.versionId = id;
    throw error;
  }
  const status = result.status ? 'failed' : payload.operation === 'restore' ? 'reverted' : 'applied';
  try {
    await query('run', `UPDATE service_config_versions
      SET previous_value = ?, applied_value = COALESCE(?, applied_value), backup_path = ?, status = ?
      WHERE id = ?`, [result.previousValue ?? null, result.appliedValue ?? null, result.backupPath ?? null, status, id]);
  } catch {
    throw configError(500, 'Falha ao finalizar o histórico. Confira o estado e os backups no console local.', id);
  }
  throwHelperError(result, id);
  const version = await query('get', `SELECT id, version_number, parameter_key, previous_value, applied_value,
    status, created_by, created_at FROM service_config_versions WHERE id = ?`, [id]);
  return { service, state: result.state, version };
}

// Mesmo contrato da seção 6 e mesmo bloqueio persistente do ciclo de vida do serviço.
function withOperation(service, action, context, params, work) {
  return operations.execute({
    actor: context.actor, resourceType: 'service', resourceId: service, action, idempotencyKey: context.idempotencyKey,
    correlationId: context.correlationId, params
  }, async () => {
    try {
      return await work();
    } catch (error) {
      // O auxiliar não respondeu: o arquivo pode ter sido alterado (resultado desconhecido).
      if (error.helperTimeout) throw Object.assign(error, { unknown: true });
      throw error;
    }
  });
}

// SSH: após aplicar e validar a sintaxe, uma nova conexão autenticada por chave precisa funcionar
// (seção 5.3, p.3). Se não funcionar, a versão anterior é restaurada automaticamente.
async function confirmSshConnection(versionId, username) {
  const { verifySshConnection } = require('./sshService');
  try {
    await verifySshConnection();
    return true;
  } catch (connectionError) {
    const version = await query('get', 'SELECT backup_path FROM service_config_versions WHERE id = ?', [versionId]);
    if (version?.backup_path) {
      await saveVersion('ssh', definition('ssh'), { operation: 'restore', backup: posix.basename(version.backup_path),
        legacy: posix.dirname(version.backup_path) === LEGACY_BACKUP_DIR }, `${username} (reversão automática)`).catch(() => {});
    }
    throw configError(502, `A nova conexão SSH falhou após a alteração (${connectionError.message}). A configuração anterior foi restaurada.`, versionId);
  }
}

async function applyConfig(service, value, username, context = {}) {
  const config = definition(service);
  if (!Number.isInteger(value) || value < config.min || value > config.max) {
    throw configError(400, `O valor deve ser um número inteiro entre ${config.min} e ${config.max}.`);
  }
  const { result } = await withOperation(service, 'config.apply', { actor: context.actor ?? { username }, ...context },
    { [config.key]: value }, async () => {
      const saved = await saveVersion(service, config, { operation: 'apply', value }, username);
      if (service === 'ssh') saved.newConnectionVerified = await confirmSshConnection(saved.version.id, username);
      return saved;
    });
  return result;
}

async function restoreConfig(service, versionId, username, context = {}) {
  const config = definition(service);
  const { result } = await withOperation(service, 'config.restore', { actor: context.actor ?? { username }, ...context },
    { versionId }, async () => {
      const version = await query('get', `SELECT backup_path FROM service_config_versions
        WHERE id = ? AND service_name = ? AND status IN ('applied', 'reverted')`, [versionId, service]);
      if (!version?.backup_path) throw configError(404, 'Versão restaurável não encontrada para este serviço.');
      const backup = posix.basename(version.backup_path);
      const directory = posix.dirname(version.backup_path);
      if (directory !== BACKUP_DIR && directory !== LEGACY_BACKUP_DIR) {
        throw configError(500, 'Caminho de backup inválido no histórico.');
      }
      const saved = await saveVersion(service, config, { operation: 'restore', backup, legacy: directory === LEGACY_BACKUP_DIR }, username);
      if (service === 'ssh') saved.newConnectionVerified = await confirmSshConnection(saved.version.id, username);
      return saved;
    });
  return result;
}

// Reconciliação de uma alteração com resultado desconhecido: compara o valor efetivo lido no Debian.
async function reconcileConfigOperation(operation) {
  const config = definition(operation.resourceId);
  const current = await callHelper({ service: operation.resourceId, operation: 'read' });
  if (current.status) throw configError(502, 'Não foi possível ler o valor atual.');
  const expected = operation.params?.[config.key];
  if (operation.action === 'config.apply' && expected !== undefined) {
    const ok = Number(current.value) === Number(expected);
    return { state: ok ? 'succeeded' : 'failed', result: { value: current.value }, error: ok ? null : `Valor efetivo ${current.value} ≠ ${expected}.` };
  }
  return { state: 'failed', result: { value: current.value }, error: 'Restauração sem confirmação: confira o histórico de versões antes de repetir.' };
}

module.exports = { getConfig, getPostfixQueue, applyConfig, restoreConfig, reconcileConfigOperation };
