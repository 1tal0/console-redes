// Agente do host físico (seção 8.3.1, item 4, p.8): operações delimitadas sobre o VirtualBox.
// Nunca recebe comandos de shell: cada rota mapeia para argumentos fixos do VBoxManage (execFile).
const crypto = require('node:crypto');
const express = require('express');
const fs = require('node:fs');
const os = require('node:os');
const { performance } = require('node:perf_hooks');
const { createOpLog, OUTCOMES } = require('./opLog');

const MANAGED_BY = 'console-n2';
const NAME = /^LAB-[A-Z0-9-]{3,40}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const OPERATION = /^[0-9a-f-]{36}$/i;
const HOSTNAME = /^lab-[a-z0-9-]{3,40}$/;
const OWNER = /^[A-Za-z0-9._@-]{1,64}$/;
const USERNAME = /^[a-z_][a-z0-9_-]{2,31}$/;
const PASSWORD = /^[A-Za-z0-9]{16,64}$/;
// Contexto enviado pelo backend só para o log operacional (A15-PEND-004); não altera a autorização.
const PURPOSES = new Set(['provisionar', 'prontidao', 'iniciar', 'desligar', 'excluir', 'limpeza-parcial', 'reconciliar']);
const ACTIONS = ['clonar', 'configurar', 'iniciar', 'desligar', 'excluir', 'limpar recurso parcial', 'limpar clone parcial',
  'consultar estado', 'remover credencial temporária', 'reconciliar', 'inventariar', 'coletar métricas', 'requisição recusada'];
const LOG_CURSOR = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z#\d{6}$/;

function agentError(status, message) {
  return Object.assign(new Error(message), { status });
}

function parseMachineReadable(output) {
  const props = {};
  for (const line of output.split(/\r?\n/)) {
    const index = line.indexOf('=');
    if (index > 0) props[line.slice(0, index).replace(/^"|"$/g, '')] = line.slice(index + 1).replace(/^"|"$/g, '');
  }
  return props;
}

function parseVmList(output) {
  return output.split(/\r?\n/).map(line => line.match(/^"(.+)"\s+\{(.+)\}$/)).filter(Boolean)
    .map(([, name, uuid]) => ({ name, uuid }));
}

function parseGuestProperties(output) {
  const props = {};
  for (const line of output.split(/\r?\n/)) {
    // VirtualBox 7: "/Lab/Owner = 'aluno' @ 2026-... , flags=" ; 6.x: "Name: /Lab/Owner, value: aluno, ..."
    let match = line.match(/^(\S+)\s+=\s+'(.*)'(?:\s+@.*)?$/);
    if (!match) match = line.match(/^Name:\s*([^,]+),\s*value:\s*([^,]*),/);
    if (match) props[match[1].trim()] = match[2];
  }
  return props;
}

function parseMetrics(output) {
  const values = {};
  for (const line of output.split(/\r?\n/)) {
    const match = line.match(/^(\S+)\s+(\S+\/\S+)\s+(.+)$/);
    if (!match || match[2] === 'Metric') continue;
    const number = Number.parseFloat(match[3]);
    if (Number.isFinite(number)) values[match[2]] = { value: number, unit: match[3].replace(/^[\d.,\s]+/, '').trim() };
  }
  return values;
}

