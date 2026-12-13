const { configOperations } = require('./configOperation');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const db = require('../database/init');

const execute = promisify(execFile);
const CHRONYC = '/usr/bin/chronyc';
const SUDO = '/usr/bin/sudo';
const OPTIONS = { timeout: 8000, maxBuffer: 256 * 1024, env: { ...process.env, LC_ALL: 'C' } };
const ACTIONS = new Map([
  ['makestep', ['makestep']],
  ['burst', ['burst', '4/4']],
  ['simulate_offline', ['offline']],
  ['recover_online', ['online']]
]);
let changing = false;

function error(status, message) {
  return Object.assign(new Error(message), { status });
}

function numeric(value) {
  const match = value?.match(/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?(?=\s|$)/i);
  return match && Number.isFinite(Number(match[0])) ? Number(match[0]) : null;
}

function parseTracking(output) {
  const fields = Object.fromEntries(output.split(/\r?\n/).flatMap(line => {
    const separator = line.indexOf(':');
    return separator < 0 ? [] : [[line.slice(0, separator).trim(), line.slice(separator + 1).trim()]];
  }));
  if (!fields['Leap status'] || numeric(fields.Stratum) === null) throw error(502, 'Resposta de tracking inválida.');
  const system = numeric(fields['System time']);
  return {
    referenceId: fields['Reference ID'],
    stratum: numeric(fields.Stratum),
    referenceTimeUtc: fields['Ref time (UTC)'],
    systemTimeMs: system === null ? null : 1000 * (fields['System time'].includes('slow') ? -system : system),
    lastOffsetSeconds: numeric(fields['Last offset']),
    rmsOffsetSeconds: numeric(fields['RMS offset']),
    frequency: fields.Frequency,
    rootDelaySeconds: numeric(fields['Root delay']),
    leapStatus: fields['Leap status']
  };
}

