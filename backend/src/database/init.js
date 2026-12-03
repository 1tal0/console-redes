require('../config/env');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const bcrypt = require('bcryptjs');
const { createAuditSchema } = require('./auditSchema');
const { createConfigSchema } = require('./configSchema');

const dbPath = path.resolve(__dirname, 'database.sqlite');
const db = new sqlite3.Database(dbPath);

db.serialize(async () => {
  createAuditSchema(db);
  createConfigSchema(db);
  db.run(`CREATE TABLE IF NOT EXISTS ntp_config_versions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    operation TEXT NOT NULL CHECK(operation IN ('create', 'delete', 'restore')),
    status TEXT NOT NULL CHECK(status IN ('applied', 'failed')),
    created_by TEXT NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    backup TEXT,
    sources TEXT
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS dhcp_config_versions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    operation TEXT NOT NULL CHECK(operation IN ('create', 'update', 'delete', 'restore')),
    status TEXT NOT NULL CHECK(status IN ('applied', 'failed')),
    created_by TEXT NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    backup TEXT,
    configuration TEXT
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS dns_zone_versions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    operation TEXT NOT NULL CHECK(operation IN ('create', 'update', 'delete', 'restore')),
    status TEXT NOT NULL CHECK(status IN ('applied', 'failed')),
    created_by TEXT NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    backup TEXT,
    before_snapshot TEXT,
    after_snapshot TEXT,
    forward_serial INTEGER,
    reverse_serial INTEGER
  )`);
  // Preserve legacy version IDs and backup references when upgrading the two histories.
  for (const [service, legacy, fields] of [
    ['dns', 'dns_zone_versions', ['before_snapshot', 'after_snapshot', 'forward_serial', 'reverse_serial']],
    ['ntp', 'ntp_config_versions', ['sources']]
  ]) {
    const table = service + '_operations';
    const columns = ['id', 'operation', 'status', 'created_by', 'created_at', 'backup', ...fields].join(', ');
    db.run(`CREATE TABLE IF NOT EXISTS ${table} (
      id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT NOT NULL, created_by TEXT NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, backup TEXT, operation_key TEXT UNIQUE,
      request_id TEXT, signature TEXT, response TEXT,
      status TEXT NOT NULL CHECK(status IN ('running','unknown','applied','failed')),
      ${fields.map(field => field + (field.endsWith('_serial') ? ' INTEGER' : ' TEXT')).join(', ')}
    )`);
    db.run(`CREATE UNIQUE INDEX IF NOT EXISTS ${service}_request ON ${table}(created_by,request_id)`);
    db.run(`INSERT OR IGNORE INTO ${table} (${columns}) SELECT ${columns} FROM ${legacy}`);
    db.run(`CREATE UNIQUE INDEX IF NOT EXISTS ${service}_one_active ON ${table} ((1))
      WHERE status IN ('running','unknown')`);
  }
  // Criar Tabela de Utilizadores
  db.run(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      username TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      role TEXT CHECK(role IN ('admin', 'operador', 'leitor')) NOT NULL DEFAULT 'leitor',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  db.run("ALTER TABLE users ADD COLUMN permissions_json TEXT NOT NULL DEFAULT '[]'", (error) => {
    if (error && !error.message.includes('duplicate column name: permissions_json')) throw error;
  });

  // Gerar Hashes das Palavras-passe Iniciais
  const salt = await bcrypt.genSalt(10);
  const hashAdmin = await bcrypt.hash('admin123', salt);
  const hashOperador = await bcrypt.hash('operador123', salt);
  const hashLeitor = await bcrypt.hash('leitor123', salt);

  // Inserir Utilizadores Padrão (caso a tabela esteja vazia)
  const stmt = db.prepare(`
    INSERT OR IGNORE INTO users (name, username, password, role)
    VALUES (?, ?, ?, ?)
  `);

  stmt.run('Administrador do Sistema', 'admin', hashAdmin, 'admin');
  stmt.run('Operador de Serviços', 'operador', hashOperador, 'operador');
  stmt.run('Leitor de Métricas', 'leitor', hashLeitor, 'leitor');
  stmt.finalize();

  console.log('Banco de Dados SQLite e perfis (admin, operador, leitor) inicializados!');
});

module.exports = db;
