// Página Servidores (A15-PEND-003; seção 4, item 2, p.2): endpoint só de leitura, para os três perfis, com o
// Debian selecionado e o host do laboratório não selecionável; sem expor erro interno, inventário ou segredos.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const path = require('node:path');
const sqlite = require('sqlite3');

Object.assign(process.env, {
  JWT_SECRET: crypto.randomBytes(32).toString('hex'),
  FTP_USER: 'test', FTP_PASS: crypto.randomUUID(),
  LAB_CREDENTIAL_KEY: crypto.randomBytes(32).toString('hex'),
  VDI_AGENT_URL: 'https://192.168.56.1:4443',
  VDI_AGENT_TOKEN: 'token-que-nao-pode-aparecer',
  VDI_STATE_PATH: path.join(require('node:os').tmpdir(), `inexistente-${crypto.randomUUID()}.json`)
});
const database = new sqlite.Database(':memory:');
sqlite.Database = function () { return database; };

const { createLabService, setLabService } = require('../src/services/labService');
const { getServers } = require('../src/controllers/serverController');
const router = require('../src/routes/serverRoutes');
const { verifyToken } = require('../src/middleware/authMiddleware');
const catalog = require('../../infra/base-image/catalogo.json');

function call() {
  let body;
  const res = { headers: {}, set(k, v) { this.headers[k] = v; return this; }, json(b) { body = b; return this; } };
  getServers({}, res);
  return { body, res };
}

test('GET /api/servers: autenticação obrigatória e somente leitura', () => {
  const layers = router.stack.filter(layer => layer.route);
  assert.equal(layers.length, 1);
  assert.equal(layers[0].route.path, '/');
  assert.deepEqual(Object.keys(layers[0].route.methods), ['get']);
  assert.equal(layers[0].route.stack[0].handle, verifyToken, 'verifyToken antes do controlador (qualquer perfil autenticado)');
});

test('Debian selecionado, host do laboratório não selecionável, estado real do agente sem detalhes internos', async () => {
  let fail = false;
  const callAgent = async route => {
    if (fail) throw new Error('vdi-agent inacessível: C:\\Users\\segredo\\agent.env token-que-nao-pode-aparecer');
    assert.equal(route, '/api/agent/inventory');
    return { host: { hostname: 'HOST-LAB', platform: 'win32', vboxVersion: '7.2.16r174877', agentVersion: '2.0.0' },
      images: [], managedVms: [{ name: 'LAB-X', password: 'nao' }], unmanagedLabVms: [], unreadableLabVms: [] };
  };
  const service = createLabService({ catalog, callAgent, manual: true, listLeases: async () => [],
    probeRdp: async () => false });
  setLabService(service);

  let { body, res } = call();
  assert.equal(res.headers['Cache-Control'], 'no-store');
  assert.equal(body.managed.selected, true);
  assert.equal(body.managed.address, process.env.CONSOLE_BIND_HOST || '192.168.100.10');
  assert.equal(body.labHost.selectable, false);
  assert.equal(body.labHost.agentEndpoint, '192.168.56.1:4443');
  assert.equal(body.labHost.agent.online, null, 'antes da primeira verificação: ainda não verificado');

  await service.tick();
  ({ body } = call());
  assert.equal(body.labHost.agent.online, true);
  assert.equal(body.labHost.agent.hostname, 'HOST-LAB');
  const okAt = body.labHost.agent.lastOkAt;
  assert.ok(okAt);

  fail = true;
  await service.tick();
  ({ body } = call());
  assert.equal(body.labHost.agent.online, false);
  assert.equal(body.labHost.agent.lastOkAt, okAt, 'última coleta válida preservada durante a indisponibilidade');
  assert.ok(body.labHost.agent.since);
  const text = JSON.stringify(body);
  for (const forbidden of ['token-que-nao-pode-aparecer', 'segredo', 'agent.env', 'managedVms', 'LAB-X', 'password', '"error"']) {
    assert.ok(!text.includes(forbidden), `não expõe ${forbidden}`);
  }
  service.stop();
});