function parseSources(output) {
  return output.split(/\r?\n/).flatMap(line => {
    const row = line.match(/^([\^=#][*+?x~-])\s+(\S+)\s+(\d+)\s+(-?\d+)\s+([0-7]{1,3})\s+(\S+)\s+(.+)$/);
    if (!row) return [];
    const [, state, name, stratum, poll, reach, lastRx, offset] = row;
    return [{ state, name, stratum: Number(stratum), poll: Number(poll), reach, lastRx, offset }];
  });
}

function parseClients(output) {
  if (!/^Hostname\b/m.test(output)) throw error(502, 'Resposta de clientes inválida.');
  return output.split(/\r?\n/).flatMap(line => {
    const [address, requests, dropped, interval, , last] = line.trim().split(/\s+/);
    return /^\d+$/.test(requests) && Number(requests) > 0
      ? [{ address, requests: Number(requests), dropped: Number(dropped), interval, last }]
      : [];
  });
}

function readCommand(binary, args, transform) {
  return execute(binary, args, OPTIONS).then(({ stdout }) => transform(stdout));
}

function sql(method, statement, values = []) {
  return new Promise((resolve, reject) => {
    db[method](statement, values, function (err, rows) {
      if (err) return reject(err);
      return resolve(method === 'run' ? this.lastID : rows);
    });
  });
}

function helper(request) {
  return new Promise((resolve, reject) => {
    const child = execFile(SUDO, ['-n', '/usr/local/sbin/console-redes-ntp'], {
      timeout: 150000, maxBuffer: 512 * 1024
    }, (err, stdout) => {
      if (err) return reject(error(502, 'Não foi possível executar o auxiliar local do Chrony.'));
      let result;
      try {
        result = JSON.parse(stdout);
      } catch {
        return reject(error(502, 'Resposta inválida do auxiliar NTP.'));
      }
      if (result.status) return reject(error(result.status, result.error));
      return resolve(result);
    });
    child.stdin.on('error', () => {});
    child.stdin.end(JSON.stringify(request));
  });
}

async function readTelemetry() {
  const [tracking, sources, service, activity] = await Promise.all([
    readCommand(CHRONYC, ['-n', 'tracking'], parseTracking).catch(() => null),
    readCommand(CHRONYC, ['-n', 'sources', '-v'], parseSources).catch(() => null),
    readCommand('/bin/systemctl', ['show', 'chrony.service', '-p', 'ActiveState', '--value'], value => value.trim())
      .catch(() => 'indisponível'),
    readCommand(CHRONYC, ['-n', 'activity'], output => ({
      online: numeric(output.match(/^\d+ sources online$/m)?.[0]),
      offline: numeric(output.match(/^\d+ sources offline$/m)?.[0]),
      burst: [...output.matchAll(/^(\d+) sources doing burst.*$/gm)].reduce((sum, row) => sum + Number(row[1]), 0)
    })).catch(() => null)
  ]);
  return { tracking, sources, service, activity, sampledAt: new Date().toISOString() };
}

const operations = configOperations('ntp_operations', sql, helper, async (id, result) => {
  const response = { id, difference: result.difference };
  await sql('run', "UPDATE ntp_operations SET status='applied', backup=?, sources=?, response=? WHERE id=?",
    [result.backup, JSON.stringify(result.sources), JSON.stringify(response), id]);
  return response;
});

async function listNtp(before = Number.MAX_SAFE_INTEGER) {
  await operations.reconcile();
  const [telemetry, configuration, clients, logs, history] = await Promise.all([
    readTelemetry(),
    helper({ operation: 'read' }).catch(err => ({ error: err.message })),
    readCommand(SUDO, ['-n', CHRONYC, '-n', 'clients'], parseClients).catch(() => null),
    readCommand(SUDO, ['-n', '/usr/bin/journalctl', '-u', 'chrony.service', '-n', '30', '--no-pager'],
      output => output.trim().split(/\r?\n/).filter(Boolean)).catch(() => null),
    sql('all', `SELECT id, operation, status, created_by, created_at FROM ntp_operations
      WHERE id < ? ORDER BY id DESC LIMIT 51`, [before])
  ]);
  return { ...telemetry, configuration, clients, logs, history: history.slice(0, 50),
    nextBefore: history.length > 50 ? history[49].id : null };
}

async function exclusive(task) {
  if (changing) throw error(409, 'Outra operação NTP está em andamento.');
  changing = true;
  try {
    return await task();
  } finally {
    changing = false;
  }
}

function runAction(action) {
  if (!ACTIONS.has(action)) throw error(400, 'Ação NTP inválida.');
  return exclusive(async () => {
    const run = args => readCommand(SUDO, ['-n', CHRONYC, '-a', ...args], stdout => {
      if (!/^200\s+OK\s*$/m.test(stdout)) throw error(502, 'O Chrony não confirmou o comando.');
    });
    try {
      await run(ACTIONS.get(action));
    } catch {
      throw error(502, 'O Chrony não confirmou a ação. Confira o daemon e o sudoers.');
    }
    if (action === 'recover_online') {
      try {
        await run(ACTIONS.get('burst'));
      } catch {
        return { action, partial: true, message: 'Fontes colocadas online. A aceleração de amostras falhou.' };
      }
    }
    return { action, partial: false };
  });
}

function changeNtp(operation, body, versionId, username, requestId) {
  return exclusive(async () => {
    const request = { operation };
    if (operation === 'restore') {
      const version = await sql('get', "SELECT backup FROM ntp_operations WHERE id = ? AND status = 'applied'", [versionId]);
      if (!version) throw error(404, 'Versão restaurável não encontrada.');
      request.backup = version.backup;
    } else if (body?.client !== undefined) {
      // Regras de clientes NTP (allow/deny) restritas à rede do laboratório; validadas também no auxiliar.
      const { directive, subnet } = body.client || {};
      if (!['allow', 'deny'].includes(directive) || typeof subnet !== 'string' || !/^192[.]168[.]100[.]\d{1,3}[/]\d{1,2}$/.test(subnet)) {
        throw error(400, 'Regra de cliente inválida: use allow/deny e uma sub-rede contida em 192.168.100.0/24.');
      }
      request.client = { directive, subnet };
    } else {
      const { kind, host } = body?.source || {};
      if (!['server', 'pool'].includes(kind) || typeof host !== 'string' || !/^[a-zA-Z0-9.-]{1,254}$/.test(host)
          || /\s/.test(host)) throw error(400, 'Fonte NTP inválida.');
      request.source = { kind, host };
    }
    return operations.execute(request, username, requestId);
  });
}

module.exports = { listNtp, readTelemetry, runAction, changeNtp };
