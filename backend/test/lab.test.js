const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter, once } = require('node:events');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const sqlite = require('sqlite3');

test('Laboratório protege as rotas e conserva a fila durante a exclusão de uma VM', async t => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'console-lab-'));
  process.env.VDI_STATE_PATH = path.join(directory, 'state.json');
  process.env.AUDIT_LOG_PATH = path.join(directory, 'audit.log');
  process.env.VDI_MAX_ACTIVE_VMS = '1';

  let releaseDelete;
  const pendingDelete = new Promise(resolve => { releaseDelete = resolve; });
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (options.method === 'DELETE') await pendingDelete;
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
  const query = (sql, args = []) => new Promise((resolve, reject) =>
    database.all(sql, args, (err, rows) => err ? reject(err) : resolve(rows)));
  const { jwtSecret } = require('../src/config/env');
  const jwt = require('jsonwebtoken');

  async function token(role) {
    const username = `lab-test-${role}`;
    await query('INSERT INTO users(name,username,password,role) VALUES(?,?,?,?)', ['Test', username, 'unused', role]);
    const [row] = await query('SELECT id FROM users WHERE username=?', [username]);
    return jwt.sign(row, jwtSecret);
  }

  async function request(method, url, bearer, body) {
    const headers = bearer ? { authorization: `Bearer ${bearer}` } : {};
    const req = { method, url, headers, body };
    const res = Object.assign(new EventEmitter(), {
      locals: {},
      statusCode: 200,
      status(value) { this.statusCode = value; return this; },
      json(value) { this.data = value; this.emit('finish'); },
    });
    const finished = once(res, 'finish');
    router.handle(req, res, assert.ifError);
    await finished;
    return res;
  }

  const reader = await token('leitor');
  const admin = await token('admin');
  assert.equal((await request('GET', '/overview')).statusCode, 401);
  assert.equal((await request('POST', '/provision', reader)).statusCode, 403);
  assert.equal((await request('GET', '/overview', admin)).statusCode, 200);
  assert.equal((await request('POST', '/provision', admin, { profileId: 'constructor' })).statusCode, 400);
  assert.equal((await request('POST', '/provision', admin, { ttlMinutes: 241 })).statusCode, 400);

  const first = await request('POST', '/provision', admin, { ownerUsername: 'aluno' });
  assert.equal(first.statusCode, 202);
  assert.equal(first.data.requestedBy, 'lab-test-admin');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal((await service.getOverview()).instances[0].state, 'RUNNING');

  const deletion = request('DELETE', `/vms/${first.data.instanceName}`, admin);
  const second = await request('POST', '/provision', admin);
  assert.equal(second.statusCode, 202);
  assert.deepEqual((await service.getOverview()).queue.map(job => job.id), [second.data.id]);
  releaseDelete();
  assert.equal((await deletion).statusCode, 200);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual((await service.getOverview()).instances.map(vm => [vm.id, vm.state]), [[second.data.id, 'RUNNING']]);
});
