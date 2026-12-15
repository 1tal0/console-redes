// Laboratório virtual sob demanda (seções 8.3 e 8.3.1, p.7–8).
// Admissão transacional com cota e idempotência, tarefas persistidas por etapa,
// reconciliação com o VirtualBox (via vdi-agent) e autorização por proprietário.
const crypto = require('node:crypto');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const dbAsync = require('../database/dbAsync');
const { createLabSchema, legacyStatePathDefault } = require('../database/labSchema');
const { STATES, COMPUTE_STATES, TERMINAL_STATES, assertTransition } = require('./labStateMachine');
const { recordAuditEvent } = require('./auditService');
const { allowed } = require('./permissions');

const { run, get, all, transaction } = dbAsync;
const STEP_ORDER = ['reserved', 'cloning', 'configuring', 'starting', 'probing', 'done'];

function labError(status, message, extra = {}) {
  return Object.assign(new Error(message), { status, ...extra });
}

function intEnv(name, fallback) {
  const value = Number(process.env[name]);
  return Number.isInteger(value) && value >= 0 ? value : fallback;
}

function loadConfig() {
  return {
    maxVms: intEnv('LAB_MAX_VMS', 2),
    maxVcpu: intEnv('LAB_MAX_VCPU', 4),
    maxRamMb: intEnv('LAB_MAX_RAM_MB', 3072),
    hostMarginMb: intEnv('LAB_HOST_MARGIN_MB', 512),
    userMaxVms: intEnv('LAB_USER_MAX_VMS', 1),
    userMaxVcpu: intEnv('LAB_USER_MAX_VCPU', 2),
    userMaxRamMb: intEnv('LAB_USER_MAX_RAM_MB', 2048),
    defaultTtlMinutes: intEnv('LAB_DEFAULT_TTL_MINUTES', 120),
    ttlWarnMinutes: intEnv('LAB_TTL_WARN_MINUTES', 15),
    readyTimeoutSeconds: intEnv('LAB_READY_TIMEOUT_SECONDS', 600),
    waitHostSeconds: intEnv('LAB_WAIT_HOST_SECONDS', 900),
    stopTimeoutSeconds: intEnv('LAB_STOP_TIMEOUT_SECONDS', 180),
    tickMs: intEnv('LAB_TICK_MS', 5000)
  };
}

function loadCatalog() {
  const file = process.env.LAB_CATALOG_PATH || path.resolve(__dirname, '../../../infra/base-image/catalogo.json');
  const catalog = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!Array.isArray(catalog.images) || !catalog.images.length || !Array.isArray(catalog.profiles)) {
    throw new Error('Catálogo do laboratório inválido.');
  }
  return catalog;
}

// ---------- credenciais (cifradas com chave separada do banco — seção 7.1, p.5) ----------
function credentialKey() {
  const raw = process.env.LAB_CREDENTIAL_KEY || '';
  const key = /^[0-9a-f]{64}$/i.test(raw) ? Buffer.from(raw, 'hex') : Buffer.from(raw, 'base64');
  if (key.length !== 32) throw labError(503, 'Configure LAB_CREDENTIAL_KEY (32 bytes) no ambiente do backend.');
  return key;
}

function encryptSecret(text) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', credentialKey(), iv);
  const data = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map(part => part.toString('base64')).join('.');
}

function decryptSecret(value) {
  const [iv, tag, data] = value.split('.').map(part => Buffer.from(part, 'base64'));
  const decipher = crypto.createDecipheriv('aes-256-gcm', credentialKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

function randomPassword() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  return Array.from(crypto.randomBytes(20), byte => alphabet[byte % alphabet.length]).join('');
}

const RESERVED_ACCOUNTS = new Set(['root', 'daemon', 'bin', 'sys', 'sync', 'games', 'man', 'lp', 'mail', 'news', 'uucp',
  'proxy', 'www-data', 'backup', 'list', 'irc', 'nobody', 'admin', 'administrador', 'sshd', 'xrdp', 'messagebus', 'systemd-network']);

function guestUsername(ownerUsername) {
  let name = String(ownerUsername).toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 24);
  if (!/^[a-z_]/.test(name) || RESERVED_ACCOUNTS.has(name)) name = `u${name}`;
  return name.length >= 3 ? name : `${name}lab`.slice(0, 24);
}

