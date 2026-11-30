const { execFile } = require('node:child_process');
const db = require('../database/init');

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

function helper(request) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify(request);
    if (Buffer.byteLength(payload) > 2048) {
      reject(problem(400, 'Solicitação DHCP muito grande.'));
      return;
    }
    const child = execFile('/usr/bin/sudo', ['-n', '/usr/local/sbin/console-redes-dhcp'], {
      timeout: 240000, maxBuffer: 20 * 1024 * 1024
    }, (error, stdout) => {
      if (error) return reject(problem(502, 'Não foi possível executar o auxiliar local de DHCP.'));
      let result;
      try {
        result = JSON.parse(stdout);
      } catch {
        return reject(problem(502, 'Resposta inválida do auxiliar DHCP.'));
      }
      if (result.status) return reject(problem(result.status, result.error));
      return resolve(result);
    });
    child.stdin.on('error', () => {});
    child.stdin.end(payload);
  });
}

async function listDhcp(before = Number.MAX_SAFE_INTEGER) {
  const [data, history] = await Promise.all([
    helper({ operation: 'read' }),
    sql('all', `SELECT id, operation, status, created_by, created_at FROM dhcp_config_versions
      WHERE id < ? ORDER BY id DESC LIMIT 51`, [before])
  ]);
  return { ...data, history: history.slice(0, 50), nextBefore: history.length > 50 ? history[49].id : null };
}

function listLeases() {
  return helper({ operation: 'leases' });
}

async function changeDhcp(operation, body, versionId, username) {
  if (changing) throw problem(409, 'Outra alteração DHCP está em andamento.');
  changing = true;
  try {
    const request = { operation };
    if (operation === 'restore') {
      const row = await sql('get', "SELECT backup FROM dhcp_config_versions WHERE id = ? AND status = 'applied'", [versionId]);
      if (!row) throw problem(404, 'Versão restaurável não encontrada.');
      request.backup = row.backup;
    } else {
      request.reservation = body?.reservation;
      request.original = body?.original;
    }
    const id = await sql('run', "INSERT INTO dhcp_config_versions (operation, status, created_by) VALUES (?, 'failed', ?)",
      [operation, username]);
    const result = await helper(request);
    try {
      await sql('run', `UPDATE dhcp_config_versions SET status = 'applied', backup = ?, configuration = ?
        WHERE id = ?`, [result.backup, JSON.stringify(result.configuration), id]);
    } catch {
      throw problem(500, 'Kea atualizado, mas o histórico não foi finalizado. Confira a configuração e os backups no Debian.');
    }
    return { id, difference: result.difference, validation: result.validation };
  } finally {
    changing = false;
  }
}

module.exports = { listDhcp, listLeases, changeDhcp };
