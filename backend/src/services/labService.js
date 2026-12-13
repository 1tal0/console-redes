const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const net = require('node:net');
const { listLeases } = require('./dhcpService');
const { recordAuditEvent } = require('./auditService');

const agentOrigin = new URL(process.env.VDI_AGENT_URL || 'https://192.168.56.1:4443');
if (agentOrigin.protocol !== 'https:' || agentOrigin.username || agentOrigin.password ||
    agentOrigin.search || agentOrigin.hash || agentOrigin.pathname !== '/') {
  throw new Error('VDI_AGENT_URL deve conter somente a origem HTTPS do agente.');
}
const AGENT_URL = agentOrigin.origin;
const AGENT_TOKEN = process.env.VDI_AGENT_TOKEN || '';
const MAX_ACTIVE_VMS = Number(process.env.VDI_MAX_ACTIVE_VMS || 3);
const MAX_TOTAL_RAM_MB = Number(process.env.VDI_MAX_TOTAL_RAM_MB || 4096);
const MAX_TOTAL_CPUS = Number(process.env.VDI_MAX_TOTAL_CPUS || 4);
const DEFAULT_TTL_MINUTES = Number(process.env.VDI_DEFAULT_TTL_MINUTES || 60);

const AUDIT_FILE = process.env.AUDIT_LOG_PATH || path.join(__dirname, '..', 'logs', 'audit.log');

const STATE_FILE = process.env.VDI_STATE_PATH || path.join(__dirname, '..', 'data', 'lab-state.json');

const PROFILES = {
  micro: { id: 'micro', label: 'Micro (1 vCPU · 1024 MB)', cpus: 1, memoryMb: 1024, baseImage: 'BASE-LINUX-v1' },
  standard: { id: 'standard', label: 'Standard (1 vCPU · 2048 MB)', cpus: 1, memoryMb: 2048, baseImage: 'BASE-LINUX-v1' },
  power: { id: 'power', label: 'Power (2 vCPU · 2048 MB)', cpus: 2, memoryMb: 2048, baseImage: 'BASE-LINUX-v1' },
};

function ensureDirs() {
  fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
}

function loadState() {
  ensureDirs();
  try {
    const state = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    if (!Array.isArray(state.instances) || !Array.isArray(state.queue)) {
      throw new Error('Estado do Laboratório inválido.');
    }
    return state;
  } catch (error) {
    if (error.code === 'ENOENT') return { instances: [], queue: [] };
    throw error;
  }
}

