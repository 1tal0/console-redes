// PEND-008 (contrato de operações), PEND-010 (estados) e PEND-013 (logs) — execFile simulado.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const util = require('node:util');
const childProcess = require('node:child_process');
const sqlite = require('sqlite3');

Object.assign(process.env, { JWT_SECRET: crypto.randomBytes(32).toString('hex'), FTP_USER: 't', FTP_PASS: crypto.randomUUID() });
const database = new sqlite.Database(':memory:');
sqlite.Database = function () { return database; };

// execFile simulado: registra argumentos e responde conforme o cenário do teste.
const calls = [];
let responder = () => ({ stdout: '' });
function fakeExecFile(file, args, options, callback) {
  if (typeof options === 'function') { callback = options; options = {}; }
  calls.push({ file, args, options });
  Promise.resolve().then(() => responder(file, args, options)).then(
    ({ stdout = '', stderr = '', error = null } = {}) => callback(error, stdout, stderr),
    error => callback(error, '', ''));
  return { stdin: { on() {}, end() {} } };
}
fakeExecFile[util.promisify.custom] = (file, args, options) => new Promise((resolve, reject) =>
  fakeExecFile(file, args, options, (error, stdout, stderr) => error ? reject(Object.assign(error, { stdout, stderr })) : resolve({ stdout, stderr })));
childProcess.execFile = fakeExecFile;

const operations = require('../src/services/operationService');
const { mapState, controlService } = require('../src/services/serviceControlService');
const { parseQuery, getLogs } = require('../src/controllers/logController');

test('PEND-010: ativo, inativo, falha e desconhecido são distintos', () => {
  assert.equal(mapState('active'), 'ativo');
  assert.equal(mapState('inactive'), 'inativo');
  assert.equal(mapState('failed'), 'falha');
  assert.equal(mapState('activating'), 'em transição');
  assert.equal(mapState(undefined), 'desconhecido');
  assert.equal(mapState('qualquer'), 'desconhecido');
});

test('PEND-008: idempotência, bloqueio por recurso e resultado desconhecido reconciliado', async () => {
  const actor = { id: 1, username: 'admin' };
  const first = await operations.begin({ actor, resourceType: 'service', resourceId: 'vsftpd', action: 'restart', idempotencyKey: 'chave-0001' });
  assert.equal(first.replay, false);
  const replay = await operations.begin({ actor, resourceType: 'service', resourceId: 'vsftpd', action: 'restart', idempotencyKey: 'chave-0001' });
  assert.equal(replay.replay, true);
  assert.equal(replay.operation.id, first.operation.id);
  await assert.rejects(operations.begin({ actor, resourceType: 'service', resourceId: 'vsftpd', action: 'stop' }), { status: 409 });
  await operations.finish(first.operation.id, 'unknown', { error: 'timeout' });
  await assert.rejects(operations.begin({ actor, resourceType: 'service', resourceId: 'vsftpd', action: 'stop' }),
    error => error.status === 409 && /desconhecido/.test(error.message));
  const reconciled = await operations.reconcile(first.operation.id, async () => ({ state: 'succeeded', result: { activeState: 'active' } }));
  assert.equal(reconciled.state, 'succeeded');
  const next = await operations.begin({ actor, resourceType: 'service', resourceId: 'vsftpd', action: 'stop' });
  await operations.finish(next.operation.id, 'succeeded');
  await assert.rejects(operations.begin({ actor, resourceType: 'service', resourceId: 'vsftpd', action: 'stop', idempotencyKey: 'chave-0001' }),
    { status: 422 });
});

test('PEND-008/010: controle de serviço usa argumentos separados, verifica o estado e trata timeout', async () => {
  let state = 'inactive';
  responder = (file, args) => {
    if (file === '/usr/bin/sudo') {
      if (args.includes('dovecot')) return { error: Object.assign(new Error('killed'), { killed: true }) };
      state = args[2] === 'stop' ? 'inactive' : 'active';
      return {};
    }
    return { stdout: `Id=${args[1]}.service\nActiveState=${state}\nSubState=${state === 'active' ? 'running' : 'dead'}\nMainPID=10\nActiveEnterTimestamp=x\n` };
  };
  const actor = { id: 2, username: 'operador' };
  const done = await controlService('vsftpd', 'start', { actor });
  assert.equal(done.operation.state, 'succeeded');
  assert.equal(done.result.state, 'ativo');
  const sudoCall = calls.find(call => call.file === '/usr/bin/sudo');
  assert.deepEqual(sudoCall.args, ['-n', '/bin/systemctl', 'start', 'vsftpd']);

  await assert.rejects(controlService('dovecot', 'restart', { actor }), error => error.status === 504 && error.operation.state === 'unknown');
  await assert.rejects(controlService('dovecot', 'restart', { actor }), { status: 409 });

  // Estado real contradiz a ação: falha confirmada (não "desconhecido").
  responder = (file, args) => file === '/usr/bin/sudo' ? {} : { stdout: `Id=${args[1]}.service\nActiveState=failed\nSubState=failed\n` };
  await assert.rejects(controlService('postfix', 'start', { actor }), error => error.operation.state === 'failed');
  await assert.rejects(controlService('nginx', 'start', { actor }), { status: 400 });
  await assert.rejects(controlService('postfix', 'rm -rf', { actor }), { status: 400 });
});

