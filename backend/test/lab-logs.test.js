// Logs operacionais do agente (A15-PEND-004; seções 8.3.1 item 4 e 8.5): o agente real (vdi-agent/agent.js) com
// VBoxManage simulado grava JSONL num diretório temporário; o backend consulta pelo /api/lab/logs com a regra de
// proprietário. Simulação só para teste automatizado; a evidência real fica em docs/evidencias.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter, once } = require('node:events');
const sqlite = require('sqlite3');

Object.assign(process.env, {
  JWT_SECRET: crypto.randomBytes(32).toString('hex'),
  FTP_USER: 'test', FTP_PASS: crypto.randomUUID(),
  LAB_CREDENTIAL_KEY: crypto.randomBytes(32).toString('hex'),
  VDI_STATE_PATH: path.join(os.tmpdir(), `inexistente-${crypto.randomUUID()}.json`)
});
const database = new sqlite.Database(':memory:');
sqlite.Database = function () { return database; };

const { createAgent } = require('../../vdi-agent/agent');
const { createOpLog } = require('../../vdi-agent/opLog');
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
  return { token: await issueSession(row, 'test') };
}

async function request(method, url, bearer, body) {
  const parsed = new URL(url, 'http://x');
  const req = { method, url, path: `/lab${parsed.pathname}`, query: Object.fromEntries(parsed.searchParams),
    headers: bearer ? { authorization: `Bearer ${bearer}` } : {}, body };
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

test('ciclo completo registrado no log do agente, filtros, paginação, proprietário e ausência de segredos', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cn2-oplog-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const vbox = createFakeVBox();
  const token = crypto.randomBytes(24).toString('hex');
  const agent = createAgent({ runVBox: vbox.runVBox, catalog, token, allowedIp: '192.168.56.10',
    hostMemory: () => ({ totalMb: 16384, freeMb: 8192 }), opLog: createOpLog({ dir }) });
  const server = http.createServer(agent);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { agent.close(); server.close(); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const service = createLabService({ catalog, callAgent: createAgentClient(origin, token, { allowHttp: true }),
    probeRdp: async () => true, listLeases: async () => [], manual: true,
    config: { maxVms: 2, maxVcpu: 4, maxRamMb: 3072, hostMarginMb: 0 } });
  setLabService(service);
  await service.ensureSchema();
  const settle = async () => { for (let i = 0; i < 6; i += 1) await service.tick(); };

  const perms = ['lab.read', 'lab.provision', 'lab.power', 'lab.delete'];
  const ana = await user('operador', 'log-ana', perms);
  const bruno = await user('operador', 'log-bruno', perms);
  const leitor = await user('leitor', 'log-leitor');
  const admin = await user('admin', 'log-admin');

  // Provisionar → (prontidão) → desligar → iniciar → excluir.
  const created = await request('POST', '/instances', ana.token, { profileId: 'micro', requestId: 'req-log-ana-01' });
  assert.equal(created.statusCode, 202);
  await settle();
  const vm = (await request('GET', '/overview', ana.token)).data.instances[0];
  assert.equal(vm.state, 'AVAILABLE');
  const password = (await request('GET', `/instances/${vm.id}/connection`, ana.token)).data.password;
  assert.match(password, /^[A-Za-z0-9]{16,}$/);
  for (const [method, suffix] of [['POST', '/stop'], ['POST', '/start'], ['DELETE', '']]) {
    assert.equal((await request(method, `/instances/${vm.id}${suffix}`, ana.token)).statusCode, 202);
    await settle();
  }
  const tasks = await query('SELECT type, operation_id, correlation_id FROM lab_tasks ORDER BY created_at');
  assert.deepEqual(tasks.map(row => row.type), ['provision', 'stop', 'start', 'delete']);

  // Administrador: todas as operações, correlacionadas pelo operationId e pela correlação da tarefa.
  const all = (await request('GET', '/logs?limit=100', admin.token)).data;
  assert.equal(all.scope, 'todas');
  const byAction = action => all.entries.filter(entry => entry.action === action);
  for (const action of ['clonar', 'configurar', 'iniciar', 'desligar', 'excluir', 'remover credencial temporária']) {
    assert.ok(byAction(action).length >= 1, `registro de ${action}`);
  }
  const provision = tasks[0];
  for (const entry of [...byAction('clonar'), ...byAction('configurar')]) {
    assert.equal(entry.operationId, provision.operation_id);
    assert.equal(entry.correlationId, provision.correlation_id);
    assert.equal(entry.purpose, 'provisionar');
  }
  assert.equal(byAction('desligar')[0].operationId, tasks[1].operation_id);
  assert.equal(byAction('excluir')[0].operationId, tasks[3].operation_id);
  assert.ok(all.entries.every(entry => entry.outcome === 'sucesso' && Number.isInteger(entry.durationMs) && entry.vm === vm.name));
  assert.ok(byAction('excluir')[0].uuid === vm.uuid.toLowerCase());
  assert.ok(all.entries.length <= 10, 'consultas de estado frequentes não poluem o log');

  // Filtros e paginação.
  const onlyProvision = (await request('GET', `/logs?operationId=${provision.operation_id}`, admin.token)).data.entries;
  assert.ok(onlyProvision.length >= 3 && onlyProvision.every(entry => entry.operationId === provision.operation_id));
  assert.deepEqual((await request('GET', '/logs?action=excluir', admin.token)).data.entries.map(e => e.action), ['excluir']);
  assert.equal((await request('GET', `/logs?vm=${vm.uuid}`, admin.token)).data.entries.length >= 1, true);
  assert.equal((await request('GET', '/logs?outcome=falha', admin.token)).data.entries.length, 0);
  const page1 = (await request('GET', '/logs?limit=2', admin.token)).data;
  const page2 = (await request('GET', `/logs?limit=2&before=${encodeURIComponent(page1.nextBefore)}`, admin.token)).data;
  assert.equal(page1.entries.length, 2);
  assert.ok(page2.entries.length >= 1);
  assert.ok(page2.entries.every(entry => entry.id < page1.entries[1].id), 'ordem consistente, sem sobreposição');
  assert.equal((await request('GET', '/logs?before=../../etc/passwd', admin.token)).statusCode, 400);
  assert.equal((await request('GET', '/logs?vm=..%5C..%5Cagent.env', admin.token)).statusCode, 400);
  assert.equal((await request('GET', '/logs?limit=1000', admin.token)).statusCode, 400);

  // Proprietário: Ana vê as próprias; Bruno não vê nada da Ana e é recusado ao filtrar por ela; leitor e anônimo recusados.
  assert.equal((await request('GET', '/logs', ana.token)).data.entries.length, all.entries.length);
  assert.deepEqual((await request('GET', '/logs', bruno.token)).data.entries, []);
  assert.equal((await request('GET', `/logs?vm=${vm.name}`, bruno.token)).statusCode, 403);
  assert.equal((await request('GET', `/logs?operationId=${provision.operation_id}`, bruno.token)).statusCode, 403);
  assert.equal((await request('GET', '/logs', leitor.token)).statusCode, 403);
  assert.equal((await request('GET', '/logs')).statusCode, 401);

  // Agente: rota protegida por token; a recusa entra no log; o cliente não escolhe arquivo.
  const raw = async (pathname, headers = {}) => {
    const response = await fetch(`${origin}${pathname}`, { headers });
    return { status: response.status, body: await response.json() };
  };
  assert.equal((await raw('/api/agent/logs')).status, 401);
  assert.equal((await raw('/api/agent/logs?vm=../x', { Authorization: `Bearer ${token}` })).status, 400);
  const refused = (await raw('/api/agent/logs?action=requisi%C3%A7%C3%A3o%20recusada', { Authorization: `Bearer ${token}` })).body.entries;
  assert.ok(refused.some(entry => entry.status === 401 && entry.route === 'GET /api/agent/logs'));

  // Nenhum segredo nos arquivos: token do agente, credencial do desktop, cabeçalhos.
  const files = fs.readdirSync(dir);
  assert.ok(files.length >= 1 && files.every(name => /^operacoes-\d{8}(-\d+)?\.jsonl$/.test(name)));
  const text = files.map(name => fs.readFileSync(path.join(dir, name), 'utf8')).join('');
  for (const secret of [token, password, 'Bearer', 'authorization', '/Lab/Password']) assert.ok(!text.includes(secret), `sem ${secret}`);
  service.stop();
});

test('rotação diária e por tamanho com retenção limitada; mensagens saneadas', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cn2-oplog-rot-'));
  try {
    let now = Date.parse('2026-12-10T10:00:00Z');
    const log = createOpLog({ dir, retentionFiles: 3, maxBytes: 600, clock: { now: () => now } });
    for (let day = 0; day < 5; day += 1) {
      for (let i = 0; i < 4; i += 1) log.record({ action: 'iniciar', vm: 'LAB-TESTE-01', outcome: 'sucesso', message: 'x'.repeat(100) });
      now += 24 * 3600 * 1000;
    }
    const names = log.files();
    assert.equal(names.length, 3, 'retenção: só os 3 arquivos mais recentes');
    assert.ok(names.every(name => name.startsWith('operacoes-20261214')), 'último dia, dividido por tamanho');
    assert.ok(names.some(name => /-\d+\.jsonl$/.test(name)), 'troca por tamanho no mesmo dia');
    const entry = log.record({ action: 'configurar', outcome: 'falha',
      message: 'falhou password=Segredo123 Bearer abc.def LINHA\nNOVA senha: xyz' }, ['TOKENXYZ']);
    assert.equal(entry.message, 'falhou password=[removido] Bearer [removido] LINHA NOVA senha=[removido]');
    assert.equal(log.query({ limit: 1 }).entries[0].id, entry.id);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