function saveState(state) {
  ensureDirs();
  const temporaryFile = `${STATE_FILE}.tmp`;
  fs.writeFileSync(temporaryFile, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(temporaryFile, STATE_FILE);
}

const AUDIT_ACTIONS = {
  PROVISION_REQUESTED: 'Registrar solicitação de VM',
  PROVISION_SUCCESS: 'Provisionar VM',
  PROVISION_FAILED: 'Falha ao provisionar VM',
  POWER_START: 'Solicitar início da VM',
  POWER_ACPIPOWERBUTTON: 'Solicitar desligamento da VM',
  INSTANCE_DESTROYED: 'Excluir VM manualmente',
  PROVISION_CANCELLED: 'Cancelar solicitação de VM',
  TTL_EXPIRED_CLEANUP: 'Excluir VM por expiração do TTL',
};

function auditVm(vm, action, actor, { reason, error } = {}) {
  const timestamp = new Date().toISOString();
  const { instanceName, ownerUsername, profileId, cpus, memoryMb, ttlMinutes } = vm;
  const entry = { timestamp, module: 'VDI_LAB', action, actor, instanceName, ownerUsername,
    profileId, cpus, memoryMb, ttlMinutes, reason, error };
  try {
    fs.mkdirSync(path.dirname(AUDIT_FILE), { recursive: true });
    fs.appendFileSync(AUDIT_FILE, JSON.stringify(entry) + '\n', 'utf8');
  } catch (writeError) {
    console.error('Falha ao gravar auditoria do Laboratório:', writeError.message);
  }

  recordAuditEvent({
    occurredAt: timestamp,
    actor: { username: actor },
    module: 'Laboratório',
    action: AUDIT_ACTIONS[action],
    resource: instanceName,
    outcome: error ? 'falha' : 'sucesso',
    reason: [
      `Responsável: ${ownerUsername}`,
      `Perfil: ${profileId} (${cpus} vCPU, ${memoryMb} MB)`,
      reason,
      error,
    ].filter(Boolean).join(' · '),
    method: 'INTERNO',
    durationMs: 0,
  });
}

async function callAgent(endpoint, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs || 45000);
  try {
    const res = await fetch(`${AGENT_URL}${endpoint}`, {
      method: options.method || 'GET',
      redirect: 'error',
      headers: {
        'Content-Type': 'application/json',
        ...(AGENT_TOKEN ? { Authorization: `Bearer ${AGENT_TOKEN}` } : {}),
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw labError(502, `Falha no vdi-agent (HTTP ${res.status}).`);
    }
    return data;
  } catch (error) {
    if (error.status) throw error;
    throw labError(502, 'Falha de comunicação com o vdi-agent.');
  } finally {
    clearTimeout(timeout);
  }
}

function computeAllocations(state) {
  const active = state.instances.filter((vm) => ['PROVISIONING', 'RUNNING', 'STOPPED'].includes(vm.state));
  const usedCpus = active.reduce((acc, vm) => acc + Number(vm.cpus || 0), 0);
  const usedRamMb = active.reduce((acc, vm) => acc + Number(vm.memoryMb || 0), 0);
  return {
    activeCount: active.length,
    maxActiveVms: MAX_ACTIVE_VMS,
    usedCpus,
    maxCpus: MAX_TOTAL_CPUS,
    usedRamMb,
    maxRamMb: MAX_TOTAL_RAM_MB,
  };
}

function hasCapacityFor(state, cpus, memoryMb) {
  const alloc = computeAllocations(state);
  return (
    alloc.activeCount + 1 <= MAX_ACTIVE_VMS &&
    alloc.usedCpus + Number(cpus) <= MAX_TOTAL_CPUS &&
    alloc.usedRamMb + Number(memoryMb) <= MAX_TOTAL_RAM_MB
  );
}

function buildInstanceName(ownerUsername) {
  const cleanUser = String(ownerUsername || 'ALUNO')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8) || 'ALUNO';
  const suffix = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `LAB-${cleanUser}-${suffix}`;
}

function labError(status, message) {
  return Object.assign(new Error(message), { status });
}

const vmOperations = new Set();

async function withVmOperation(instanceName, operation) {
  if (vmOperations.has(instanceName)) throw labError(409, 'Já existe uma operação nesta VM.');
  vmOperations.add(instanceName);
  try {
    return await operation();
  } finally {
    vmOperations.delete(instanceName);
  }
}

function updateInstance(id, changes) {
  const state = loadState();
  const vm = state.instances.find(instance => instance.id === id);
  Object.assign(vm, changes, { updatedAt: new Date().toISOString() });
  saveState(state);
  return vm;
}

function scheduleQueue() {
  setImmediate(() => processQueue().catch(error => {
    console.error('Falha ao processar fila do Laboratório:', error.message);
  }));
}

let workerBusy = false;

async function executeProvisioning(job) {
  const state = loadState();
  const existing = state.instances.find((i) => i.id === job.id);
  state.queue.shift();
  if (existing?.state !== 'QUEUED') {
    saveState(state);
    return;
  }

  existing.state = 'PROVISIONING';
  existing.updatedAt = new Date().toISOString();
  saveState(state);

  let agentRes;
  try {
    agentRes = await callAgent('/api/agent/provision', {
      method: 'POST',
      timeoutMs: 60000,
      body: {
        instanceName: existing.instanceName,
        baseImage: existing.baseImage,
        cpus: existing.cpus,
        memoryMb: existing.memoryMb,
        ownerUsername: existing.ownerUsername,
      },
    });
  } catch (error) {
    updateInstance(job.id, { state: 'FAILED', error: error.message });
    auditVm(existing, 'PROVISION_FAILED', existing.requestedBy || existing.ownerUsername, { error: error.message });
    return;
  }

  const provisionedAt = new Date();
  const provisioned = updateInstance(job.id, {
    uuid: agentRes.uuid,
    state: 'RUNNING',
    provisionedAt: provisionedAt.toISOString(),
    expiresAt: new Date(provisionedAt.getTime() + (existing.ttlMinutes || DEFAULT_TTL_MINUTES) * 60000).toISOString(),
    error: null,
  });
  auditVm(provisioned, 'PROVISION_SUCCESS', existing.requestedBy || existing.ownerUsername);
}

async function processQueue() {
  if (workerBusy) return;
  workerBusy = true;

  try {
    let state = loadState();
    while (state.queue.length > 0) {
      const nextJob = state.queue[0];
      if (!hasCapacityFor(state, nextJob.cpus, nextJob.memoryMb)) {
        break;
      }
      await executeProvisioning(nextJob);
      state = loadState();
    }
  } finally {
    workerBusy = false;
  }
}

function labAddress(value) {
  return net.isIPv4(value) && value.startsWith('192.168.100.')
    && ![0, 10, 20, 255].includes(Number(value.split('.')[3]));
}

function discoverAddress(status, leases) {
  const mac = String(status.macAddress1 || '').replace(/[:-]/g, '').toLowerCase();
  if (!/^[0-9a-f]{12}$/.test(mac)) return null;
  const active = leases.filter(row => row.active && row.expiresAt > Date.now() / 1000 && labAddress(row.ip));
  const matches = active.filter(row => row.mac?.replace(/[:-]/g, '').toLowerCase() === mac);
  if (matches.length === 1) return matches[0].ip;
  // Guest Additions pode identificar a interface mesmo sem concessão visível.
  if (labAddress(status.ipAddress) && (!matches.length || matches.some(row => row.ip === status.ipAddress))
      && !active.some(row => row.ip === status.ipAddress && !matches.includes(row))) return status.ipAddress;
  return null;
}

function probeRdp(ipAddress) {
  return new Promise(resolve => {
    const socket = net.createConnection({ host: ipAddress, port: 3389, timeout: 1800 });
    function finish(ready) {
      socket.destroy();
      resolve(ready);
    }
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
  });
}

// Reconciliação de status, RDP e TTL em ciclos sem sobreposição.
async function reconcile() {
  let leases;
  try {
    for (const vm of loadState().instances) {
      if (!['RUNNING', 'STOPPED'].includes(vm.state) || vmOperations.has(vm.instanceName)) continue;
      await withVmOperation(vm.instanceName, async () => {
        const current = loadState().instances.find(instance => instance.id === vm.id);
        if (!['RUNNING', 'STOPPED'].includes(current.state)) return;
        const endpoint = `/api/agent/vms/${encodeURIComponent(vm.instanceName)}`;

        if (current.expiresAt && Date.now() >= Date.parse(current.expiresAt)) {
          const reason = `TTL de ${current.ttlMinutes || DEFAULT_TTL_MINUTES} minutos expirado.`;
          try {
            await callAgent(endpoint, { method: 'DELETE' });
            const closed = updateInstance(vm.id, {
              ...closure('TTL', 'SYSTEM'),
              ttlCleanupError: null,
            });
            auditVm(closed, 'TTL_EXPIRED_CLEANUP', 'SYSTEM', { reason });
          } catch (error) {
            if (error.status !== 502) throw error;
            updateInstance(vm.id, { ipAddress: null, rdpReady: false, ttlCleanupError: error.message });
            if (current.ttlCleanupError !== error.message) {
              auditVm(current, 'TTL_EXPIRED_CLEANUP', 'SYSTEM', { reason, error: error.message });
            }
          }
          return;
        }

        try {
          const status = await callAgent(`${endpoint}/status`, { timeoutMs: 8000 });
          const running = status.vmState === 'running';
          if (running) leases ??= await listLeases().then(data => data.leases || []).catch(() => []);
          const ipAddress = running ? discoverAddress(status, leases) : null;
          updateInstance(vm.id, {
            ipAddress,
            rdpReady: Boolean(ipAddress) && await probeRdp(ipAddress),
            state: running ? 'RUNNING' : 'STOPPED',
          });
        } catch (error) {
          if (error.status !== 502) throw error;
          updateInstance(vm.id, { ipAddress: null, rdpReady: false });
        }
      });
    }
    await processQueue();
  } catch (error) {
    console.error('Falha ao reconciliar Laboratório:', error.message);
  } finally {
    setTimeout(reconcile, 10000).unref();
  }
}

scheduleQueue();
setTimeout(reconcile, 10000).unref();

async function getOverview() {
  const state = loadState();
  let agentOnline = false;
  let inventory = null;
  let agentError = null;

  try {
    inventory = await callAgent('/api/agent/inventory', { timeoutMs: 6000 });
    agentOnline = true;
  } catch (err) {
    agentError = err.message;
  }

  return {
    agentOnline,
    agentError,
    inventory,
    profiles: Object.values(PROFILES),
    quotas: computeAllocations(state),
    queue: state.queue,
    instances: state.instances.filter((i) => i.state !== 'DELETED'),
  };
}

function getHistory() {
  return loadState().instances.map(vm => ({
    id: vm.id,
    instanceName: vm.instanceName,
    ownerUsername: vm.ownerUsername,
    profileId: vm.profileId,
    cpus: vm.cpus,
    memoryMb: vm.memoryMb,
    state: vm.state,
    createdAt: vm.createdAt,
    provisionedAt: vm.provisionedAt,
    expiresAt: vm.expiresAt,
    closedAt: vm.closedAt || (vm.state === 'DELETED' ? vm.updatedAt : null),
    closureType: vm.closureType || (vm.state === 'DELETED' ? 'UNKNOWN' : null),
    closedBy: vm.closedBy,
    error: vm.error,
  }));
}

function closure(closureType, closedBy) {
  return { state: 'DELETED', rdpReady: false, closedAt: new Date().toISOString(), closureType, closedBy };
}

async function requestProvision({ profileId = 'micro', ownerUsername, actor, ttlMinutes = DEFAULT_TTL_MINUTES }) {
  if (typeof profileId !== 'string' || !Object.hasOwn(PROFILES, profileId)) {
    throw labError(400, 'Perfil de recursos inválido.');
  }
  if (typeof ownerUsername !== 'string' || !ownerUsername.trim() || ownerUsername.trim().length > 64) {
    throw labError(400, 'Informe um responsável de até 64 caracteres.');
  }
  if (!Number.isInteger(ttlMinutes) || ttlMinutes < 5 || ttlMinutes > 240) {
    throw labError(400, 'Informe uma expiração inteira entre 5 e 240 minutos.');
  }
  ownerUsername = ownerUsername.trim();
  const profile = PROFILES[profileId];
  if (!hasCapacityFor({ instances: [] }, profile.cpus, profile.memoryMb)) {
    throw labError(400, 'O perfil excede a capacidade total do Laboratório.');
  }
  const state = loadState();
  const id = crypto.randomUUID();
  let instanceName;
  do {
    instanceName = buildInstanceName(ownerUsername);
  } while (state.instances.some(instance => instance.instanceName === instanceName));
  const now = new Date().toISOString();

  const record = {
    id,
    instanceName,
    baseImage: profile.baseImage,
    profileId: profile.id,
    cpus: profile.cpus,
    memoryMb: profile.memoryMb,
    ownerUsername,
    requestedBy: actor,
    ttlMinutes,
    ipAddress: null,
    rdpReady: false,
    state: 'QUEUED',
    error: null,
    createdAt: now,
    updatedAt: now,
    expiresAt: null,
  };

  state.instances.unshift(record);
  state.queue.push({
    id,
    instanceName,
    cpus: profile.cpus,
    memoryMb: profile.memoryMb,
  });
  saveState(state);

  auditVm(record, 'PROVISION_REQUESTED', actor, { reason: `TTL solicitado: ${ttlMinutes} minutos.` });

  scheduleQueue();
  return record;
}

function findInstance(state, instanceName) {
  const vm = state.instances.find(instance => instance.instanceName === instanceName && instance.state !== 'DELETED');
  if (!vm) throw labError(404, 'Instância não encontrada.');
  return vm;
}

async function controlPower(instanceName, action, actor) {
  if (!['start', 'acpipowerbutton'].includes(action)) {
    throw labError(400, 'Ação de energia inválida.');
  }
  return withVmOperation(instanceName, async () => {
    const vm = findInstance(loadState(), instanceName);
    const requiredState = action === 'start' ? 'STOPPED' : 'RUNNING';
    if (vm.state !== requiredState) throw labError(409, 'Ação incompatível com o estado da VM.');

    const auditAction = `POWER_${action.toUpperCase()}`;
    try {
      await callAgent(`/api/agent/vms/${encodeURIComponent(instanceName)}/power`, {
        method: 'POST',
        body: { action },
      });
    } catch (error) {
      auditVm(vm, auditAction, actor, { error: error.message });
      throw error;
    }

    // ACPI solicita desligamento. A reconciliação confirma quando a VM parar.
    const updated = updateInstance(vm.id, { rdpReady: false });
    auditVm(updated, auditAction, actor);
    return updated;
  });
}

async function destroyInstance(instanceName, actor) {
  return withVmOperation(instanceName, async () => {
    const state = loadState();
    const vm = findInstance(state, instanceName);
    if (vm.state === 'PROVISIONING') throw labError(409, 'A VM está sendo provisionada.');

    if (vm.state === 'QUEUED') {
      state.queue = state.queue.filter(job => job.id !== vm.id);
      const closed = closure('CANCELLED', actor);
      Object.assign(vm, closed, { updatedAt: closed.closedAt });
      saveState(state);
      auditVm(vm, 'PROVISION_CANCELLED', actor, { reason: 'Solicitação retirada da fila.' });
    } else {
      try {
        await callAgent(`/api/agent/vms/${encodeURIComponent(instanceName)}`, { method: 'DELETE' });
      } catch (error) {
        auditVm(vm, 'INSTANCE_DESTROYED', actor, { reason: 'Exclusão manual.', error: error.message });
        throw error;
      }
      const closed = updateInstance(vm.id, closure('MANUAL', actor));
      auditVm(closed, 'INSTANCE_DESTROYED', actor, { reason: 'Exclusão manual.' });
    }

    scheduleQueue();
    return { instanceName, deleted: true };
  });
}

module.exports = {
  getOverview,
  getHistory,
  requestProvision,
  controlPower,
  destroyInstance,
};
