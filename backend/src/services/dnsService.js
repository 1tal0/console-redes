const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const db = require('../database/init');

const exec = promisify(execFile);
const SERVER = '192.168.100.10';
const QUERY_TYPES = ['A', 'CNAME', 'MX', 'PTR', 'NS', 'SOA'];
const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
let changing = false;

function problem(status, message) {
  return Object.assign(new Error(message), { status });
}

function sql(method, statement, values = []) {
  return new Promise((resolve, reject) => {
    db[method](statement, values, function (error, rows) {
      if (error) return reject(error);
      return resolve(method === 'run' ? this.lastID : rows);
    });
  });
}

function helper(payload) {
  return new Promise((resolve, reject) => {
    const input = JSON.stringify(payload);
    if (Buffer.byteLength(input) > 8192) {
      reject(problem(400, 'Solicitação DNS muito grande.'));
      return;
    }
    const child = execFile('/usr/bin/sudo', ['-n', '/usr/local/sbin/console-redes-dns'],
      { timeout: 300000, maxBuffer: 8 * 1024 * 1024 }, (error, stdout) => {
        if (error) return reject(problem(502, 'Não foi possível executar o auxiliar local de DNS.'));
        let result;
        try {
          result = JSON.parse(stdout);
        } catch {
          return reject(problem(502, 'Resposta inválida do auxiliar DNS.'));
        }
        if (result.status) return reject(problem(result.status, result.error));
        return resolve(result);
      });
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });
}

async function listDns(before = Number.MAX_SAFE_INTEGER) {
  const [data, service, history] = await Promise.all([
    helper({ operation: 'read' }),
    exec('/bin/systemctl', ['is-active', 'named.service'], { timeout: 5000 })
      .then(({ stdout }) => stdout.trim())
      .catch(error => error.stdout?.trim() || 'indisponível'),
    sql('all', `SELECT id, operation, status, created_by, created_at, forward_serial, reverse_serial
      FROM dns_zone_versions WHERE id < ? ORDER BY id DESC LIMIT 51`, [before])
  ]);
  return { ...data, server: SERVER, port: 53, service, history: history.slice(0, 50),
    nextBefore: history.length > 50 ? history[49].id : null };
}

async function queryDns(name, type) {
  if (!QUERY_TYPES.includes(type) || typeof name !== 'string' || name.length > 254) {
    throw problem(400, 'Nome ou tipo de consulta inválido.');
  }
  const short = name.replace(/\.$/, '');
  if (short.length > 253 || /\s/.test(short) || !short.split('.').every(label => LABEL.test(label))) {
    throw problem(400, 'Informe um hostname ou FQDN válido.');
  }
  const fqdn = short.includes('.') ? `${short}.` : `${short}.empresa.test.`;
  try {
    const { stdout } = await exec('/usr/bin/dig', [
      `@${SERVER}`, fqdn, type, '+noall', '+answer', '+comments', '+time=3', '+tries=1'
    ], { timeout: 6000, maxBuffer: 131072 });
    const status = stdout.match(/status:\s+([A-Z]+),/)?.[1];
    if (!status) throw new Error('Missing DNS status');
    return { name: fqdn, type, status, answer: stdout };
  } catch {
    throw problem(502, 'A consulta ao servidor DNS não retornou uma resposta válida.');
  }
}

async function changeDns(operation, body, username) {
  if (changing) throw problem(409, 'Outra alteração DNS está em andamento.');
  changing = true;
  try {
    let payload;
    if (operation === 'restore') {
      const id = body?.versionId;
      if (!Number.isSafeInteger(id) || id < 1) throw problem(400, 'Versão inválida.');
      const row = await sql('get', "SELECT backup FROM dns_zone_versions WHERE id = ? AND status = 'applied'", [id]);
      if (!row) throw problem(404, 'Versão restaurável não encontrada.');
      payload = { operation, backup: row.backup };
    } else {
      payload = { operation, record: body?.record, original: body?.original };
    }
    const id = await sql('run', "INSERT INTO dns_zone_versions (operation, status, created_by) VALUES (?, 'failed', ?)",
      [operation, username]);
    try {
      const result = await helper(payload);
      const forward = result.after['empresa.test'].serial;
      const reverse = result.after['100.168.192.in-addr.arpa'].serial;
      await sql('run', `UPDATE dns_zone_versions SET status = 'applied', backup = ?,
        before_snapshot = ?, after_snapshot = ?, forward_serial = ?, reverse_serial = ? WHERE id = ?`,
      [result.backup, JSON.stringify(result.before), JSON.stringify(result.after), forward, reverse, id]);
      return { id, forwardSerial: forward, reverseSerial: reverse, difference: result.difference };
    } catch (error) {
      if (!error.status) throw problem(500, 'Falha ao finalizar o histórico. Confira os seriais e os backups no Debian.');
      throw error;
    }
  } finally {
    changing = false;
  }
}

module.exports = { listDns, queryDns, changeDns };