function createAgent({ runVBox, catalog, token, allowedIp, version = '2.1.0', diskPath = 'C:\\', clock = Date,
  opLog = createOpLog(), hostMemory = () => ({ totalMb: Math.round(os.totalmem() / 1048576), freeMb: Math.round(os.freemem() / 1048576) }) }) {
  if (!token) throw new Error('Configure VDI_AGENT_TOKEN antes de iniciar o agente.');
  const tokenBuffer = Buffer.from(`Bearer ${token}`);
  const bases = new Map(catalog.images.map(image => [image.id, image]));
  const locks = new Set();
  const metricsReady = new Set();
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16kb' }));

  // Amostragem própria da CPU do host a cada 5 s (fonte: os.cpus, Node.js).
  let cpuSample = { percent: null, sampledAt: null };
  let previous = os.cpus().map(cpu => cpu.times);
  const sampler = setInterval(() => {
    const current = os.cpus().map(cpu => cpu.times);
    let idle = 0;
    let total = 0;
    current.forEach((times, index) => {
      const before = previous[index] || times;
      const delta = Object.keys(times).reduce((sum, key) => sum + (times[key] - before[key]), 0);
      total += delta;
      idle += times.idle - before.idle;
    });
    previous = current;
    if (total > 0) cpuSample = { percent: Math.round((1 - idle / total) * 1000) / 10, sampledAt: new Date(clock.now()).toISOString() };
  }, 5000);
  sampler.unref?.();

  function normalizeIp(ip) {
    return ip?.startsWith('::ffff:') ? ip.slice(7) : ip || '';
  }

  const printablePath = req => `${req.method} ${String(req.path).replace(/[^\x20-\x7e]/g, '?').slice(0, 120)}`;
  function logContext(req) {
    const h = req.headers;
    const op = h['x-lab-operation-id'];
    const corr = h['x-correlation-id'];
    return {
      operationId: typeof op === 'string' && OPERATION.test(op) ? op.toLowerCase() : null,
      correlationId: typeof corr === 'string' && UUID.test(corr) ? corr.toLowerCase() : null,
      purpose: PURPOSES.has(h['x-lab-purpose']) ? h['x-lab-purpose'] : null
    };
  }

  // Restrição de origem (rede host-only administrativa) antes de qualquer rota.
  app.use((req, res, next) => {
    const ip = normalizeIp(req.socket.remoteAddress);
    if (allowedIp && ip !== allowedIp && ip !== '127.0.0.1' && ip !== '::1') {
      opLog.record({ action: 'requisição recusada', route: printablePath(req), outcome: 'recusado', status: 403, errorCode: 403,
        message: `Origem não autorizada (${ip.replace(/[^0-9a-fA-F:.]/g, '').slice(0, 45)}).` });
      return res.status(403).json({ error: 'Origem não autorizada.' });
    }
    return next();
  });

  app.get('/health', (_req, res) => res.json({ status: 'ok', version, time: new Date(clock.now()).toISOString() }));

  // Autenticação por token de serviço, comparado em tempo constante.
  app.use((req, res, next) => {
    const received = Buffer.from(req.headers.authorization || '');
    if (received.length !== tokenBuffer.length || !crypto.timingSafeEqual(received, tokenBuffer)) {
      opLog.record({ action: 'requisição recusada', route: printablePath(req), ...logContext(req), outcome: 'recusado', status: 401,
        errorCode: 401, message: 'Token inválido ou ausente.' });
      return res.status(401).json({ error: 'Token inválido ou ausente.' });
    }
    return next();
  });

  async function vmInfo(name) {
    try {
      const { stdout } = await runVBox(['showvminfo', name, '--machinereadable']);
      return parseMachineReadable(stdout);
    } catch {
      return null;
    }
  }

  // Falha ao ler as propriedades (ex.: VM no instante do boot) é transitória: nunca vira "VM sem marcador".
  async function guestProps(name) {
    try {
      const { stdout } = await runVBox(['guestproperty', 'enumerate', name]);
      return parseGuestProperties(stdout);
    } catch {
      throw agentError(503, 'Propriedades da VM indisponíveis no momento; tente novamente.');
    }
  }

  async function describe(name) {
    const info = await vmInfo(name);
    if (!info) return null;
    const props = await guestProps(name);
    return {
      name,
      uuid: info.UUID || null,
      state: info.VMState || 'unknown',
      cpus: Number(info.cpus) || null,
      memoryMb: Number(info.memory) || null,
      macAddress1: info.macaddress1 || null,
      managed: props['/Lab/ManagedBy'] === MANAGED_BY,
      owner: props['/Lab/Owner'] || null,
      operationId: props['/Lab/OperationId'] || null,
      hostname: props['/Lab/Hostname'] || null,
      imageVersion: props['/Lab/ImageVersion'] || null,
      firstbootDone: props['/Lab/FirstbootDone'] === '1',
      guestIp: props['/VirtualBox/GuestInfo/Net/0/V4/IP'] || null,
      passwordPending: Object.hasOwn(props, '/Lab/Password')
    };
  }

  function assertName(name) {
    if (typeof name !== 'string' || !NAME.test(name)) throw agentError(400, 'Nome de instância inválido (LAB-...).');
    if (bases.has(name)) throw agentError(403, 'Operação bloqueada na imagem-base.');
  }

  // Só age em VM do projeto: marcador do console, dono e UUID (ou operação, na limpeza parcial).
  async function ownedVm(name, { uuid, owner, operationId }) {
    assertName(name);
    if (typeof owner !== 'string' || !OWNER.test(owner)) throw agentError(400, 'Proprietário inválido.');
    if (uuid !== undefined && (typeof uuid !== 'string' || !UUID.test(uuid))) throw agentError(400, 'UUID inválido.');
    if (operationId !== undefined && (typeof operationId !== 'string' || !OPERATION.test(operationId))) {
      throw agentError(400, 'Operação inválida.');
    }
    if (!uuid && !operationId) throw agentError(400, 'Informe o UUID da instância.');
    const vm = await describe(name);
    if (!vm) throw agentError(404, 'Instância não encontrada no VirtualBox.');
    if (!vm.managed) throw agentError(403, 'VM não pertence ao Console N2.');
    if (vm.owner !== owner) throw agentError(409, 'Proprietário divergente.');
    if (uuid && vm.uuid?.toLowerCase() !== uuid.toLowerCase()) throw agentError(409, 'UUID divergente.');
    if (!uuid && vm.operationId !== operationId) throw agentError(409, 'Operação divergente.');
    return vm;
  }

  async function withLock(name, work) {
    if (locks.has(name)) throw agentError(409, 'Já existe uma operação em andamento nesta instância.');
    locks.add(name);
    try {
      return await work();
    } finally {
      locks.delete(name);
    }
  }

  // meta.action: nome da operação no log (texto ou função do pedido); meta.log: 'always' (padrão), 'failures',
  // 'never' ou função (req, resultado, contexto) → registrar o sucesso?; meta.details: campos extraídos do resultado.
  const handle = (fn, meta = {}) => async (req, res) => {
    const started = performance.now();
    const ctx = logContext(req);
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const secrets = [body.password];
    const base = () => {
      const named = [req.params.name, body.instanceName].find(value => typeof value === 'string' && NAME.test(value));
      const bodyOp = typeof body.operationId === 'string' && OPERATION.test(body.operationId) ? body.operationId.toLowerCase() : null;
      const paramOp = typeof req.params.operationId === 'string' && OPERATION.test(req.params.operationId)
        ? req.params.operationId.toLowerCase() : null;
      return {
        action: typeof meta.action === 'function' ? meta.action(req) : meta.action,
        purpose: ctx.purpose, route: `${req.method} ${req.route?.path || req.path}`,
        operationId: ctx.operationId || bodyOp || paramOp, correlationId: ctx.correlationId,
        vm: named || null, uuid: typeof body.uuid === 'string' && UUID.test(body.uuid) ? body.uuid.toLowerCase() : null
      };
    };
    const elapsed = () => performance.now() - started;
    try {
      const result = await fn(req, res);
      const log = meta.log || 'always';
      const keep = typeof log === 'function' ? log(req, result, ctx) : log === 'always';
      if (keep && meta.action) {
        const fields = { ...base(), ...(meta.details ? meta.details(result) : {}) };
        opLog.record({ ...fields, outcome: 'sucesso', status: 200, durationMs: elapsed() }, secrets);
      }
      res.json(result);
    } catch (error) {
      const status = error.status || 500;
      if (status >= 500) console.error(new Date().toISOString(), req.method, req.path, error.message);
      if (meta.action && meta.log !== 'never') {
        opLog.record({ ...base(), outcome: status >= 500 ? 'falha' : 'recusado', status, errorCode: status,
          durationMs: elapsed(), message: error.message }, secrets);
      }
      res.status(status).json({ error: error.status ? error.message : 'Falha ao executar a operação no VirtualBox.' });
    }
  };
  const vmDetails = vm => (vm ? { vm: vm.name, uuid: vm.uuid ? String(vm.uuid).toLowerCase() : null, state: vm.state || null } : {});

  app.get('/api/agent/inventory', handle(async () => {
    const [{ stdout: versionOut }, { stdout: allOut }] = await Promise.all([runVBox(['--version']), runVBox(['list', 'vms'])]);
    const registered = parseVmList(allOut);
    const managed = [];
    const unmanagedLab = [];
    const unreadable = [];
    for (const { name } of registered.filter(vm => NAME.test(vm.name))) {
      let vm;
      try {
        vm = await describe(name);
      } catch {
        unreadable.push(name); // registrada, mas propriedades ilegíveis agora: presente, sem conclusão
        continue;
      }
      if (vm?.managed) managed.push(vm); else unmanagedLab.push(name);
    }
    const images = [];
    for (const image of catalog.images) {
      const info = await vmInfo(image.id);
      images.push({ id: image.id, version: image.version, registered: Boolean(info), state: info?.VMState || null,
        snapshot: image.snapshot, snapshotPresent: info ? Object.values(info).includes(image.snapshot) : false });
    }
    let freeDiskGb = null;
    try {
      const stats = fs.statfsSync(diskPath);
      freeDiskGb = Number(((stats.bavail * stats.bsize) / 1024 ** 3).toFixed(2));
    } catch { /* indisponível */ }
    return {
      host: {
        hostname: os.hostname(), platform: os.platform(), cpus: os.cpus().length,
        totalMemoryMb: hostMemory().totalMb, freeMemoryMb: hostMemory().freeMb,
        freeDiskGb, vboxVersion: versionOut.trim(), agentVersion: version,
        sampledAt: new Date(clock.now()).toISOString()
      },
      images, managedVms: managed, unmanagedLabVms: unmanagedLab, unreadableLabVms: unreadable
    };
  }, { action: 'inventariar', log: 'failures' }));

  app.get('/api/agent/metrics', handle(async () => {
    const { stdout } = await runVBox(['list', 'runningvms']);
    const vms = [];
    for (const { name, uuid } of parseVmList(stdout).filter(vm => NAME.test(vm.name))) {
      try {
        // A coleta precisa ser configurada com a VM já em execução; feita aqui, uma vez por instância.
        if (!metricsReady.has(uuid)) {
          await runVBox(['metrics', 'setup', '--period', '5', '--samples', '1', name,
            'CPU/Load,RAM/Usage,Guest/CPU/Load,Guest/RAM/Usage']);
          metricsReady.add(uuid);
        }
        const { stdout: metrics } = await runVBox(['metrics', 'query', name,
          'CPU/Load/User,CPU/Load/Kernel,RAM/Usage/Used,Guest/CPU/Load/User,Guest/RAM/Usage/Total,Guest/RAM/Usage/Free']);
        vms.push({ name, metrics: parseMetrics(metrics) });
      } catch {
        vms.push({ name, metrics: {} });
      }
    }
    return {
      source: 'vdi-agent no host físico (os.cpus/os.freemem do Node.js; VBoxManage metrics para as VMs)',
      intervalSeconds: 5,
      collectedAt: new Date(clock.now()).toISOString(),
      host: {
        cpuPercent: cpuSample.percent, cpuSampledAt: cpuSample.sampledAt,
        totalMemoryMb: hostMemory().totalMb, freeMemoryMb: hostMemory().freeMb
      },
      vms
    };
  }, { action: 'coletar métricas', log: 'failures' }));

  // Etapa 1 (idempotente): clonar a partir do snapshot da base e marcar a VM com a operação.
  app.post('/api/agent/vms', handle(async req => {
    const { operationId, instanceName, baseImage, owner } = req.body || {};
    assertName(instanceName);
    if (typeof operationId !== 'string' || !OPERATION.test(operationId)) throw agentError(400, 'Operação inválida.');
    if (typeof owner !== 'string' || !OWNER.test(owner)) throw agentError(400, 'Proprietário inválido.');
    const image = bases.get(baseImage);
    if (!image) throw agentError(400, 'Imagem-base fora do catálogo.');
    return withLock(instanceName, async () => {
      const existing = await describe(instanceName);
      if (existing) {
        if (existing.operationId !== operationId || !existing.managed) throw agentError(409, 'Já existe VM com este nome.');
        return { ...existing, created: false };
      }
      const cloneArgs = ['clonevm', image.id, '--name', instanceName, '--register', '--mode', 'machine'];
      if (image.snapshot) cloneArgs.push('--snapshot', image.snapshot);
      await runVBox(cloneArgs, { timeoutMs: 600000 });
      try {
        for (const [key, value] of [['/Lab/ManagedBy', MANAGED_BY], ['/Lab/OperationId', operationId],
          ['/Lab/Owner', owner], ['/Lab/ImageVersion', image.version]]) {
          await runVBox(['guestproperty', 'set', instanceName, key, value]);
        }
      } catch (error) {
        // Clone criado por esta chamada sem marcador: remove somente ele.
        const cleanupStarted = performance.now();
        let cleanup = null;
        await runVBox(['unregistervm', instanceName, '--delete']).catch(failure => { cleanup = failure; });
        opLog.record({ action: 'limpar clone parcial', purpose: 'limpeza-parcial', route: 'POST /api/agent/vms',
          operationId: operationId.toLowerCase(), vm: instanceName, outcome: cleanup ? 'falha' : 'sucesso',
          durationMs: performance.now() - cleanupStarted,
          message: cleanup ? `Remoção do clone sem marcador falhou: ${cleanup.message}` : `Clone sem marcador removido após: ${error.message}` });
        throw error;
      }
      return { ...(await describe(instanceName)), created: true };
    });
  }, { action: 'clonar', details: vm => ({ ...vmDetails(vm), state: vm.created ? 'clonada' : 'já existente (idempotente)' }) }));

  // Etapa 2 (idempotente): recursos, MAC próprio e parâmetros de identidade para o primeiro boot.
  app.post('/api/agent/vms/:name/configure', handle(async req => {
    const { name } = req.params;
    const { operationId, owner, cpus, memoryMb, hostname, username, password } = req.body || {};
    if (!catalog.profiles.some(profile => profile.cpus === cpus && profile.memoryMb === memoryMb)) {
      throw agentError(400, 'Combinação de CPU/memória fora dos perfis do catálogo.');
    }
    if (typeof hostname !== 'string' || !HOSTNAME.test(hostname)) throw agentError(400, 'Hostname inválido.');
    if (typeof username !== 'string' || !USERNAME.test(username)) throw agentError(400, 'Usuário inválido.');
    if (typeof password !== 'string' || !PASSWORD.test(password)) throw agentError(400, 'Credencial inválida.');
    return withLock(name, async () => {
      const vm = await ownedVm(name, { owner, operationId });
      if (vm.state !== 'poweroff' && vm.state !== 'aborted') {
        if (vm.hostname === hostname) return { ...vm, configured: true };
        throw agentError(409, 'A VM precisa estar desligada para ser configurada.');
      }
      await runVBox(['modifyvm', name, '--cpus', String(cpus), '--memory', String(memoryMb),
        '--macaddress1', 'auto', '--macaddress2', 'auto', '--vrde', 'off']);
      for (const [key, value] of [['/Lab/Hostname', hostname], ['/Lab/User', username], ['/Lab/Password', password]]) {
        await runVBox(['guestproperty', 'set', name, key, value]);
      }
      await runVBox(['guestproperty', 'delete', name, '/Lab/FirstbootDone']).catch(() => {});
      return { ...(await describe(name)), configured: true };
    });
  }, { action: 'configurar', details: vmDetails }));

  app.post('/api/agent/vms/:name/start', handle(async req => {
    const { name } = req.params;
    return withLock(name, async () => {
      const vm = await ownedVm(name, req.body || {});
      if (vm.state !== 'running') {
        await runVBox(['startvm', name, '--type', 'headless'], { timeoutMs: 120000 });
        await runVBox(['metrics', 'setup', '--period', '5', '--samples', '1', name,
          'CPU/Load,RAM/Usage,Guest/CPU/Load,Guest/RAM/Usage']).catch(() => {});
      }
      return describe(name);
    });
  }, { action: 'iniciar', details: vmDetails }));

  app.post('/api/agent/vms/:name/stop', handle(async req => {
    const { name } = req.params;
    const mode = req.body?.mode === 'poweroff' ? 'poweroff' : 'acpipowerbutton';
    return withLock(name, async () => {
      const vm = await ownedVm(name, req.body || {});
      if (vm.state === 'running') await runVBox(['controlvm', name, mode]);
      return { ...(await describe(name)), requestedMode: mode };
    });
  }, { action: 'desligar', details: vm => ({ ...vmDetails(vm), state: `${vm?.state || '?'} (pedido ${vm?.requestedMode})` }) }));

  app.post('/api/agent/vms/:name/status', handle(async req => {
    const { name } = req.params;
    const vm = await ownedVm(name, req.body || {});
    // A credencial temporária some do convidado quando o primeiro boot confirma o uso.
    if (vm.firstbootDone && vm.passwordPending) {
      await runVBox(['guestproperty', 'delete', name, '/Lab/Password']).catch(() => {});
      vm.passwordPending = false;
      vm.credentialRemoved = true;
    }
    return vm;
  }, {
    // Consulta frequente (prontidão, confirmação do desligamento): só entra no log quando muda algo ou na reconciliação.
    action: 'consultar estado',
    log: (_req, vm, ctx) => Boolean(vm?.credentialRemoved) || ctx.purpose === 'reconciliar',
    details: vm => ({ ...vmDetails(vm), ...(vm?.credentialRemoved ? { action: 'remover credencial temporária' } : {}) })
  }));

  app.post('/api/agent/vms/:name/delete', handle(async req => {
    const { name } = req.params;
    return withLock(name, async () => {
      const vm = await ownedVm(name, req.body || {});
      if (vm.state === 'running' || vm.state === 'paused') {
        await runVBox(['controlvm', name, 'poweroff']).catch(() => {});
      }
      await runVBox(['unregistervm', name, '--delete'], { timeoutMs: 180000 });
      return { name, uuid: vm.uuid, deleted: true };
    });
  }, {
    action: req => (req.body?.operationId && !req.body?.uuid ? 'limpar recurso parcial' : 'excluir'),
    details: vm => ({ vm: vm.name, uuid: vm.uuid ? String(vm.uuid).toLowerCase() : null, state: 'excluída' })
  }));

  // Busca por operação: permite ao backend reconciliar um timeout antes de repetir a clonagem.
  app.get('/api/agent/operations/:operationId', handle(async req => {
    const { operationId } = req.params;
    if (!OPERATION.test(operationId)) throw agentError(400, 'Operação inválida.');
    const { stdout } = await runVBox(['list', 'vms']);
    let unreadable = false;
    for (const { name } of parseVmList(stdout).filter(vm => NAME.test(vm.name))) {
      let vm;
      try { vm = await describe(name); } catch { unreadable = true; continue; }
      if (vm?.managed && vm.operationId === operationId) return { found: true, vm, inProgress: locks.has(name) };
    }
    // Sem conclusão possível se alguma VM do laboratório estava ilegível: o backend aguarda.
    if (unreadable) throw agentError(503, 'Há VMs do laboratório com propriedades ilegíveis; reconcilie novamente.');
    return { found: false, inProgress: [...locks].length > 0 && req.query.name ? locks.has(String(req.query.name)) : false };
  }, {
    action: 'reconciliar',
    // A busca por operação também é usada na limpeza parcial; entra no log quando o backend informa o motivo.
    log: (_req, _result, ctx) => Boolean(ctx.purpose),
    details: result => (result.found ? { ...vmDetails(result.vm), state: `encontrada${result.inProgress ? ' (em andamento)' : ''}` }
      : { state: 'não encontrada no host' })
  }));

  // Consulta do log operacional (somente leitura; o cliente nunca informa arquivo ou caminho).
  app.get('/api/agent/logs', handle(async req => {
    const q = req.query;
    const one = value => (Array.isArray(value) ? undefined : value);
    const operationId = one(q.operationId); const vm = one(q.vm); const action = one(q.action);
    const outcome = one(q.outcome); const before = one(q.before); const limit = one(q.limit);
    if (operationId !== undefined && !OPERATION.test(operationId)) throw agentError(400, 'operationId inválido.');
    if (vm !== undefined && !NAME.test(vm) && !UUID.test(vm)) throw agentError(400, 'VM inválida (nome LAB-... ou UUID).');
    if (action !== undefined && !ACTIONS.includes(action)) throw agentError(400, 'Operação inválida.');
    if (outcome !== undefined && !OUTCOMES.includes(outcome)) throw agentError(400, 'Resultado inválido.');
    if (before !== undefined && !LOG_CURSOR.test(before)) throw agentError(400, 'Cursor inválido.');
    if (limit !== undefined && (!/^\d{1,3}$/.test(limit) || Number(limit) < 1 || Number(limit) > 200)) {
      throw agentError(400, 'Limite entre 1 e 200.');
    }
    return { ...opLog.query({ operationId: operationId?.toLowerCase(), vm, action, outcome, before, limit: limit ? Number(limit) : 50 }),
      actions: ACTIONS, outcomes: OUTCOMES };
  }));

  app.use((_req, res) => res.status(404).json({ error: 'Rota inexistente no agente.' }));
  app.close = () => clearInterval(sampler);
  return app;
}

module.exports = { createAgent, parseGuestProperties, parseMachineReadable, parseMetrics, parseVmList, MANAGED_BY };
