function createConfigSchema(db) {
  db.run(`
    CREATE TABLE IF NOT EXISTS service_config_versions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      service_name TEXT NOT NULL CHECK(service_name IN ('vsftpd', 'postfix', 'dovecot', 'ssh')),
      version_number INTEGER NOT NULL CHECK(version_number > 0),
      parameter_key TEXT NOT NULL,
      previous_value TEXT,
      applied_value TEXT,
      backup_path TEXT,
      status TEXT NOT NULL CHECK(status IN ('applied', 'reverted', 'failed')),
      created_by TEXT NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(service_name, version_number)
    )
  `);
}

module.exports = { createConfigSchema };