// ---------- comunicação com o agente ----------
// Cliente do agente: TLS validado pela CA interna (NODE_EXTRA_CA_CERTS) e, se configurado,
// fixação da impressão SHA-256 do certificado (VDI_AGENT_CERT_SHA256). Token de serviço no cabeçalho.
function createAgentClient(originUrl, token, { allowHttp = false, pinSha256 = process.env.VDI_AGENT_CERT_SHA256 } = {}) {
  const origin = new URL(originUrl);
  const protocolOk = origin.protocol === 'https:' || (allowHttp && origin.protocol === 'http:');
  if (!protocolOk || origin.username || origin.password || origin.search || origin.hash || origin.pathname !== '/') {
    throw new Error('VDI_AGENT_URL deve conter somente a origem HTTPS do agente.');
  }
  const pin = pinSha256 ? pinSha256.replace(/:/g, '').toUpperCase() : null;
  const transport = origin.protocol === 'https:' ? require('node:https') : require('node:http');
  const tls = require('node:tls');
  return function callAgent(endpoint, { method = 'GET', body, timeoutMs = 15000, headers: extra = {} } = {}) {
    return new Promise((resolve, reject) => {
      const payload = body ? JSON.stringify(body) : null;
      const request = transport.request(new URL(endpoint, origin.origin), {
        method,
        headers: { 'Content-Type': 'application/json', ...extra, ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(payload ? { 'Content-Length': Buffer.byteLength(payload) } : {}) },
        ...(origin.protocol === 'https:' ? {
          minVersion: 'TLSv1.2',
          checkServerIdentity(host, cert) {
            const failure = tls.checkServerIdentity(host, cert);
            if (failure) return failure;
            if (pin && cert.fingerprint256?.replace(/:/g, '').toUpperCase() !== pin) {
              return new Error('Certificado do vdi-agent não corresponde à impressão fixada.');
            }
            return undefined;
          }
        } : {})
      }, response => {
        const chunks = [];
        response.on('data', chunk => chunks.push(chunk));
        response.on('end', () => {
          clearTimeout(timer);
          let data = {};
          try { data = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { /* corpo não JSON */ }
          if (response.statusCode < 200 || response.statusCode >= 300) {
            return reject(Object.assign(new Error(data.error || `HTTP ${response.statusCode} no vdi-agent.`), { kind: 'http', agentStatus: response.statusCode }));
          }
          return resolve(data);
        });
      });
      const timer = setTimeout(() => {
        request.destroy(Object.assign(new Error('Tempo esgotado aguardando o vdi-agent.'), { kind: 'timeout' }));
      }, timeoutMs);
      request.on('error', error => {
        clearTimeout(timer);
        if (error.kind) return reject(error);
        return reject(Object.assign(new Error(/certificado|certificate|self.signed|unable to verify/i.test(error.message)
          ? `Falha de TLS com o vdi-agent: ${error.message}` : 'vdi-agent inacessível.'), { kind: 'unreachable' }));
      });
      if (payload) request.write(payload);
      request.end();
    });
  };
}

function defaultAgent() {
  return createAgentClient(process.env.VDI_AGENT_URL || 'https://192.168.56.1:4443', process.env.VDI_AGENT_TOKEN || '');
}

function defaultProbeRdp(ip, port = 3389) {
  return new Promise(resolve => {
    const socket = net.createConnection({ host: ip, port, timeout: 2000 });
    const finish = ready => { socket.destroy(); resolve(ready); };
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
  });
}

function labAddress(value) {
  return net.isIPv4(value || '') && value.startsWith('192.168.100.')
    && ![0, 10, 20, 255].includes(Number(value.split('.')[3]));
}

function normalizeMac(value) {
  const mac = String(value || '').replace(/[:-]/g, '').toLowerCase();
  return /^[0-9a-f]{12}$/.test(mac) ? mac : null;
}

function discoverAddress(vm, leases, nowSeconds) {
  const mac = normalizeMac(vm.macAddress1);
  if (!mac) return null;
  const active = leases.filter(row => row.active !== false && (!row.expiresAt || row.expiresAt > nowSeconds) && labAddress(row.ip));
  const matches = active.filter(row => normalizeMac(row.mac) === mac);
  if (matches.length === 1) return matches[0].ip;
  if (labAddress(vm.guestIp) && !active.some(row => row.ip === vm.guestIp && normalizeMac(row.mac) !== mac)) return vm.guestIp;
  return null;
}

// =====================================================================================
function createLabService(options = {}) {
  const config = { ...loadConfig(), ...options.config };
  const catalog = options.catalog || loadCatalog();
  const callAgent = options.callAgent || defaultAgent();
  const probeRdp = options.probeRdp || defaultProbeRdp;
  const listLeases = options.listLeases || (async () => (await require('./dhcpService').listLeases()).leases || []);
  const now = options.now || (() => Date.now());
  const iso = () => new Date(now()).toISOString();
  // Contexto só para o log operacional do agente (A15-PEND-004): operação, correlação e motivo da chamada.
  const ctx = (task, purpose, operationId = task?.operation_id) => ({ headers: {
    ...(operationId ? { 'X-Lab-Operation-Id': operationId } : {}),
    ...(task?.correlation_id ? { 'X-Correlation-Id': task.correlation_id } : {}),
    'X-Lab-Purpose': purpose } });
  const profiles = new Map(catalog.profiles.map(profile => [profile.id, profile]));
  const image = catalog.images[0];
  let agentStatus = { online: null, error: null, since: null, checkedAt: null, lastOkAt: null, inventory: null };
  let schema;
  let timer;
  let ticking = false;
  const orphanReported = new Set();
  const missing = new Map();

  function ensureSchema() {
    schema ??= createLabSchema(dbAsync, options.legacyStatePath ?? legacyStatePathDefault()).then(() =>
      // Tarefas interrompidas por reinício do backend: resultado desconhecido até reconciliar.
      run(`UPDATE lab_tasks SET state = 'unknown', error = 'Backend reiniciado durante a execução.'
        WHERE state = 'running'`));
    return schema;
  }

  function audit({ actor, action, resource, outcome = 'sucesso', reason, correlationId, startedAt, diff }) {
    recordAuditEvent({
      occurredAt: iso(),
      actor: typeof actor === 'object' ? actor : { username: actor },
      module: 'Laboratório', action, resource, outcome, reason,
      method: 'TAREFA', durationMs: startedAt ? Math.max(0, now() - Date.parse(startedAt)) : 0,
      correlationId, diff
    });
  }

  async function transition(instance, to, { actor = 'SYSTEM', reason, correlationId, extra = {}, tx = dbAsync } = {}) {
    const changed = assertTransition(instance.state, to);
    const at = iso();
    const assignments = Object.keys(extra).map(key => `${key} = ?`);
    await tx.run(`UPDATE lab_instances SET state = ?, updated_at = ?${assignments.map(a => `, ${a}`).join('')} WHERE id = ?`,
      [to, at, ...Object.values(extra), instance.id]);
    if (changed) {
      await tx.run(`INSERT INTO lab_transitions (instance_id, from_state, to_state, at, correlation_id, actor, reason)
        VALUES (?, ?, ?, ?, ?, ?, ?)`, [instance.id, instance.state, to, at, correlationId ?? null, actor, reason ?? null]);
      audit({ actor, action: `Transição: ${STATES[instance.state]} → ${STATES[to]}`, resource: instance.name,
        outcome: to === 'FAILED' ? 'falha' : 'sucesso', reason, correlationId });
    }
    Object.assign(instance, extra, { state: to, updated_at: at });
    return instance;
  }

  async function setReservation(instanceId, from, to, tx = dbAsync) {
    await tx.run(`UPDATE lab_reservations SET state = ?, updated_at = ? WHERE instance_id = ? AND state IN (${from.map(() => '?').join(',')})`,
      [to, iso(), instanceId, ...from]);
  }

  async function usage(tx, ownerId) {
    const compute = await tx.get(`SELECT COALESCE(SUM(vcpu),0) AS vcpu, COALESCE(SUM(ram_mb),0) AS ram
      FROM lab_reservations WHERE state IN ('reserved','committed') ${ownerId !== undefined ? 'AND owner_id IS ?' : ''}`,
    ownerId !== undefined ? [ownerId] : []);
    const vms = await tx.get(`SELECT COUNT(*) AS count FROM lab_instances WHERE state NOT IN ('DELETED','FAILED')
      ${ownerId !== undefined ? 'AND owner_id IS ?' : ''}`, ownerId !== undefined ? [ownerId] : []);
    return { vcpu: compute.vcpu, ramMb: compute.ram, vms: vms.count };
  }

  async function quotaFor(tx, userId) {
    const row = await tx.get('SELECT * FROM lab_quotas WHERE user_id = ?', [userId]);
    return row
      ? { maxVms: row.max_vms, maxVcpu: row.max_vcpu, maxRamMb: row.max_ram_mb, custom: true }
      : { maxVms: config.userMaxVms, maxVcpu: config.userMaxVcpu, maxRamMb: config.userMaxRamMb, custom: false };
  }

  function canSeeAll(user) {
    return user.role === 'admin';
  }

  function assertAccess(user, instance, permission) {
    if (!allowed(user, permission)) throw labError(403, 'Permissão insuficiente para esta operação.');
    if (!canSeeAll(user) && instance.owner_id !== user.id) {
      throw labError(403, 'A instância pertence a outro usuário.');
    }
  }

  async function findInstance(id) {
    const row = await get('SELECT * FROM lab_instances WHERE id = ?', [id]);
    if (!row) throw labError(404, 'Instância não encontrada.');
    return row;
  }

  function publicInstance(row, task) {
    const expiresAt = row.expires_at;
    const warn = expiresAt && Date.parse(expiresAt) - now() <= config.ttlWarnMinutes * 60000 && !TERMINAL_STATES.includes(row.state);
    return {
      id: row.id, name: row.name, uuid: row.uuid, ownerId: row.owner_id, owner: row.owner_username,
      requestedBy: row.requested_by, image: row.image_id, imageVersion: row.image_version, profileId: row.profile_id,
      assigned: { vcpu: row.vcpu, ramMb: row.ram_mb, diskGb: row.disk_gb },
      state: row.state, stateLabel: STATES[row.state], hostname: row.hostname, mac: row.mac, ip: row.ip,
      rdpReady: Boolean(row.rdp_ready), ttlMinutes: row.ttl_minutes, expiresAt, expiringSoon: Boolean(warn),
      readySeconds: row.ready_seconds, error: row.error, waitingReason: row.waiting_reason,
      agentSeenAt: row.agent_seen_at, createdAt: row.created_at, availableAt: row.available_at,
      deletedAt: row.deleted_at, closureType: row.closure_type, closedBy: row.closed_by,
      task: task ? { operationId: task.operation_id, type: task.type, step: task.step, state: task.state, error: task.error } : null
    };
  }

  // ---------------- admissão (seção 8.3.1, item 5) ----------------
  async function requestInstance(user, { profileId, ownerId, ttlMinutes, requestId }, correlationId) {
    await ensureSchema();
    if (!allowed(user, 'lab.provision')) throw labError(403, 'Permissão insuficiente para solicitar instâncias.');
    if (typeof requestId !== 'string' || !/^[A-Za-z0-9_-]{8,80}$/.test(requestId)) {
      throw labError(400, 'Informe requestId (8 a 80 caracteres alfanuméricos, - ou _).');
    }
    const profile = typeof profileId === 'string' && Object.hasOwn(Object.fromEntries(profiles), profileId) ? profiles.get(profileId) : null;
    if (!profile) throw labError(400, 'Perfil de recursos inválido.');
    const ttl = ttlMinutes === undefined ? config.defaultTtlMinutes : ttlMinutes;
    if (!Number.isInteger(ttl) || ttl < 15 || ttl > 480) throw labError(400, 'Informe uma validade inteira entre 15 e 480 minutos.');
    let owner = { id: user.id, username: user.username };
    if (ownerId !== undefined && ownerId !== user.id) {
      if (user.role !== 'admin') throw labError(403, 'Somente o administrador solicita instância para outro usuário.');
      const row = Number.isSafeInteger(ownerId) ? await get('SELECT id, username, role FROM users WHERE id = ?', [ownerId]) : null;
      if (!row || row.role === 'leitor') throw labError(400, 'Proprietário inexistente ou sem permissão no laboratório.');
      owner = { id: row.id, username: row.username };
    }

    const created = await transaction(async tx => {
      const previous = await tx.get('SELECT * FROM lab_tasks WHERE owner_id IS ? AND request_id = ?', [user.id, requestId]);
      if (previous) {
        return { replay: true, task: previous, instance: await tx.get('SELECT * FROM lab_instances WHERE id = ?', [previous.instance_id]) };
      }
      const global = await usage(tx);
      if (global.vms + 1 > config.maxVms || global.vcpu + profile.cpus > config.maxVcpu || global.ramMb + profile.memoryMb > config.maxRamMb) {
        throw labError(409, `Capacidade do laboratório esgotada (${global.vms}/${config.maxVms} VMs, ${global.vcpu}/${config.maxVcpu} vCPU, ${global.ramMb}/${config.maxRamMb} MiB).`);
      }
      const mine = await usage(tx, owner.id);
      const quota = await quotaFor(tx, owner.id);
      if (mine.vms + 1 > quota.maxVms || mine.vcpu + profile.cpus > quota.maxVcpu || mine.ramMb + profile.memoryMb > quota.maxRamMb) {
        throw labError(409, `Cota do usuário excedida (${mine.vms}/${quota.maxVms} VMs, ${mine.vcpu}/${quota.maxVcpu} vCPU, ${mine.ramMb}/${quota.maxRamMb} MiB).`);
      }
      const id = crypto.randomUUID();
      const operationId = crypto.randomUUID();
      const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
      const tag = guestUsername(owner.username).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10) || 'USER';
      const name = `LAB-${tag}-${suffix}`;
      const at = iso();
      const credential = encryptSecret(randomPassword());
      await tx.run(`INSERT INTO lab_instances (id, name, owner_id, owner_username, requested_by, image_id, image_version,
        profile_id, vcpu, ram_mb, disk_gb, state, hostname, guest_user, credential_enc, ttl_minutes, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'REQUESTED', ?, ?, ?, ?, ?, ?)`,
      [id, name, owner.id, owner.username, user.username, image.id, image.version, profile.id, profile.cpus,
        profile.memoryMb, profile.diskGb || 0, `lab-${name.slice(4).toLowerCase()}`, guestUsername(owner.username),
        credential, ttl, at, at]);
      await tx.run(`INSERT INTO lab_transitions (instance_id, from_state, to_state, at, correlation_id, actor, reason)
        VALUES (?, NULL, 'REQUESTED', ?, ?, ?, ?)`, [id, at, correlationId ?? null, user.username, `Perfil ${profile.id}`]);
      await tx.run(`INSERT INTO lab_reservations (operation_id, instance_id, owner_id, vcpu, ram_mb, state, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 'reserved', ?, ?)`, [operationId, id, owner.id, profile.cpus, profile.memoryMb, at, at]);
      await tx.run(`INSERT INTO lab_tasks (id, operation_id, request_id, owner_id, instance_id, type, step, state,
        actor_username, correlation_id, created_at) VALUES (?, ?, ?, ?, ?, 'provision', 'reserved', 'requested', ?, ?, ?)`,
      [crypto.randomUUID(), operationId, requestId, user.id, id, user.username, correlationId ?? null, at]);
      return { replay: false, task: await tx.get('SELECT * FROM lab_tasks WHERE operation_id = ?', [operationId]),
        instance: await tx.get('SELECT * FROM lab_instances WHERE id = ?', [id]) };
    });
    if (!created.replay) {
      audit({ actor: user, action: 'Reservar recursos e registrar solicitação', resource: created.instance.name,
        reason: `Proprietário ${owner.username}; perfil ${profile.id} (${profile.cpus} vCPU, ${profile.memoryMb} MiB); validade ${ttl} min.`,
        correlationId });
      schedule();
    }
    return { replay: created.replay, instance: publicInstance(created.instance, created.task) };
  }

  async function enqueue(user, instanceId, type, correlationId) {
    await ensureSchema();
    const permission = { start: 'lab.power', stop: 'lab.power', delete: 'lab.delete' }[type];
    const instance = await findInstance(instanceId);
    assertAccess(user, instance, permission);
    const result = await transaction(async tx => {
      const current = await tx.get('SELECT * FROM lab_instances WHERE id = ?', [instanceId]);
      const active = await tx.get(`SELECT * FROM lab_tasks WHERE instance_id = ? AND state IN ('requested','running','unknown')`, [instanceId]);
      if (type === 'delete' && active?.type === 'provision' && active.state === 'requested' && current.state === 'REQUESTED') {
        // Cancelamento antes da clonagem: nada a remover no host.
        await tx.run(`UPDATE lab_tasks SET state = 'failed', error = 'Cancelada pelo usuário.', finished_at = ? WHERE id = ?`, [iso(), active.id]);
        await setReservation(instanceId, ['reserved', 'committed'], 'released', tx);
        await transition(current, 'DELETED', { actor: user.username, reason: 'Solicitação cancelada antes da clonagem.', correlationId,
          extra: { deleted_at: iso(), closure_type: 'CANCELLED', closed_by: user.username, credential_enc: null }, tx });
        return { cancelled: true, instance: current };
      }
      if (active) {
        throw labError(409, active.state === 'unknown'
          ? 'Há uma tarefa com resultado desconhecido nesta instância; aguarde a reconciliação.'
          : 'Já existe uma tarefa em andamento nesta instância.');
      }
      const required = { start: ['STOPPED'], stop: ['AVAILABLE', 'STARTING'], delete: ['AVAILABLE', 'STARTING', 'STOPPED', 'FAILED', 'UNKNOWN'] }[type];
      if (!required.includes(current.state)) throw labError(409, `Ação incompatível com o estado ${STATES[current.state]}.`);
      const operationId = crypto.randomUUID();
      if (type === 'start') {
        // Religar exige nova admissão de CPU/RAM (a reserva é liberada ao desligar).
        const global = await usage(tx);
        if (global.vcpu + current.vcpu > config.maxVcpu || global.ramMb + current.ram_mb > config.maxRamMb) {
          throw labError(409, 'Capacidade de CPU/memória do laboratório esgotada para religar a instância.');
        }
        const mine = await usage(tx, current.owner_id);
        const quota = await quotaFor(tx, current.owner_id);
        if (mine.vcpu + current.vcpu > quota.maxVcpu || mine.ramMb + current.ram_mb > quota.maxRamMb) {
          throw labError(409, 'Cota de CPU/memória do proprietário excedida para religar a instância.');
        }
        await tx.run(`INSERT INTO lab_reservations (operation_id, instance_id, owner_id, vcpu, ram_mb, state, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, 'reserved', ?, ?)`, [operationId, instanceId, current.owner_id, current.vcpu, current.ram_mb, iso(), iso()]);
      }
      await tx.run(`INSERT INTO lab_tasks (id, operation_id, owner_id, instance_id, type, step, state, actor_username,
        correlation_id, created_at) VALUES (?, ?, ?, ?, ?, 'requested', 'requested', ?, ?, ?)`,
      [crypto.randomUUID(), operationId, user.id, instanceId, type, user.username, correlationId ?? null, iso()]);
      return { task: await tx.get('SELECT * FROM lab_tasks WHERE operation_id = ?', [operationId]), instance: current };
    });
    if (!result.cancelled) {
      audit({ actor: user, action: { start: 'Solicitar início', stop: 'Solicitar desligamento', delete: 'Solicitar exclusão' }[type],
        resource: result.instance.name, correlationId });
      schedule();
    } else {
      audit({ actor: user, action: 'Cancelar solicitação', resource: result.instance.name, correlationId });
    }
    const row = await get('SELECT * FROM lab_instances WHERE id = ?', [instanceId]);
    return publicInstance(row, result.task);
  }

  // ---------------- execução das tarefas ----------------
  async function updateTask(task, changes) {
    const keys = Object.keys(changes);
    await run(`UPDATE lab_tasks SET ${keys.map(key => `${key} = ?`).join(', ')} WHERE id = ?`, [...Object.values(changes), task.id]);
    Object.assign(task, changes);
  }

  async function finishTask(task, state, error = null) {
    await updateTask(task, { state, error, finished_at: iso() });
    const instance = await get('SELECT name FROM lab_instances WHERE id = ?', [task.instance_id]);
    audit({ actor: task.actor_username, action: `Tarefa ${task.type}: ${state}`, resource: instance?.name,
      outcome: state === 'succeeded' ? 'sucesso' : state === 'failed' ? 'falha' : 'parcial', reason: error,
      correlationId: task.correlation_id, startedAt: task.started_at || task.created_at });
  }

  function owner(instance) {
    return instance.owner_username;
  }

  // Falha confirmada: remove apenas o clone criado por esta operação e libera a reserva.
  async function failProvision(task, instance, message) {
    let cleanup = 'nenhum recurso parcial no host';
    try {
      const found = await callAgent(`/api/agent/operations/${task.operation_id}`, ctx(task, 'limpeza-parcial'));
      if (found.found) {
        await callAgent(`/api/agent/vms/${encodeURIComponent(found.vm.name)}/delete`, {
          method: 'POST', timeoutMs: 200000, body: { owner: owner(instance), operationId: task.operation_id }, ...ctx(task, 'limpeza-parcial')
        });
        cleanup = `clone parcial ${found.vm.name} removido`;
      }
    } catch (error) {
      cleanup = `limpeza pendente (${error.message}); a reconciliação tentará novamente`;
    }
    await setReservation(instance.id, ['reserved', 'committed'], 'released');
    await transition(instance, 'FAILED', { reason: `${message} Limpeza: ${cleanup}.`, correlationId: task.correlation_id,
      extra: { error: message, rdp_ready: 0, credential_enc: null } });
    await finishTask(task, 'failed', message);
  }

  async function markUnknown(task, instance, error) {
    await updateTask(task, { state: 'unknown', error: error.message });
    if (instance.state !== 'UNKNOWN' && !TERMINAL_STATES.includes(instance.state)) {
      await transition(instance, 'UNKNOWN', { reason: `${error.message} A execução remota pode ter ocorrido.`, correlationId: task.correlation_id });
    }
  }

  async function setStep(task, step) {
    await updateTask(task, { step, state: 'running', step_started_at: iso(), started_at: task.started_at || iso(),
      attempts: step === 'cloning' ? task.attempts + 1 : task.attempts });
  }

  async function runProvision(task, instance) {
    if (task.step === 'reserved') {
      const inventory = await refreshAgent();
      if (!inventory) {
        await run('UPDATE lab_instances SET waiting_reason = ? WHERE id = ?', ['Aguardando o vdi-agent.', instance.id]);
        return;
      }
      const free = inventory.host?.freeMemoryMb ?? 0;
      if (free < instance.ram_mb + config.hostMarginMb) {
        const waited = (now() - Date.parse(task.created_at)) / 1000;
        if (waited > config.waitHostSeconds) {
          return failProvision(task, instance, `Memória física do host insuficiente por ${Math.round(waited)} s (livre ${free} MiB).`);
        }
        await run('UPDATE lab_instances SET waiting_reason = ? WHERE id = ?',
          [`Aguardando memória do host: livre ${free} MiB, necessário ${instance.ram_mb + config.hostMarginMb} MiB.`, instance.id]);
        return;
      }
      await run('UPDATE lab_instances SET waiting_reason = NULL WHERE id = ?', [instance.id]);
      await setStep(task, 'cloning');
      await transition(instance, 'CREATING', { reason: 'Clonagem iniciada.', correlationId: task.correlation_id });
    }
    if (task.step === 'cloning') {
      const vm = await callAgent('/api/agent/vms', { method: 'POST', timeoutMs: 620000, ...ctx(task, 'provisionar'), body: {
        operationId: task.operation_id, instanceName: instance.name, baseImage: instance.image_id, owner: owner(instance)
      } });
      await run('UPDATE lab_instances SET uuid = ?, mac = ? WHERE id = ?', [vm.uuid, vm.macAddress1, instance.id]);
      Object.assign(instance, { uuid: vm.uuid, mac: vm.macAddress1 });
      await setStep(task, 'configuring');
    }
    if (task.step === 'configuring') {
      const vm = await callAgent(`/api/agent/vms/${encodeURIComponent(instance.name)}/configure`, { method: 'POST', timeoutMs: 60000, ...ctx(task, 'provisionar'), body: {
        operationId: task.operation_id, owner: owner(instance), cpus: instance.vcpu, memoryMb: instance.ram_mb,
        hostname: instance.hostname, username: instance.guest_user, password: decryptSecret(instance.credential_enc)
      } });
      await run('UPDATE lab_instances SET mac = ? WHERE id = ?', [vm.macAddress1, instance.id]);
      instance.mac = vm.macAddress1;
      await setStep(task, 'starting');
    }
    if (task.step === 'starting') {
      if (instance.state !== 'STARTING') {
        await transition(instance, 'STARTING', { reason: 'Inicialização headless solicitada.', correlationId: task.correlation_id });
      }
      await callAgent(`/api/agent/vms/${encodeURIComponent(instance.name)}/start`, { method: 'POST', timeoutMs: 130000,
        body: { uuid: instance.uuid, owner: owner(instance) }, ...ctx(task, 'provisionar') });
      await setStep(task, 'probing');
    }
    if (task.step === 'probing') await probeReadiness(task, instance);
  }

  // Prontidão: VM em execução, primeiro boot concluído, endereço na rede lab e RDP aceitando conexão.
  async function probeReadiness(task, instance) {
    let status;
    try {
      status = await callAgent(`/api/agent/vms/${encodeURIComponent(instance.name)}/status`, {
        method: 'POST', timeoutMs: 15000, body: { uuid: instance.uuid, owner: owner(instance) }, ...ctx(task, 'prontidao') });
    } catch (error) {
      // Durante o boot a consulta pode falhar de forma transitória: aguarda até o limite de prontidão.
      const elapsed = (now() - Date.parse(task.step_started_at || task.created_at)) / 1000;
      if (error.kind === 'http' && elapsed <= config.readyTimeoutSeconds) {
        await run('UPDATE lab_instances SET waiting_reason = ? WHERE id = ?', [`Aguardando o convidado: ${error.message}`, instance.id]);
        return;
      }
      throw error;
    }
    await run('UPDATE lab_instances SET waiting_reason = NULL WHERE id = ?', [instance.id]);
    let leases = [];
    try { leases = await listLeases(); } catch { /* Kea indisponível: tenta o endereço do Guest Additions */ }
    const ip = status.vmState === 'running' || status.state === 'running' ? discoverAddress(status, leases, now() / 1000) : null;
    const rdp = Boolean(ip) && status.firstbootDone && await probeRdp(ip);
    await run('UPDATE lab_instances SET ip = ?, mac = ?, rdp_ready = ?, agent_seen_at = ? WHERE id = ?',
      [ip, status.macAddress1, rdp ? 1 : 0, iso(), instance.id]);
    Object.assign(instance, { ip, rdp_ready: rdp ? 1 : 0 });
    if (rdp) {
      const firstTime = !instance.available_at;
      const readySeconds = Math.round((now() - Date.parse(instance.created_at)) / 1000);
      await setReservation(instance.id, ['reserved'], 'committed');
      await transition(instance, 'AVAILABLE', { reason: `RDP pronto em ${ip}:3389.`, correlationId: task.correlation_id, extra: {
        available_at: instance.available_at || iso(),
        ...(firstTime ? { ready_seconds: readySeconds, expires_at: new Date(now() + instance.ttl_minutes * 60000).toISOString() } : {}),
        error: null } });
      await updateTask(task, { step: 'done' });
      await finishTask(task, 'succeeded');
      return;
    }
    const elapsed = (now() - Date.parse(task.step_started_at || task.created_at)) / 1000;
    if (elapsed > config.readyTimeoutSeconds) {
      const message = `Desktop não ficou pronto em ${config.readyTimeoutSeconds} s (IP ${ip || 'não obtido'}, primeiro boot ${status.firstbootDone ? 'concluído' : 'pendente'}).`;
      if (task.type === 'provision') return failProvision(task, instance, message);
      await finishTask(task, 'failed', message);
    }
  }

  async function runStart(task, instance) {
    if (task.step === 'requested') {
      await setStep(task, 'starting');
      await transition(instance, 'STARTING', { actor: task.actor_username, reason: 'Início solicitado.', correlationId: task.correlation_id });
      await callAgent(`/api/agent/vms/${encodeURIComponent(instance.name)}/start`, { method: 'POST', timeoutMs: 130000,
        body: { uuid: instance.uuid, owner: owner(instance) }, ...ctx(task, 'iniciar') });
      await setStep(task, 'probing');
    }
    if (task.step === 'starting') {
      await callAgent(`/api/agent/vms/${encodeURIComponent(instance.name)}/start`, { method: 'POST', timeoutMs: 130000,
        body: { uuid: instance.uuid, owner: owner(instance) }, ...ctx(task, 'iniciar') });
      await setStep(task, 'probing');
    }
    if (task.step === 'probing') await probeReadiness(task, instance);
  }

  async function runStop(task, instance) {
    if (task.step === 'requested') {
      await setStep(task, 'acpi');
      await callAgent(`/api/agent/vms/${encodeURIComponent(instance.name)}/stop`, { method: 'POST', timeoutMs: 30000,
        body: { uuid: instance.uuid, owner: owner(instance), mode: 'acpi' }, ...ctx(task, 'desligar') });
    }
    // O ACPI depende do convidado: confirma pelo estado real antes de concluir.
    const status = await callAgent(`/api/agent/vms/${encodeURIComponent(instance.name)}/status`, { method: 'POST', timeoutMs: 15000,
      body: { uuid: instance.uuid, owner: owner(instance) }, ...ctx(task, 'desligar') });
    if (['poweroff', 'aborted', 'saved'].includes(status.state)) {
      await setReservation(instance.id, ['reserved', 'committed'], 'released');
      await transition(instance, 'STOPPED', { actor: task.actor_username, reason: 'Desligamento confirmado no VirtualBox.',
        correlationId: task.correlation_id, extra: { rdp_ready: 0, ip: null } });
      await finishTask(task, 'succeeded');
      return;
    }
    const elapsed = (now() - Date.parse(task.step_started_at)) / 1000;
    if (elapsed > config.stopTimeoutSeconds) {
      await finishTask(task, 'failed', `O convidado não confirmou o desligamento ACPI em ${config.stopTimeoutSeconds} s.`);
    }
  }

  async function runDelete(task, instance) {
    if (task.step === 'requested') {
      await setStep(task, 'deleting');
      if (instance.state !== 'DELETING') {
        await transition(instance, 'DELETING', { actor: task.actor_username, reason: 'Exclusão controlada (UUID e proprietário conferidos pelo agente).', correlationId: task.correlation_id });
      }
    }
    let deleted = false;
    try {
      const body = instance.uuid ? { uuid: instance.uuid, owner: owner(instance) } : { owner: owner(instance), operationId: await provisionOperation(instance.id) };
      await callAgent(`/api/agent/vms/${encodeURIComponent(instance.name)}/delete`, { method: 'POST', timeoutMs: 200000, body, ...ctx(task, 'excluir') });
      deleted = true;
    } catch (error) {
      if (error.kind === 'http' && error.agentStatus === 404) deleted = true; // já não existe no host
      else throw error;
    }
    if (deleted) {
      await setReservation(instance.id, ['reserved', 'committed'], 'released');
      await transition(instance, 'DELETED', { actor: task.actor_username, reason: 'VM removida do VirtualBox.', correlationId: task.correlation_id,
        extra: { deleted_at: iso(), closure_type: task.actor_username === 'SYSTEM' ? 'TTL' : 'MANUAL', closed_by: task.actor_username,
          credential_enc: null, rdp_ready: 0, ip: null } });
      await finishTask(task, 'succeeded');
    }
  }

  async function provisionOperation(instanceId) {
    const row = await get(`SELECT operation_id FROM lab_tasks WHERE instance_id = ? AND type = 'provision' ORDER BY created_at LIMIT 1`, [instanceId]);
    return row?.operation_id;
  }

  // Resultado desconhecido: consulta o host antes de repetir qualquer etapa (seção 8.3.1, item 9).
  async function reconcileTask(task, instance) {
    if (!['UNKNOWN', ...TERMINAL_STATES].includes(instance.state)) {
      await transition(instance, 'UNKNOWN', { reason: task.error || 'Tarefa interrompida; consultando o host.', correlationId: task.correlation_id });
    }
    if (task.type === 'provision') {
      const lookup = await callAgent(`/api/agent/operations/${task.operation_id}?name=${encodeURIComponent(instance.name)}`, ctx(task, 'reconciliar'));
      if (lookup.inProgress) return;
      if (!lookup.found) {
        if (task.attempts < 2 && STEP_ORDER.indexOf(task.step) <= STEP_ORDER.indexOf('cloning')) {
          await updateTask(task, { state: 'running', step: 'reserved', error: null });
          await transition(instance, 'REQUESTED', { reason: 'Clone não encontrado no host; a clonagem será repetida uma vez.', correlationId: task.correlation_id });
          return;
        }
        return failProvision(task, instance, 'Clone não encontrado no host após resultado desconhecido.');
      }
      const vm = lookup.vm;
      await run('UPDATE lab_instances SET uuid = ?, mac = ? WHERE id = ?', [vm.uuid, vm.macAddress1, instance.id]);
      Object.assign(instance, { uuid: vm.uuid, mac: vm.macAddress1 });
      const step = vm.state === 'running' ? 'probing' : vm.hostname === instance.hostname ? 'starting' : 'configuring';
      await updateTask(task, { state: 'running', step, error: null, step_started_at: iso() });
      await transition(instance, step === 'probing' || step === 'starting' ? 'STARTING' : 'CREATING', {
        reason: `Reconciliado com o VirtualBox (UUID ${vm.uuid}); retomando em ${step}.`, correlationId: task.correlation_id });
      return;
    }
    if (task.type === 'delete') {
      const provisionOp = await provisionOperation(instance.id);
      const lookup = await callAgent(`/api/agent/operations/${provisionOp}`, ctx(task, 'reconciliar', provisionOp));
      if (!lookup.found) {
        await updateTask(task, { state: 'running', step: 'deleting' });
        if (instance.state !== 'DELETING') await transition(instance, 'DELETING', { reason: 'Reconciliação.', correlationId: task.correlation_id });
        await setReservation(instance.id, ['reserved', 'committed'], 'released');
        await transition(instance, 'DELETED', { reason: 'VM não existe mais no host (reconciliado).', correlationId: task.correlation_id,
          extra: { deleted_at: iso(), closure_type: task.actor_username === 'SYSTEM' ? 'TTL' : 'MANUAL', closed_by: task.actor_username, credential_enc: null } });
        return finishTask(task, 'succeeded');
      }
      await updateTask(task, { state: 'running', step: 'deleting' });
      if (instance.state !== 'DELETING') await transition(instance, 'DELETING', { reason: 'Reconciliação: repetindo exclusão.', correlationId: task.correlation_id });
      return;
    }
    // start/stop: o estado real decide.
    const status = await callAgent(`/api/agent/vms/${encodeURIComponent(instance.name)}/status`, { method: 'POST',
      body: { uuid: instance.uuid, owner: owner(instance) }, ...ctx(task, 'reconciliar') });
    if (task.type === 'start') {
      await updateTask(task, { state: 'running', step: status.state === 'running' ? 'probing' : 'starting', step_started_at: iso() });
      if (instance.state !== 'STARTING') await transition(instance, 'STARTING', { reason: 'Reconciliação.', correlationId: task.correlation_id });
    } else {
      await updateTask(task, { state: 'running', step: 'acpi', step_started_at: task.step_started_at || iso() });
      if (instance.state === 'UNKNOWN') await transition(instance, status.state === 'running' ? 'STARTING' : 'STOPPED', { reason: 'Reconciliação.', correlationId: task.correlation_id });
    }
  }

  async function processTask(task) {
    const instance = await get('SELECT * FROM lab_instances WHERE id = ?', [task.instance_id]);
    try {
      if (task.state === 'unknown') {
        await reconcileTask(task, instance);
        return;
      }
      if (task.state === 'requested' && task.type === 'provision') await updateTask(task, { state: 'running', started_at: iso() });
      if (task.type === 'provision') await runProvision(task, instance);
      else if (task.type === 'start') await runStart(task, instance);
      else if (task.type === 'stop') await runStop(task, instance);
      else if (task.type === 'delete') await runDelete(task, instance);
    } catch (error) {
      if (error.kind === 'timeout') return markUnknown(task, instance, error);
      if (error.kind === 'http' && error.agentStatus === 409 && /andamento/.test(error.message)) return; // aguarda o agente
      if (error.kind === 'http' && error.agentStatus === 503) return; // condição transitória no host: tenta no próximo ciclo
      if (error.kind === 'unreachable') {
        // Sem comunicação não há conclusão sobre o host: a tarefa aguarda o agente.
        if (task.state === 'running' && ['cloning', 'configuring', 'starting', 'deleting', 'acpi'].includes(task.step)) {
          return markUnknown(task, instance, error);
        }
        return;
      }
      if (task.type === 'provision') return failProvision(task, instance, error.message);
      if (task.type === 'start') {
        await setReservation(instance.id, ['reserved'], 'released');
        if (instance.state === 'STARTING') await transition(instance, 'STOPPED', { reason: error.message, correlationId: task.correlation_id });
      }
      await finishTask(task, 'failed', error.message);
    }
  }

  // ---------------- reconciliação periódica ----------------
  async function refreshAgent() {
    try {
      const inventory = await callAgent('/api/agent/inventory', { timeoutMs: 8000 });
      if (agentStatus.online !== true) agentStatus.since = iso();
      agentStatus = { ...agentStatus, online: true, error: null, checkedAt: iso(), lastOkAt: iso(), inventory };
      return inventory;
    } catch (error) {
      if (agentStatus.online !== false) agentStatus.since = iso();
      agentStatus = { ...agentStatus, online: false, error: error.message, checkedAt: iso() };
      return null;
    }
  }

  async function refreshInstances(inventory) {
    const managed = new Map((inventory?.managedVms || []).map(vm => [vm.name, vm]));
    const unreadable = new Set(inventory?.unreadableLabVms || []);
    const rows = await all(`SELECT i.* FROM lab_instances i WHERE i.state IN ('AVAILABLE','STARTING','STOPPED')
      AND NOT EXISTS (SELECT 1 FROM lab_tasks t WHERE t.instance_id = i.id AND t.state IN ('requested','running','unknown'))`);
    for (const instance of rows) {
      if (!inventory) continue; // falta de comunicação não significa VM parada
      const vm = managed.get(instance.name);
      if (!vm && unreadable.has(instance.name)) continue; // presente no host, leitura transitória falhou
      if (!vm) {
        // Ausência só é conclusiva em duas leituras consecutivas do inventário.
        const misses = (missing.get(instance.id) || 0) + 1;
        missing.set(instance.id, misses);
        if (misses < 2) continue;
        missing.delete(instance.id);
        await setReservation(instance.id, ['reserved', 'committed'], 'released');
        await transition(instance, 'UNKNOWN', { reason: 'VM ausente no VirtualBox.' });
        await transition(instance, 'DELETED', { reason: 'VM removida fora do console.', extra: {
          deleted_at: iso(), closure_type: 'EXTERNO', closed_by: 'SYSTEM', credential_enc: null, rdp_ready: 0, ip: null } });
        continue;
      }
      missing.delete(instance.id);
      await run('UPDATE lab_instances SET agent_seen_at = ? WHERE id = ?', [iso(), instance.id]);
      if (vm.state !== 'running' && instance.state !== 'STOPPED') {
        await setReservation(instance.id, ['reserved', 'committed'], 'released');
        await transition(instance, 'STOPPED', { reason: `VirtualBox informa ${vm.state}.`, extra: { rdp_ready: 0, ip: null } });
      } else if (vm.state === 'running' && instance.state !== 'STOPPED') {
        let leases = [];
        try { leases = await listLeases(); } catch { /* sem Kea */ }
        const ip = discoverAddress(vm, leases, now() / 1000);
        const rdp = Boolean(ip) && vm.firstbootDone && await probeRdp(ip);
        await run('UPDATE lab_instances SET ip = ?, rdp_ready = ? WHERE id = ?', [ip, rdp ? 1 : 0, instance.id]);
        if (rdp && instance.state === 'STARTING') {
          await setReservation(instance.id, ['reserved'], 'committed');
          await transition(instance, 'AVAILABLE', { reason: `RDP pronto em ${ip}:3389.` });
        } else if (!rdp && instance.state === 'AVAILABLE') {
          await transition(instance, 'STARTING', { reason: 'RDP deixou de responder; aguardando o desktop.' });
        }
      }
      // Validade (TTL): exclusão pelo mesmo caminho controlado, com aviso prévio no painel.
      if (instance.expires_at && now() >= Date.parse(instance.expires_at) && !['DELETING', 'DELETED'].includes(instance.state)) {
        await enqueueSystemDelete(instance);
      }
    }
    if (inventory) await handleOrphans(inventory);
  }

  async function enqueueSystemDelete(instance) {
    try {
      await run(`INSERT INTO lab_tasks (id, operation_id, owner_id, instance_id, type, step, state, actor_username, created_at)
        VALUES (?, ?, ?, ?, 'delete', 'requested', 'requested', 'SYSTEM', ?)`,
      [crypto.randomUUID(), crypto.randomUUID(), instance.owner_id, instance.id, iso()]);
      audit({ actor: 'SYSTEM', action: 'Solicitar exclusão por validade expirada', resource: instance.name,
        reason: `Validade de ${instance.ttl_minutes} min encerrada (${instance.expires_at}).` });
    } catch { /* outra tarefa ativa já existe */ }
  }

  // VMs do console no host sem registro ativo: só remove as que pertencem a operação encerrada.
  async function handleOrphans(inventory) {
    for (const vm of inventory.managedVms || []) {
      const row = await get('SELECT * FROM lab_instances WHERE name = ?', [vm.name]);
      if (row && !TERMINAL_STATES.includes(row.state)) continue;
      const task = vm.operationId ? await get('SELECT * FROM lab_tasks WHERE operation_id = ?', [vm.operationId]) : null;
      if (row && task && row.owner_username === vm.owner && TERMINAL_STATES.includes(row.state)) {
        try {
          await callAgent(`/api/agent/vms/${encodeURIComponent(vm.name)}/delete`, { method: 'POST', timeoutMs: 200000,
            body: { owner: vm.owner, operationId: vm.operationId }, ...ctx(task, 'limpeza-parcial', vm.operationId) });
          audit({ actor: 'SYSTEM', action: 'Remover recurso parcial de operação encerrada', resource: vm.name,
            reason: `Operação ${vm.operationId}; instância em ${row.state}.`, correlationId: task.correlation_id });
        } catch (error) {
          audit({ actor: 'SYSTEM', action: 'Remover recurso parcial de operação encerrada', resource: vm.name, outcome: 'falha', reason: error.message });
        }
      } else if (!orphanReported.has(vm.name)) {
        orphanReported.add(vm.name);
        audit({ actor: 'SYSTEM', action: 'VM do laboratório sem registro detectada', resource: vm.name, outcome: 'parcial',
          reason: 'Mantida no host: não há operação encerrada correspondente. Verificar manualmente.' });
      }
    }
  }

  async function tick() {
    if (ticking) return;
    ticking = true;
    try {
      await ensureSchema();
      const inventory = await refreshAgent();
      const tasks = await all(`SELECT * FROM lab_tasks WHERE state IN ('requested','running','unknown') ORDER BY created_at`);
      for (const task of tasks) {
        if (!inventory && task.state !== 'requested') continue;
        await processTask(task);
      }
      // Inventário relido após as tarefas: o estado do host pode ter mudado neste ciclo.
      await refreshInstances(tasks.length && inventory ? await refreshAgent() : inventory);
    } catch (error) {
      console.error('Falha no ciclo do laboratório:', error.message);
    } finally {
      ticking = false;
    }
  }

  function schedule() {
    if (options.manual) return;
    setImmediate(() => tick());
  }

  function start() {
    if (timer) return;
    const loop = async () => {
      await tick();
      timer = setTimeout(loop, config.tickMs);
      timer.unref?.();
    };
    timer = setTimeout(loop, 0);
    timer.unref?.();
  }

  function stop() {
    clearTimeout(timer);
    timer = null;
  }

  // ---------------- consultas ----------------
  async function overview(user) {
    await ensureSchema();
    if (!allowed(user, 'lab.read')) throw labError(403, 'Permissão insuficiente para consultar o laboratório.');
    const all_ = canSeeAll(user);
    const rows = await all(`SELECT * FROM lab_instances WHERE state NOT IN ('DELETED') ${all_ ? '' : 'AND owner_id = ?'}
      ORDER BY created_at DESC`, all_ ? [] : [user.id]);
    const tasks = await all(`SELECT * FROM lab_tasks WHERE state IN ('requested','running','unknown')`);
    const byInstance = new Map(tasks.map(task => [task.instance_id, task]));
    const global = await usage(dbAsync);
    const mine = await usage(dbAsync, user.id);
    const quota = await quotaFor(dbAsync, user.id);
    const inventory = agentStatus.inventory;
    return {
      agent: { online: agentStatus.online, error: agentStatus.error, since: agentStatus.since, checkedAt: agentStatus.checkedAt },
      host: inventory?.host || null,
      images: inventory?.images || catalog.images.map(item => ({ id: item.id, version: item.version })),
      catalog: { images: catalog.images.map(({ id, version, snapshot, sha256, os, desktop }) => ({ id, version, snapshot, sha256, os, desktop })) },
      profiles: catalog.profiles,
      capacity: { usedVms: global.vms, maxVms: config.maxVms, usedVcpu: global.vcpu, maxVcpu: config.maxVcpu,
        usedRamMb: global.ramMb, maxRamMb: config.maxRamMb, hostMarginMb: config.hostMarginMb },
      quota: { ...quota, usedVms: mine.vms, usedVcpu: mine.vcpu, usedRamMb: mine.ramMb },
      policy: { ttlDefaultMinutes: config.defaultTtlMinutes, ttlWarnMinutes: config.ttlWarnMinutes,
        persistence: 'descartável', note: 'Os dados ficam no disco da VM e são apagados na exclusão ou ao fim da validade, após aviso no painel.' },
      instances: rows.map(row => publicInstance(row, byInstance.get(row.id))),
      collectedAt: iso()
    };
  }

  // Log operacional do agente (A15-PEND-004), separado da auditoria (ações dos usuários) e do histórico (ciclo de vida).
  // Administrador: tudo. Operador com lab.read: só registros das próprias instâncias ou operações.
  const LOG_OUTCOMES = ['sucesso', 'recusado', 'falha'];
  const LOG_CURSOR = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z#\d{6}$/;
  async function agentLogs(user, query = {}) {
    await ensureSchema();
    if (!allowed(user, 'lab.read')) throw labError(403, 'Permissão insuficiente para consultar o laboratório.');
    const one = value => (typeof value === 'string' && value !== '' ? value : undefined);
    const operationId = one(query.operationId)?.toLowerCase();
    const vm = one(query.vm);
    const action = one(query.action);
    const outcome = one(query.outcome);
    const before = one(query.before);
    const limit = query.limit === undefined ? 50 : Number(query.limit);
    if (operationId && !/^[0-9a-f-]{36}$/.test(operationId)) throw labError(400, 'operationId inválido.');
    if (vm && !/^LAB-[A-Z0-9-]{3,40}$/.test(vm) && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(vm)) {
      throw labError(400, 'VM inválida (nome LAB-... ou UUID).');
    }
    if (action && (action.length > 40 || /[^\p{L} ]/u.test(action))) throw labError(400, 'Operação inválida.');
    if (outcome && !LOG_OUTCOMES.includes(outcome)) throw labError(400, 'Resultado inválido.');
    if (before && !LOG_CURSOR.test(before)) throw labError(400, 'Cursor inválido.');
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw labError(400, 'Limite entre 1 e 100.');

    let scope = null;
    if (!canSeeAll(user)) {
      const rows = await all('SELECT name, uuid FROM lab_instances WHERE owner_id = ?', [user.id]);
      const ops = await all(`SELECT t.operation_id FROM lab_tasks t JOIN lab_instances i ON i.id = t.instance_id
        WHERE i.owner_id = ?`, [user.id]);
      scope = {
        names: new Set(rows.map(row => row.name.toLowerCase())),
        uuids: new Set(rows.filter(row => row.uuid).map(row => row.uuid.toLowerCase())),
        ops: new Set(ops.map(row => row.operation_id.toLowerCase()))
      };
      if (vm && !scope.names.has(vm.toLowerCase()) && !scope.uuids.has(vm.toLowerCase())) {
        throw labError(403, 'A instância informada não pertence ao usuário.');
      }
      if (operationId && !scope.ops.has(operationId)) throw labError(403, 'A operação informada não pertence ao usuário.');
    }
    const visible = entry => !scope
      || (entry.vm && scope.names.has(entry.vm.toLowerCase()))
      || (entry.uuid && scope.uuids.has(entry.uuid.toLowerCase()))
      || (entry.operationId && scope.ops.has(entry.operationId.toLowerCase()));

    const fetchPage = async cursor => {
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries({ operationId, vm, action, outcome, before: cursor })) if (value) params.set(key, value);
      params.set('limit', String(scope ? 200 : limit));
      try {
        return await callAgent(`/api/agent/logs?${params}`, { timeoutMs: 8000 });
      } catch (error) {
        if (error.kind === 'http' && error.agentStatus === 400) throw labError(400, error.message);
        throw labError(503, 'Agente indisponível: os logs operacionais do host não podem ser consultados agora.');
      }
    };
    const extra = { source: 'vdi-agent no host físico (operacoes-AAAAMMDD.jsonl), consultado pelo backend', scope: scope ? 'próprias' : 'todas' };
    if (!scope) {
      const page = await fetchPage(before);
      return { entries: page.entries, nextBefore: page.nextBefore, actions: page.actions, outcomes: page.outcomes, ...extra };
    }
    // Operador: filtra no backend e continua lendo páginas do agente até preencher o limite (no máximo 10 páginas).
    const entries = [];
    let cursor = before;
    let meta = {};
    for (let round = 0; round < 10; round += 1) {
      const page = await fetchPage(cursor);
      meta = page;
      for (const entry of page.entries) {
        if (!visible(entry)) continue;
        entries.push(entry);
        if (entries.length === limit) return { entries, nextBefore: entry.id, actions: page.actions, outcomes: page.outcomes, ...extra };
      }
      if (!page.nextBefore) return { entries, nextBefore: null, actions: page.actions, outcomes: page.outcomes, ...extra };
      cursor = page.nextBefore;
    }
    return { entries, nextBefore: cursor, actions: meta.actions, outcomes: meta.outcomes, ...extra };
  }

  async function history(user) {
    await ensureSchema();
    if (!allowed(user, 'lab.read')) throw labError(403, 'Permissão insuficiente para consultar o laboratório.');
    const all_ = canSeeAll(user);
    const rows = await all(`SELECT * FROM lab_instances ${all_ ? '' : 'WHERE owner_id = ?'} ORDER BY created_at DESC LIMIT 200`, all_ ? [] : [user.id]);
    return rows.map(row => publicInstance(row));
  }

  async function transitions(user, instanceId) {
    await ensureSchema();
    const instance = await findInstance(instanceId);
    assertAccess(user, instance, 'lab.read');
    return all('SELECT from_state, to_state, at, correlation_id, actor, reason FROM lab_transitions WHERE instance_id = ? ORDER BY id', [instanceId]);
  }

  async function task(user, operationId) {
    await ensureSchema();
    const row = await get('SELECT * FROM lab_tasks WHERE operation_id = ?', [operationId]);
    if (!row) throw labError(404, 'Tarefa não encontrada.');
    const instance = await findInstance(row.instance_id);
    assertAccess(user, instance, 'lab.read');
    return { operationId: row.operation_id, type: row.type, step: row.step, state: row.state, attempts: row.attempts,
      error: row.error, createdAt: row.created_at, startedAt: row.started_at, finishedAt: row.finished_at,
      instance: publicInstance(instance) };
  }

  // Dados de conexão só para o proprietário (ou admin) e só depois da prontidão verificada.
  async function connection(user, instanceId) {
    await ensureSchema();
    const instance = await findInstance(instanceId);
    assertAccess(user, instance, 'lab.read');
    if (instance.state !== 'AVAILABLE' || !instance.rdp_ready || !instance.ip) {
      throw labError(409, 'O desktop ainda não está disponível.');
    }
    return { protocol: 'RDP', host: instance.ip, port: 3389, hostname: instance.hostname, username: instance.guest_user,
      password: decryptSecret(instance.credential_enc), name: instance.name };
  }

  async function metrics(user) {
    await ensureSchema();
    if (!allowed(user, 'lab.read')) throw labError(403, 'Permissão insuficiente.');
    let measured = null;
    let error = null;
    try { measured = await callAgent('/api/agent/metrics', { timeoutMs: 15000 }); } catch (failure) { error = failure.message; }
    const all_ = canSeeAll(user);
    const rows = await all(`SELECT * FROM lab_instances WHERE state IN ('STARTING','AVAILABLE') ${all_ ? '' : 'AND owner_id = ?'}`, all_ ? [] : [user.id]);
    const byName = new Map((measured?.vms || []).map(vm => [vm.name, vm.metrics]));
    return {
      source: measured?.source || null, intervalSeconds: measured?.intervalSeconds || null, collectedAt: measured?.collectedAt || null,
      error, host: all_ ? measured?.host || null : null,
      instances: rows.map(row => {
        const m = byName.get(row.name) || {};
        const guestTotal = m['Guest/RAM/Usage/Total']?.value;
        const guestFree = m['Guest/RAM/Usage/Free']?.value;
        return {
          id: row.id, name: row.name,
          assigned: { vcpu: row.vcpu, ramMb: row.ram_mb },
          measured: {
            hostCpuPercent: m['CPU/Load/User'] ? m['CPU/Load/User'].value + (m['CPU/Load/Kernel']?.value || 0) : null,
            processRamMb: m['RAM/Usage/Used'] ? Math.round(m['RAM/Usage/Used'].value / 1024) : null,
            guestCpuPercent: m['Guest/CPU/Load/User']?.value ?? null,
            guestRamUsedMb: guestTotal && guestFree ? Math.round((guestTotal - guestFree) / 1024) : null
          }
        };
      })
    };
  }

  async function getQuota(user, userId) {
    await ensureSchema();
    if (user.role !== 'admin' && user.id !== userId) throw labError(403, 'Permissão insuficiente.');
    return { userId, ...(await quotaFor(dbAsync, userId)), usage: await usage(dbAsync, userId) };
  }

  async function setQuota(user, userId, { maxVms, maxVcpu, maxRamMb }, correlationId) {
    await ensureSchema();
    if (user.role !== 'admin') throw labError(403, 'Somente o administrador altera cotas.');
    const target = Number.isSafeInteger(userId) ? await get('SELECT id, username FROM users WHERE id = ?', [userId]) : null;
    if (!target) throw labError(404, 'Usuário não encontrado.');
    const valid = (value, max) => Number.isInteger(value) && value >= 0 && value <= max;
    if (!valid(maxVms, config.maxVms) || !valid(maxVcpu, config.maxVcpu) || !valid(maxRamMb, config.maxRamMb)) {
      throw labError(400, `Cota inválida: limites globais ${config.maxVms} VMs, ${config.maxVcpu} vCPU, ${config.maxRamMb} MiB.`);
    }
    const before = await quotaFor(dbAsync, userId);
    await run(`INSERT INTO lab_quotas (user_id, max_vms, max_vcpu, max_ram_mb, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET max_vms = excluded.max_vms, max_vcpu = excluded.max_vcpu,
      max_ram_mb = excluded.max_ram_mb, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
    [userId, maxVms, maxVcpu, maxRamMb, user.username, iso()]);
    const after = await quotaFor(dbAsync, userId);
    return { userId, username: target.username, before, after };
  }

  return {
    ensureSchema, requestInstance, enqueue, tick, start, stop, overview, history, transitions, task, connection,
    metrics, getQuota, setQuota, config, catalog, agentLogs, _agentStatus: () => agentStatus,
    // Resumo para a página Servidores (todos os perfis): sem mensagem de erro, inventário de VMs nem credenciais.
    agentSummary: () => {
      const host = agentStatus.inventory?.host || {};
      return {
        online: agentStatus.online, since: agentStatus.since, checkedAt: agentStatus.checkedAt, lastOkAt: agentStatus.lastOkAt,
        hostname: host.hostname || null, platform: host.platform || null, vboxVersion: host.vboxVersion || null,
        agentVersion: host.agentVersion || null
      };
    }
  };
}

let singleton;
function getLabService() {
  singleton ??= createLabService();
  return singleton;
}

function setLabService(service) {
  singleton = service;
}

module.exports = { createLabService, createAgentClient, getLabService, setLabService, encryptSecret, decryptSecret, discoverAddress, guestUsername };
