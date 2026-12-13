// Run locally on Debian under the account that owns the application's SQLite database.
const fs = require('node:fs');
const path = require('node:path');
const bcrypt = require('bcryptjs');
const sqlite3 = require('sqlite3');

async function readPassword() {
  if (process.stdin.isTTY) throw new Error('Use o comando interativo scripts/account no Debian.');
  const chunks = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > 74) throw new Error('A senha deve ter até 72 bytes.');
    chunks.push(chunk);
  }
  const password = Buffer.concat(chunks).toString('utf8').replace(/\r?\n$/, '');
  if (password.length < 12 || Buffer.byteLength(password) > 72 || /[\r\n\u0000]/u.test(password)) {
    throw new Error('Use uma senha de pelo menos 12 caracteres e até 72 bytes, em uma única linha.');
  }
  return password;
}

async function main() {
  const [action, username, ...extra] = process.argv.slice(2);
  if (!['create-admin', 'rotate'].includes(action) || typeof username !== 'string' ||
      !username.trim() || username !== username.trim() || username.length > 128 ||
      /[\x00-\x1f\x7f]/u.test(username) || extra.length) {
    throw new Error('Uso: scripts/account create-admin|rotate USUÁRIO');
  }
  const hash = await bcrypt.hash(await readPassword(), 12);
  const filename = path.resolve(__dirname, '../src/database/database.sqlite');
  if (!fs.existsSync(filename)) throw new Error('Inicialize o esquema do banco antes de cadastrar contas.');
  const db = await new Promise((resolve, reject) => {
    const connection = new sqlite3.Database(filename, sqlite3.OPEN_READWRITE, error =>
      error ? reject(error) : resolve(connection));
  });
  db.configure('busyTimeout', 5000);
  try {
    const statement = action === 'create-admin'
      ? "INSERT INTO users(name, username, password, role) VALUES (?, ?, ?, 'admin')"
      : 'UPDATE users SET password = ? WHERE username = ?';
    const args = action === 'create-admin' ? [username, username, hash] : [hash, username];
    const changes = await new Promise((resolve, reject) => {
      db.run(statement, args, function (error) {
        if (error?.code === 'SQLITE_CONSTRAINT') return reject(new Error('O nome de usuário já está em uso.'));
        if (error) return reject(new Error('Falha na atualização da conta no banco da aplicação.'));
        resolve(this.changes);
      });
    });
    if (changes !== 1) throw new Error('Conta não encontrada.');
    console.log(action === 'create-admin' ? 'Conta administrativa criada.' : 'Credencial atualizada.');
  } finally {
    await new Promise((resolve, reject) => db.close(error => error ? reject(error) : resolve()));
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
