const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter, once } = require('node:events');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const sqlite = require('sqlite3');

test('Laboratório protege as rotas preserva a fila e registra o histórico e a auditoria de VMs', async t => {
  Object.assign(process.env, {
    JWT_SECRET: require('node:crypto').randomBytes(32).toString('hex'),
    FTP_USER: 'test', FTP_PASS: require('node:crypto').randomUUID()
  });
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'console-lab-'));
  process.env.VDI_STATE_PATH = path.join(directory, 'state.json');
  process.env.AUDIT_LOG_PATH = path.join(directory, 'audit.log');
  process.env.VDI_MAX_ACTIVE_VMS = '1';

  let reconcile;
  const setTimeout = globalThis.setTimeout;
  t.mock.method(globalThis, 'setTimeout', (callback, delay, ...args) => {
    if (delay !== 10000) return setTimeout(callback, delay, ...args);
    reconcile = callback;
    return { unref() {} };
  });

  let failDeletion = false;
  let failProvision = false;
  let releaseDelete;
  const pendingDelete = new Promise(resolve => { releaseDelete = resolve; });
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (options.method === 'DELETE') {
      await pendingDelete;
      if (failDeletion) return { ok: false, status: 503, json: async () => ({}) };
    }
    if (failProvision && url.endsWith('/provision')) {
      return { ok: false, status: 503, json: async () => ({}) };
    }
    return { ok: true, json: async () => ({ uuid: 'vm-test' }) };
  });

  const database = new sqlite.Database(':memory:');
  t.mock.method(sqlite, 'Database', function () { return database; });
  t.after(async () => {
    releaseDelete();
    await new Promise((resolve, reject) => database.close(err => err ? reject(err) : resolve()));
    for (const name of await fs.readdir(directory)) await fs.unlink(path.join(directory, name));
    await fs.rmdir(directory);
  });
  const router = require('../src/routes/labRoutes');
  const service = require('../src/services/labService');
  const { auditRequest } = require('../src/middleware/auditMiddleware');
  const query = (sql, args = []) => new Promise((resolve, reject) =>
    database.all(sql, args, (err, rows) => err ? reject(err) : resolve(rows)));
  const { issueSession } = require('../src/services/sessionService');

  async function token(role) {
    const username = `lab-test-${role}`;
    await query('INSERT INTO users(name,username,password,role) VALUES(?,?,?,?)', ['Test', username, 'unused', role]);
    const [row] = await query('SELECT * FROM users WHERE username=?', [username]);
    return issueSession(row, 'test');
  }

  async function request(method, url, bearer, body) {
    const headers = bearer ? { authorization: `Bearer ${bearer}` } : {};
    const req = { method, url, path: `/lab${url}`, headers, body };
    const res = Object.assign(new EventEmitter(), {
      locals: {},
      statusCode: 200,
      status(value) { this.statusCode = value; return this; },
      json(value) { this.data = value; this.emit('finish'); },
    });
    const finished = once(res, 'finish');
    auditRequest(req, res, () => router.handle(req, res, assert.ifError));
    await finished;
    return res;
  }

  const reader = await token('leitor');
  const admin = await token('admin');
  assert.equal((await request('GET', '/overview')).statusCode, 401);
  assert.equal((await request('GET', '/history')).statusCode, 401);
  assert.equal((await request('GET', '/history', reader)).statusCode, 403);
  assert.equal((await request('POST', '/provision', reader)).statusCode, 403);
  assert.equal((await request('GET', '/overview', admin)).statusCode, 200);
  assert.equal((await request('POST', '/provision', admin, { profileId: 'constructor' })).statusCode, 400);
  assert.equal((await request('POST', '/provision', admin, { ttlMinutes: 241 })).statusCode, 400);

  const first = await request('POST', '/provision', admin, { ownerUsername: 'aluno' });
  assert.equal(first.statusCode, 202);
  assert.equal(first.data.requestedBy, 'lab-test-admin');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal((await service.getOverview()).instances[0].state, 'RUNNING');

  const power = await request('POST', `/vms/${first.data.instanceName}/power`, admin, { action: 'acpipowerbutton' });
  assert.equal(power.statusCode, 200);

  const deletion = request('DELETE', `/vms/${first.data.instanceName}`, admin);
  const second = await request('POST', '/provision', admin);
  assert.equal(second.statusCode, 202);
  assert.deepEqual((await service.getOverview()).queue.map(job => job.id), [second.data.id]);
  releaseDelete();
  assert.equal((await deletion).statusCode, 200);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual((await service.getOverview()).instances.map(vm => [vm.id, vm.state]), [[second.data.id, 'RUNNING']]);

  let history = (await request('GET', '/history', admin)).data.instances;
  const manual = history.find(vm => vm.id === first.data.id);
  assert.equal(manual.closureType, 'MANUAL');
  assert.equal(manual.closedBy, 'lab-test-admin');
  assert.ok(Date.parse(manual.closedAt) >= Date.parse(manual.provisionedAt));
  assert.equal(manual.ownerUsername, 'aluno');
  assert.equal(manual.profileId, 'micro');

  const state = JSON.parse(await fs.readFile(process.env.VDI_STATE_PATH, 'utf8'));
  state.instances.find(vm => vm.id === second.data.id).expiresAt = new Date(0).toISOString();
  state.instances.push({ id: 'legacy', instanceName: 'LAB-LEGACY', state: 'DELETED', updatedAt: '2025-01-01T00:00:00.000Z' });
  await fs.writeFile(process.env.VDI_STATE_PATH, JSON.stringify(state));
  failDeletion = true;
  await reconcile();
  await reconcile();
  assert.equal((await service.getOverview()).quotas.activeCount, 1);

  failDeletion = false;
  await reconcile();
  assert.deepEqual((await service.getOverview()).instances, []);
  history = (await request('GET', '/history', admin)).data.instances;
  const expired = history.find(vm => vm.id === second.data.id);
  assert.equal(expired.closureType, 'TTL');
  assert.equal(expired.closedBy, 'SYSTEM');
  assert.ok(expired.closedAt);
  assert.equal(history.find(vm => vm.id === 'legacy').closureType, 'UNKNOWN');

  failProvision = true;
  const failed = await request('POST', '/provision', admin);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(service.getHistory().find(vm => vm.id === failed.data.id).state, 'FAILED');

  const log = (await fs.readFile(process.env.AUDIT_LOG_PATH, 'utf8')).trim().split('\n').map(line => JSON.parse(line));
  const firstEvents = log.filter(entry => entry.instanceName === first.data.instanceName);
  assert.deepEqual(firstEvents.map(entry => entry.action), [
    'PROVISION_REQUESTED', 'PROVISION_SUCCESS', 'POWER_ACPIPOWERBUTTON', 'INSTANCE_DESTROYED',
  ]);
  assert.ok(firstEvents.every(entry => entry.actor === 'lab-test-admin' && entry.ownerUsername === 'aluno'
    && entry.profileId === 'micro' && entry.cpus === 1 && entry.memoryMb === 1024));
  assert.ok(log.some(entry => entry.action === 'PROVISION_FAILED' && entry.instanceName === failed.data.instanceName && entry.error));
  const ttlEvents = log.filter(entry => entry.action === 'TTL_EXPIRED_CLEANUP');
  assert.equal(ttlEvents.length, 2);
  assert.ok(ttlEvents.every(entry => entry.instanceName === expired.instanceName && entry.actor === 'SYSTEM' && entry.reason));
  assert.ok(ttlEvents[0].error);
  assert.equal(ttlEvents[1].error, undefined);

  const events = await query("SELECT action, resource, outcome, actor_username FROM audit_events WHERE module = 'Laboratório'");
  assert.ok(events.some(event => event.action === 'Excluir VM manualmente' && event.resource === manual.instanceName
    && event.outcome === 'sucesso' && event.actor_username === 'lab-test-admin'));
  assert.ok(events.some(event => event.action === 'Controlar energia da VM' && event.resource === manual.instanceName));
  assert.ok(events.some(event => event.action === 'Excluir VM por expiração do TTL' && event.resource === expired.instanceName
    && event.outcome === 'sucesso' && event.actor_username === 'SYSTEM'));
});
