const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');

// A coleta automática da tela NTP só entra na trilha quando é recusada ou falha; ações e consultas
// manuais continuam sempre registradas.
test('coleta de telemetria NTP bem-sucedida não polui a auditoria; recusas, falhas e ações são registradas', t => {
  Object.assign(process.env, {
    JWT_SECRET: require('node:crypto').randomBytes(32).toString('hex'),
    FTP_USER: 'test', FTP_PASS: require('node:crypto').randomUUID()
  });
  const sqlite = require('sqlite3');
  const memory = new sqlite.Database(':memory:');
  t.mock.method(sqlite, 'Database', function () { return memory; });
  const auditService = require('../src/services/auditService');
  const recorded = [];
  t.mock.method(auditService, 'recordAuditEvent', event => { recorded.push(event); });
  const { auditRequest } = require('../src/middleware/auditMiddleware');

  function run(method, path, status, automatic = false) {
    const req = { method, path, ip: '192.168.100.20', user: { id: 1, username: 'admin', role: 'admin' },
      headers: automatic ? { 'x-console-polling': '1' } : {} };
    const res = Object.assign(new EventEmitter(), { locals: {}, statusCode: status, writableFinished: true, headersSent: true });
    auditRequest(req, res, () => {});
    res.emit('finish');
  }

  run('GET', '/ntp/telemetry', 200);
  run('GET', '/ntp/telemetry', 304);
  assert.equal(recorded.length, 0, 'leituras automáticas bem-sucedidas não são gravadas');

  run('GET', '/ntp/telemetry', 403);
  run('GET', '/ntp/telemetry', 502);
  assert.deepEqual(recorded.map(e => [e.action, e.outcome, e.httpStatus]),
    [['Coletar telemetria', 'negado', 403], ['Coletar telemetria', 'falha', 502]]);
  assert.ok(recorded.every(e => !('onlyUnsuccessful' in e) && e.resource === 'chrony.service'));

  recorded.length = 0;
  run('GET', '/ntp', 200);
  run('POST', '/ntp/clients', 201);
  run('DELETE', '/ntp/clients', 201);
  run('POST', '/ntp/action', 200);
  assert.deepEqual(recorded.map(e => [e.action, e.outcome]), [
    ['Consultar estado do Chrony', 'sucesso'],
    ['Adicionar regra de cliente', 'sucesso'],
    ['Remover regra de cliente', 'sucesso'],
    ['Executar ação operacional', 'sucesso']
  ]);

  // Leituras repetidas das telas: a primeira carga (sem cabeçalho) é consulta do usuário e é auditada; a repetição
  // automática bem-sucedida não; recusas e falhas automáticas continuam registradas.
  const polled = ['/auth/me', '/metrics', '/servers', '/operations', '/services', '/services/vsftpd', '/lab/overview', '/lab/metrics',
    '/lab/history', '/dhcp', '/dhcp/leases', '/dns'];
  for (const path of polled) {
    recorded.length = 0;
    run('GET', path, 200);
    run('GET', path, 200, true);
    run('GET', path, 403, true);
    run('GET', path, 500, true);
    assert.deepEqual(recorded.map(e => [e.outcome, e.httpStatus]), [['sucesso', 200], ['negado', 403], ['falha', 500]], path);
    assert.ok(recorded.every(e => !('quietWhenPolling' in e)), path);
  }

  // O cabeçalho não esconde nada fora da lista: alterações, exportações, auditoria, logs e credenciais de VM.
  recorded.length = 0;
  for (const [method, path] of [['POST', '/dns'], ['PUT', '/dhcp/reservations'], ['POST', '/services/vsftpd/restart'],
    ['POST', '/ntp/export'], ['GET', '/audit'], ['GET', '/logs'], ['GET', '/lab/instances/abc/connection'],
    ['GET', '/operations/42'], ['GET', '/users']]) run(method, path, 200, true);
  assert.equal(recorded.length, 9);
});
