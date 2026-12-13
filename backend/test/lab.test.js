// Testes automatizados do laboratório (T-VDI-02, T-VDI-03, T-VDI-04, T-SEG) com o agente real
// (vdi-agent/agent.js) sobre HTTP local e um VBoxManage simulado. Não substituem a evidência real.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const http = require('node:http');
const { EventEmitter, once } = require('node:events');
const path = require('node:path');
const sqlite = require('sqlite3');

Object.assign(process.env, {
  JWT_SECRET: crypto.randomBytes(32).toString('hex'),
  FTP_USER: 'test', FTP_PASS: crypto.randomUUID(),
  LAB_CREDENTIAL_KEY: crypto.randomBytes(32).toString('hex'),
  VDI_STATE_PATH: path.join(require('node:os').tmpdir(), `inexistente-${crypto.randomUUID()}.json`)
});
const database = new sqlite.Database(':memory:');
sqlite.Database = function () { return database; };

const { createAgent } = require('../../vdi-agent/agent');
const { createFakeVBox } = require('./helpers/fakeVBox');
const catalog = require('../../infra/base-image/catalogo.json');
const { createLabService, createAgentClient, setLabService } = require('../src/services/labService');
const { issueSession } = require('../src/services/sessionService');
const router = require('../src/routes/labRoutes');
const { auditRequest } = require('../src/middleware/auditMiddleware');
const { correlation } = require('../src/middleware/correlation');

const query = (sql, args = []) => new Promise((resolve, reject) =>
  database.all(sql, args, (err, rows) => err ? reject(err) : resolve(rows)));

async function user(role, username, permissions = []) {
  await query('INSERT INTO users(name,username,password,role,permissions_json) VALUES(?,?,?,?,?)',
    ['Teste', username, 'hash', role, JSON.stringify(permissions)]);
  const [row] = await query('SELECT * FROM users WHERE username=?', [username]);
  const { publicUser } = require('../src/services/permissions');
  return { row, user: publicUser(row), token: await issueSession(row, 'test') };
}

async function request(method, url, bearer, body) {
  const req = { method, url, path: `/lab${url}`, headers: bearer ? { authorization: `Bearer ${bearer}` } : {}, body };
  const res = Object.assign(new EventEmitter(), {
    locals: {}, statusCode: 200, headers: {},
    set(key, value) { this.headers[key] = value; return this; },
    status(value) { this.statusCode = value; return this; },
    json(value) { this.data = value; this.emit('finish'); return this; }
  });
  const finished = once(res, 'finish');
  correlation(req, res, () => auditRequest(req, res, () => router.handle(req, res, assert.ifError)));
  await finished;
  return res;
}

