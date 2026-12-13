const db = require('./init');

function run(sql, args = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, args, function (error) {
      if (error) return reject(error);
      return resolve({ lastID: this.lastID, changes: this.changes });
    });
  });
}

function get(sql, args = []) {
  return new Promise((resolve, reject) => db.get(sql, args, (error, row) => error ? reject(error) : resolve(row)));
}

function all(sql, args = []) {
  return new Promise((resolve, reject) => db.all(sql, args, (error, rows) => error ? reject(error) : resolve(rows)));
}

// A conexão SQLite é única no processo. Seções transacionais são serializadas aqui;
// BEGIN IMMEDIATE obtém o bloqueio de escrita também contra outros processos.
let chain = Promise.resolve();

function transaction(work) {
  const result = chain.then(async () => {
    await run('BEGIN IMMEDIATE');
    try {
      const value = await work({ run, get, all });
      await run('COMMIT');
      return value;
    } catch (error) {
      await run('ROLLBACK').catch(() => {});
      throw error;
    }
  });
  chain = result.catch(() => {});
  return result;
}

function addColumn(table, definition) {
  return new Promise((resolve, reject) => {
    db.run(`ALTER TABLE ${table} ADD COLUMN ${definition}`, error => {
      if (error && !/duplicate column name/i.test(error.message)) return reject(error);
      return resolve();
    });
  });
}

module.exports = { db, run, get, all, transaction, addColumn };