function fakeRes() {
  return { locals: {}, statusCode: 200, set() { return this; }, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
}

test('PEND-013/NV-01: logs validam filtros, paginam por cursor e não usam shell nem sudo', async () => {
  assert.throws(() => parseQuery({ type: 'system; rm -rf /' }), { status: 400 });
  assert.throws(() => parseQuery({ type: 'system', limit: '5000' }), { status: 400 });
  assert.throws(() => parseQuery({ type: 'system', priority: '9' }), { status: 400 });
  assert.throws(() => parseQuery({ type: 'system', since: 'ontem' }), { status: 400 });
  assert.throws(() => parseQuery({ type: 'system', cursor: "s=1'; --" }), { status: 400 });

  calls.length = 0;
  const line = cursor => JSON.stringify({ __CURSOR: cursor, __REALTIME_TIMESTAMP: '1797160000000000', PRIORITY: '6', _SYSTEMD_UNIT: 'vsftpd.service', MESSAGE: 'OK LOGIN: Client "192.168.100.20"' });
  responder = () => ({ stdout: [line('s=a;i=2'), line('s=a;i=1')].join('\n') });
  const res = fakeRes();
  await getLogs({ user: { role: 'leitor' }, query: { type: 'ftp', limit: '2', q: 'login (x)', since: '2026-12-13T00:00:00Z', priority: '6' }, correlationId: 'c' }, res);
  assert.equal(res.statusCode, 200, 'leitor consulta FTP (regressão do 500 da NV-01)');
  assert.equal(res.body.entries.length, 2);
  assert.equal(res.body.nextCursor, 's=a;i=1');
  const call = calls.at(-1);
  assert.equal(call.file, '/usr/bin/journalctl');
  assert.ok(call.args.includes('--grep=login \\(x\\)'), 'texto de busca escapado como literal');
  assert.ok(call.args.includes('-u') && call.args.includes('vsftpd.service'));
  assert.ok(call.args.includes('-p') && call.args.includes('6'));
  assert.ok(call.args.some(arg => arg.startsWith('--since=@')));

  const page2 = fakeRes();
  await getLogs({ user: { role: 'admin' }, query: { type: 'ftp', cursor: 's=a;i=1' } }, page2);
  assert.ok(calls.at(-1).args.includes('--after-cursor=s=a;i=1'));

  const denied = fakeRes();
  await getLogs({ user: { role: 'leitor' }, query: { type: 'auth' } }, denied);
  assert.equal(denied.statusCode, 403);

  responder = () => ({ stderr: 'Hint: You are currently not seeing messages from other users and the system.' });
  const noAccess = fakeRes();
  await getLogs({ user: { role: 'admin' }, query: { type: 'system' }, correlationId: 'c' }, noAccess);
  assert.equal(noAccess.statusCode, 503);

  responder = () => ({ error: Object.assign(new Error('falha interna /var/x'), { code: 2 }), stderr: 'segredo interno' });
  const failure = fakeRes();
  await getLogs({ user: { role: 'admin' }, query: { type: 'system' }, correlationId: 'c' }, failure);
  assert.equal(failure.statusCode, 502);
  assert.equal(failure.body.details, undefined, 'sem detalhes internos na resposta');

  // Busca textual que estoura o tempo: 504 orientando a restringir o período; sem "since" usa as últimas 24 h.
  responder = () => ({ error: Object.assign(new Error('killed'), { killed: true, code: null }) });
  const slow = fakeRes();
  await getLogs({ user: { role: 'admin' }, query: { type: 'system', q: '$(id)' }, correlationId: 'c' }, slow);
  assert.equal(slow.statusCode, 504);
  assert.ok(calls.at(-1).args.some(arg => arg.startsWith('--since=@')), 'busca sem período limitada às últimas 24 h');
  assert.ok(!JSON.stringify(failure.body).includes('segredo'));
});