async function setup(t, { vbox = createFakeVBox(), leases = [], probe = async () => true, config = {}, freeMb = 8192 } = {}) {
  const token = crypto.randomBytes(24).toString('hex');
  // Memória do host fixada: o teste não depende da memória livre da máquina que o executa.
  const agent = createAgent({ runVBox: vbox.runVBox, catalog, token, allowedIp: '192.168.56.10', hostMemory: () => ({ totalMb: 16384, freeMb }) });
  const server = http.createServer(agent);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { agent.close(); server.close(); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  let clientTimeout = null;
  const client = createAgentClient(origin, token, { allowHttp: true });
  const callAgent = (endpoint, options = {}) => client(endpoint, clientTimeout ? { ...options, timeoutMs: clientTimeout(endpoint, options) ?? options.timeoutMs } : options);
  const make = () => createLabService({ catalog, callAgent, probeRdp: probe, listLeases: async () => leases, manual: true,
    config: { maxVms: 2, maxVcpu: 4, maxRamMb: 3072, hostMarginMb: 0, ...config } });
  const service = make();
  setLabService(service);
  await service.ensureSchema();
  for (const table of ['lab_tasks', 'lab_reservations', 'lab_transitions', 'lab_instances', 'lab_quotas']) await query(`DELETE FROM ${table}`);
  return { vbox, service, make, setClientTimeout: fn => { clientTimeout = fn; }, origin, token };
}

async function settle(service, rounds = 6) {
  for (let i = 0; i < rounds; i += 1) await service.tick();
}

test('T-SEG: leitor e operador sem permissão recebem 403 e a recusa é auditada', async t => {
  await setup(t);
  const reader = await user('leitor', 'seg-leitor');
  const operator = await user('operador', 'seg-op-sem-lab', ['ftp.read']);
  assert.equal((await request('GET', '/overview')).statusCode, 401);
  assert.equal((await request('GET', '/overview', reader.token)).statusCode, 403);
  assert.equal((await request('POST', '/instances', reader.token, { profileId: 'micro', requestId: 'req-leitor-01' })).statusCode, 403);
  assert.equal((await request('POST', '/instances', operator.token, { profileId: 'micro', requestId: 'req-op-0001' })).statusCode, 403);
  await new Promise(resolve => setImmediate(resolve));
  const denied = await query("SELECT * FROM audit_events WHERE module='Laboratório' AND outcome='negado'");
  assert.ok(denied.length >= 3);
  assert.ok(denied.every(row => row.correlation_id));
});

test('T-VDI-01/02/04: fluxo completo, idempotência, cota, proprietário e identidade própria', async t => {
  const { vbox, service } = await setup(t);
  const perms = ['lab.read', 'lab.provision', 'lab.power', 'lab.delete'];
  const a = await user('operador', 'vdi-ana', perms);
  const b = await user('operador', 'vdi-bruno', perms);

  // Idempotência: a mesma solicitação não cria outra VM.
  const first = await request('POST', '/instances', a.token, { profileId: 'micro', requestId: 'req-ana-000001' });
  assert.equal(first.statusCode, 202);
  const again = await request('POST', '/instances', a.token, { profileId: 'micro', requestId: 'req-ana-000001' });
  assert.equal(again.statusCode, 200);
  assert.equal(again.data.replay, true);
  assert.equal(again.data.instance.id, first.data.instance.id);
  // Cota por usuário (padrão: 1 VM).
  const over = await request('POST', '/instances', a.token, { profileId: 'micro', requestId: 'req-ana-000002' });
  assert.equal(over.statusCode, 409);
  assert.match(over.data.error, /Cota do usuário/);
  // Antes da prontidão não há dados de conexão.
  const early = await request('GET', `/instances/${first.data.instance.id}/connection`, a.token);
  assert.equal(early.statusCode, 409);

  await settle(service);
  let mine = (await request('GET', '/overview', a.token)).data;
  const vm = mine.instances[0];
  assert.equal(vm.state, 'AVAILABLE');
  assert.ok(vm.uuid && vm.ip && vm.rdpReady && vm.readySeconds !== null);
  assert.equal(vbox.calls.filter(args => args[0] === 'clonevm').length, 1, 'uma única clonagem');
  const clone = vbox.vms.get(vm.name);
  assert.equal(clone.cpus, 1);
  assert.equal(clone.memory, 1024);
  assert.equal(clone.props['/Lab/Owner'], 'vdi-ana');
  assert.equal(clone.props['/Lab/ManagedBy'], 'console-n2');
  assert.equal(clone.props['/Lab/Password'], undefined, 'credencial temporária removida após o primeiro boot');
  assert.notEqual(clone.mac1, vbox.vms.get('BASE-LINUX-v1').mac1);

  // Outro operador não vê nem age sobre a instância.
  const otherView = (await request('GET', '/overview', b.token)).data;
  assert.equal(otherView.instances.length, 0);
  assert.equal((await request('GET', `/instances/${vm.id}/connection`, b.token)).statusCode, 403);
  assert.equal((await request('DELETE', `/instances/${vm.id}`, b.token)).statusCode, 403);

  const conn = await request('GET', `/instances/${vm.id}/connection`, a.token);
  assert.equal(conn.statusCode, 200);
  assert.equal(conn.data.port, 3389);
  assert.match(conn.data.password, /^[A-Za-z0-9]{20}$/);

  // Segunda instância (outro dono): identidade distinta.
  const second = await request('POST', '/instances', b.token, { profileId: 'power', requestId: 'req-bruno-0001' });
  assert.equal(second.statusCode, 202);
  await settle(service);
  const vmB = (await request('GET', '/overview', b.token)).data.instances[0];
  assert.equal(vmB.state, 'AVAILABLE');
  const cloneB = vbox.vms.get(vmB.name);
  assert.notEqual(cloneB.uuid, clone.uuid);
  assert.notEqual(cloneB.mac1, clone.mac1);
  assert.notEqual(cloneB.guestHostname, clone.guestHostname);
  assert.notEqual(cloneB.machineId, clone.machineId);
  assert.equal(cloneB.cpus, 2);

  // Capacidade global (2 VMs): terceira solicitação recusada.
  const admin = await user('admin', 'vdi-admin');
  const full = await request('POST', '/instances', admin.token, { profileId: 'micro', requestId: 'req-admin-0001' });
  assert.equal(full.statusCode, 409);
  assert.match(full.data.error, /Capacidade/);

  // Desligar libera CPU/RAM; o disco (instância) continua contado.
  assert.equal((await request('POST', `/instances/${vm.id}/stop`, a.token)).statusCode, 202);
  await settle(service);
  mine = (await request('GET', '/overview', a.token)).data;
  assert.equal(mine.instances[0].state, 'STOPPED');
  assert.equal(mine.quota.usedRamMb, 0);
  assert.equal(mine.quota.usedVms, 1);

  // Exclusão controlada pelo proprietário; base e VMs existentes preservadas.
  const before = [...vbox.vms.keys()];
  assert.equal((await request('DELETE', `/instances/${vm.id}`, a.token)).statusCode, 202);
  await settle(service);
  assert.ok(!vbox.vms.has(vm.name));
  assert.ok(vbox.vms.has('BASE-LINUX-v1') && vbox.vms.has('Debian-Server'));
  assert.deepEqual([...vbox.vms.keys()].sort(), before.filter(name => name !== vm.name).sort());
  const transitions = (await request('GET', `/instances/${vm.id}/transitions`, a.token)).data.transitions.map(row => row.to_state);
  assert.deepEqual(transitions, ['REQUESTED', 'CREATING', 'STARTING', 'AVAILABLE', 'STOPPED', 'DELETING', 'DELETED']);

  // A auditoria liga solicitação, execução e resultado pelo identificador de correlação.
  const events = await query("SELECT correlation_id, action FROM audit_events WHERE module='Laboratório' AND resource = ?", [vm.name]);
  const requested = events.find(row => row.action === 'Solicitar VM');
  assert.ok(requested?.correlation_id);
  assert.ok(events.filter(row => row.correlation_id === requested.correlation_id).length >= 4);
});

test('T-VDI-02: solicitações concorrentes não ultrapassam a capacidade', async t => {
  const { service } = await setup(t, { config: { maxVms: 2 } });
  const users = [];
  for (let i = 0; i < 5; i += 1) users.push(await user('operador', `conc-${i}`, ['lab.read', 'lab.provision']));
  const results = await Promise.all(users.map((u, i) =>
    request('POST', '/instances', u.token, { profileId: 'micro', requestId: `req-conc-${i}-xyz` })));
  assert.equal(results.filter(r => r.statusCode === 202).length, 2);
  assert.equal(results.filter(r => r.statusCode === 409).length, 3);
  const [{ count }] = await query("SELECT COUNT(*) AS count FROM lab_reservations WHERE state IN ('reserved','committed')");
  assert.equal(count, 2);
  service.stop();
});

test('T-VDI-03: timeout na clonagem e reinício do backend reconciliam sem duplicar a VM', async t => {
  const vbox = createFakeVBox();
  // A clonagem demora mais do que o tempo de espera do backend (resultado desconhecido).
  let slow = true;
  vbox.hooks.before = async args => { if (args[0] === 'clonevm' && slow) await new Promise(resolve => setTimeout(resolve, 300)); };
  const ctx = await setup(t, { vbox });
  ctx.setClientTimeout(endpoint => endpoint === '/api/agent/vms' ? 100 : undefined);
  const owner = await user('admin', 'rec-admin');
  const res = await request('POST', '/instances', owner.token, { profileId: 'micro', requestId: 'req-rec-00001' });
  const id = res.data.instance.id;
  await ctx.service.tick();
  let [row] = await query('SELECT state FROM lab_instances WHERE id = ?', [id]);
  assert.equal(row.state, 'UNKNOWN');
  let [task] = await query('SELECT state FROM lab_tasks WHERE instance_id = ?', [id]);
  assert.equal(task.state, 'unknown');

  // O agente termina a clonagem; o backend "reinicia" (nova instância do serviço, mesmo banco).
  await new Promise(resolve => setTimeout(resolve, 400));
  slow = false;
  ctx.setClientTimeout(() => undefined);
  const restarted = ctx.make();
  setLabService(restarted);
  await settle(restarted);
  [row] = await query('SELECT * FROM lab_instances WHERE id = ?', [id]);
  assert.equal(row.state, 'AVAILABLE');
  assert.equal(vbox.calls.filter(args => args[0] === 'clonevm').length, 1, 'clonagem não repetida');
  assert.equal([...vbox.vms.keys()].filter(name => name.startsWith('LAB-')).length, 1);
  const [{ count }] = await query("SELECT COUNT(*) AS count FROM lab_reservations WHERE instance_id = ? AND state = 'committed'", [id]);
  assert.equal(count, 1);

  // Falha confirmada em etapa posterior: o clone parcial da própria operação é removido e a reserva liberada.
  vbox.hooks.before = async args => { if (args[0] === 'startvm') throw new Error('falha simulada no startvm'); };
  const other = await user('admin', 'rec-admin-2');
  const failed = await request('POST', '/instances', other.token, { profileId: 'micro', requestId: 'req-rec-00002' });
  await settle(restarted);
  [row] = await query('SELECT * FROM lab_instances WHERE id = ?', [failed.data.instance.id]);
  assert.equal(row.state, 'FAILED');
  assert.ok(!vbox.vms.has(row.name), 'clone parcial removido');
  const reservations = await query('SELECT state FROM lab_reservations WHERE instance_id = ?', [row.id]);
  assert.deepEqual(reservations.map(r => r.state), ['released']);
});

test('T-VDI-04: o agente recusa base, VMs sem marcador, UUID e proprietário divergentes', async t => {
  const { origin, token, vbox } = await setup(t);
  const call = (endpoint, body) => fetch(`${origin}${endpoint}`, { method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
  assert.equal((await call('/api/agent/vms/BASE-LINUX-v1/delete', { owner: 'x', uuid: crypto.randomUUID() })).status, 400);
  assert.equal((await call('/api/agent/vms/Debian-Server/delete', { owner: 'x', uuid: crypto.randomUUID() })).status, 400);
  vbox.vms.set('LAB-MANUAL-01', { uuid: crypto.randomUUID(), state: 'poweroff', cpus: 1, memory: 1024, mac1: '080027000001', props: {} });
  assert.equal((await call('/api/agent/vms/LAB-MANUAL-01/delete', { owner: 'x', uuid: vbox.vms.get('LAB-MANUAL-01').uuid })).status, 403);
  vbox.vms.get('LAB-MANUAL-01').props = { '/Lab/ManagedBy': 'console-n2', '/Lab/Owner': 'ana' };
  assert.equal((await call('/api/agent/vms/LAB-MANUAL-01/delete', { owner: 'bruno', uuid: vbox.vms.get('LAB-MANUAL-01').uuid })).status, 409);
  assert.equal((await call('/api/agent/vms/LAB-MANUAL-01/delete', { owner: 'ana', uuid: crypto.randomUUID() })).status, 409);
  const noToken = await fetch(`${origin}/api/agent/inventory`);
  assert.equal(noToken.status, 401);
  assert.equal((await fetch(`${origin}/health`)).status, 200);
  assert.ok(vbox.vms.has('LAB-MANUAL-01'));
});

test('T-VDI-02: sem memória física livre no host a solicitação espera e não clona', async t => {
  const vbox = createFakeVBox();
  const ctx = await setup(t, { vbox, freeMb: 600 });
  const owner = await user('admin', 'mem-admin');
  const res = await request('POST', '/instances', owner.token, { profileId: 'micro', requestId: 'req-mem-00001' });
  assert.equal(res.statusCode, 202);
  await ctx.service.tick();
  const [row] = await query('SELECT state, waiting_reason FROM lab_instances WHERE id = ?', [res.data.instance.id]);
  assert.equal(row.state, 'REQUESTED');
  assert.match(row.waiting_reason, /Aguardando memória do host/);
  assert.equal(vbox.calls.filter(args => args[0] === 'clonevm').length, 0, 'nenhuma clonagem sem memória');
});

test('T-VDI-01 (regressão real): falha transitória ao ler propriedades durante o boot não derruba a VM', async t => {
  const vbox = createFakeVBox();
  let failures = 0;
  vbox.hooks.before = async args => {
    // Reproduz o observado no host: logo após o startvm, "guestproperty enumerate" falha por alguns ciclos.
    if (args[0] === 'guestproperty' && args[1] === 'enumerate' && vbox.vms.get(args[2])?.state === 'running' && failures < 3) {
      failures += 1;
      throw new Error('VBoxManage guestproperty enumerate falhou: VM em inicialização');
    }
  };
  const ctx = await setup(t, { vbox });
  const owner = await user('admin', 'boot-admin');
  const res = await request('POST', '/instances', owner.token, { profileId: 'micro', requestId: 'req-boot-00001' });
  await settle(ctx.service, 10);
  const [row] = await query('SELECT state, error FROM lab_instances WHERE id = ?', [res.data.instance.id]);
  assert.equal(failures, 3, 'as falhas transitórias ocorreram');
  assert.equal(row.state, 'AVAILABLE', row.error);
  assert.equal([...vbox.vms.keys()].filter(name => name.startsWith('LAB-')).length, 1);
});
