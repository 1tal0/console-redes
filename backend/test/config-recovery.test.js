const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter, once } = require('node:events');
const { Writable } = require('node:stream');
const sqlite = require('sqlite3');
const childProcess = require('node:child_process');

test('recupera respostas perdidas sem repetir a alteração e audita a exportação', async t => {
  Object.assign(process.env, {
    JWT_SECRET: require('node:crypto').randomBytes(32).toString('hex'),
    FTP_USER: 'test', FTP_PASS: require('node:crypto').randomUUID()
  });
  const memory = new sqlite.Database(':memory:');
  t.mock.method(sqlite, 'Database', function () { return memory; });
  const snapshots = { 'empresa.test': { serial: 11 }, '100.168.192.in-addr.arpa': { serial: 12 } };
  let writes = 0;
  let state = 'unknown';
  t.mock.method(childProcess, 'execFile', (binary, args, options, callback) => {
    assert.equal(binary, '/usr/bin/sudo');
    return { stdin: new Writable({ write(chunk, encoding, done) {
      const request = JSON.parse(chunk);
      if (request.operation === 'protocol') callback(null, '{"version":1}');
      else if (request.operation === 'reconcile') {
        callback(null, JSON.stringify({ state, result: { backup: 'original', difference: null,
          before: snapshots, after: snapshots, sources: [] } }));
      } else {
        writes++;
        callback(new Error('Resposta perdida após aplicação'));
      }
      done();
    } }) };
  });
  require('../src/database/init');
  const query = (sql, args = []) => new Promise((resolve, reject) =>
    memory.serialize(() => memory.all(sql, args, (err, rows) => err ? reject(err) : resolve(rows))));
  const key = 'a'.repeat(32);
  const { changeDns } = require('../src/services/dnsService');
  const { changeNtp } = require('../src/services/ntpService');
  for (const [table, change] of [
    ['dns_operations', () => changeDns('create', { record: { name: 'teste' } }, 'tester', key)],
    ['ntp_operations', () => changeNtp('create', { source: { kind: 'server', host: 'teste.local' } }, null, 'tester', key)]
  ]) {
    state = 'unknown';
    writes = 0;
    await assert.rejects(change(), { status: 503 });
    assert.equal((await query(`SELECT status FROM ${table}`))[0].status, 'unknown');
    await assert.rejects(change(), { status: 409 });
    state = 'applied';
    const result = await change();
    assert.deepEqual(await change(), result);
    assert.equal(writes, 1);
    assert.deepEqual(await query(`SELECT status, backup FROM ${table} WHERE id=?`, [result.id]),
      [{ status: 'applied', backup: 'original' }]);
  }

  const { auditRequest } = require('../src/middleware/auditMiddleware');
  const router = require('../src/routes/ntpRoutes');
  await query("INSERT INTO users(name,username,password,role) VALUES('Test','csv-test','unused','leitor')");
  const [user] = await query("SELECT * FROM users WHERE username='csv-test'");
  const token = await require('../src/services/sessionService').issueSession(user, 'test');
  const sample = [[new Date().toISOString(), 1, 'baseline', 0.43, 3, true]];
  for (const [authorized, rows, status] of [[true, sample, 200], [true, [], 400], [false, sample, 401]]) {
    const req = { method: 'POST', path: '/ntp/export', headers: authorized ? { authorization: 'Bearer ' + token } : {}, body: { rows } };
    const res = Object.assign(new EventEmitter(), {
      locals: {}, statusCode: 200, set() { return this; }, attachment() { return this; }, type() { return this; },
      status(value) { this.statusCode = value; return this; },
      send(value) { this.data = value; this.emit('finish'); }, json(value) { this.send(value); }
    });
    const finished = once(res, 'finish');
    auditRequest(req, res, () => router.handle(Object.assign(req, { url: '/export' }), res, assert.ifError));
    await finished;
    assert.equal(res.statusCode, status);
    if (status === 200) assert.match(res.data, /0.43,3,sim/);
  }
  const events = await query("SELECT outcome FROM audit_events WHERE action='Exportar amostras CSV' ORDER BY id");
  assert.deepEqual(events.map(row => row.outcome), ['sucesso', 'falha', 'negado']);
});
