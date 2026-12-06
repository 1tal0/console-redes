const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const AGENT_URL = (process.env.VDI_AGENT_URL || 'http://192.168.56.1:4000').replace(/\/+$/, '');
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

function appendAudit(entry) {
  const line = JSON.stringify({
    timestamp: new Date().toISOString(),
    module: 'VDI_LAB',
    ...entry,
  });
  try {
    fs.mkdirSync(path.dirname(AUDIT_FILE), { recursive: true });
    fs.appendFileSync(AUDIT_FILE, line + '\n', 'utf8');
  } catch (error) {
    console.error('Falha ao gravar auditoria do Laboratório:', error.message);
  }
}

async function callAgent(endpoint, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs || 45000);
  try {
    const res = await fetch(`${AGENT_URL}${endpoint}`, {
      method: options.method || 'GET',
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
    appendAudit({
      action: 'PROVISION_FAILED',
      actor: existing.requestedBy || existing.ownerUsername,
      instanceName: existing.instanceName,
      error: error.message,
    });
    return;
  }

  updateInstance(job.id, {
    uuid: agentRes.uuid,
    state: 'RUNNING',
    expiresAt: new Date(Date.now() + (existing.ttlMinutes || DEFAULT_TTL_MINUTES) * 60000).toISOString(),
    error: null,
  });
  appendAudit({
    action: 'PROVISION_SUCCESS',
    actor: existing.requestedBy || existing.ownerUsername,
    instanceName: existing.instanceName,
    profileId: existing.profileId,
  });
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

// Reconciliação de status, RDP e TTL em ciclos sem sobreposição.
async function reconcile() {
  try {
    for (const vm of loadState().instances) {
      if (!['RUNNING', 'STOPPED'].includes(vm.state) || vmOperations.has(vm.instanceName)) continue;
      await withVmOperation(vm.instanceName, async () => {
        const current = loadState().instances.find(instance => instance.id === vm.id);
        if (!['RUNNING', 'STOPPED'].includes(current.state)) return;
        const endpoint = `/api/agent/vms/${encodeURIComponent(vm.instanceName)}`;

        try {
          if (current.expiresAt && Date.now() >= Date.parse(current.expiresAt)) {
            await callAgent(endpoint, { method: 'DELETE' });
            updateInstance(vm.id, { state: 'DELETED', rdpReady: false });
            appendAudit({ action: 'TTL_EXPIRED_CLEANUP', actor: 'SYSTEM', instanceName: vm.instanceName });
            return;
          }

          const status = await callAgent(`${endpoint}/status`, { timeoutMs: 8000 });
          const running = status.vmState === 'running';
          updateInstance(vm.id, {
            ipAddress: status.ipAddress || current.ipAddress,
            rdpReady: running && Boolean(status.rdpReady),
            state: running ? 'RUNNING' : 'STOPPED',
          });
        } catch (error) {
          if (error.status !== 502) throw error;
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

  appendAudit({
    action: 'PROVISION_REQUESTED',
    actor,
    instanceName,
    profileId: profile.id,
  });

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

    await callAgent(`/api/agent/vms/${encodeURIComponent(instanceName)}/power`, {
      method: 'POST',
      body: { action },
    });

    // ACPI solicita desligamento. A reconciliação confirma quando a VM parar.
    const updated = updateInstance(vm.id, { rdpReady: false });
    appendAudit({ action: `POWER_${action.toUpperCase()}`, actor, instanceName });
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
      Object.assign(vm, { state: 'DELETED', rdpReady: false, updatedAt: new Date().toISOString() });
      saveState(state);
    } else {
      await callAgent(`/api/agent/vms/${encodeURIComponent(instanceName)}`, { method: 'DELETE' });
      updateInstance(vm.id, { state: 'DELETED', rdpReady: false });
    }

    appendAudit({ action: 'INSTANCE_DESTROYED', actor, instanceName });
    scheduleQueue();
    return { instanceName, deleted: true };
  });
}

module.exports = {
  getOverview,
  requestProvision,
  controlPower,
  destroyInstance,
};