import test from 'node:test';
import assert from 'node:assert/strict';
import { startPolling } from '../src/services/polling.js';

test('mantém a última coleta e sinaliza três ciclos sem resposta', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  let calls = 0;
  let last;
  let stale;
  let signal;
  const stop = startPolling(async current => {
    signal = current;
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
});
