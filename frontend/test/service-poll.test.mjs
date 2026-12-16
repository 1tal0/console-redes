import test from 'node:test';
import assert from 'node:assert/strict';
import { startPolling } from '../src/services/polling.js';

test('mantém a última coleta e sinaliza três ciclos sem resposta', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  let calls = 0;
  let last;
  let stale;
  let signal;
  const headers = [];
  const stop = startPolling(async (current, sent) => {
    signal = current;
    headers.push(sent);
    calls++;
    if (calls > 1 && calls < 5) throw new Error('Sem resposta');
    return calls;
  }, result => { last = result; }, () => {}, value => { stale = value; });
  const flush = () => new Promise(resolve => setImmediate(resolve));
  async function tick() {
    t.mock.timers.tick(5000);
    await flush();
  }
  await flush();
  await tick();
  await tick();
  assert.equal(stale, false);
  await tick();
  assert.equal(stale, true);
  assert.equal(last, 1);
  await tick();
  assert.equal(stale, false);
  assert.equal(last, 5);
  stop();
  await tick();
  assert.equal(calls, 5);
  assert.equal(signal.aborted, true);
  // Primeira carga sem marcação (consulta do usuário); repetições marcadas como automáticas.
  assert.deepEqual(headers[0], {});
  assert.ok(headers.slice(1).every(sent => sent['X-Console-Polling'] === '1'));
});

test('recusa 403 encerra o ciclo sem repetir a consulta nem marcar dados desatualizados', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  let calls = 0;
  const errors = [];
  let stale = false;
  const stop = startPolling(async () => {
    calls++;
    throw Object.assign(new Error('Permissão insuficiente'), { response: { status: 403 } });
  }, () => {}, err => errors.push(err.response.status), value => { stale = value; });
  const flush = () => new Promise(resolve => setImmediate(resolve));
  await flush();
  for (let i = 0; i < 5; i++) {
    t.mock.timers.tick(5000);
    await flush();
  }
  assert.equal(calls, 1);
  assert.deepEqual(errors, [403]);
  assert.equal(stale, false);
  stop();
});

test('outras falhas continuam sendo repetidas a cada ciclo', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  let calls = 0;
  const stop = startPolling(async () => {
    calls++;
    throw Object.assign(new Error('Erro interno'), { response: { status: 500 } });
  }, () => {}, () => {}, () => {});
  const flush = () => new Promise(resolve => setImmediate(resolve));
  await flush();
  for (let i = 0; i < 3; i++) {
    t.mock.timers.tick(5000);
    await flush();
  }
  assert.equal(calls, 4);
  stop();
});
