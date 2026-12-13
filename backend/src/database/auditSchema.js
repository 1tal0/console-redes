function createAuditSchema(db) {
  // Janela de retenção: a exclusão só é aceita para eventos anteriores ao corte gravado
  // pela rotina de retenção executada pelo administrador do sistema (docs/auditoria.md).
  db.run('CREATE TABLE IF NOT EXISTS audit_retention_window (cutoff TEXT NOT NULL)');
  db.run(`
    CREATE TABLE IF NOT EXISTS audit_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      occurred_at TEXT NOT NULL,
      actor_id INTEGER,
      actor_username TEXT,
      actor_role TEXT,
      attempted_username TEXT,
      module TEXT NOT NULL,
      action TEXT NOT NULL,
      resource TEXT,
      outcome TEXT NOT NULL CHECK(outcome IN ('sucesso', 'parcial', 'falha', 'negado', 'interrompido')),
      reason TEXT,
      method TEXT NOT NULL,
      http_status INTEGER,
      duration_ms INTEGER NOT NULL,
      source_ip TEXT
    )
  `);
  // Migração: correlação e diferenças sanitizadas (seção 7.3, p.5).
  for (const column of ['correlation_id TEXT', 'diff_json TEXT']) {
    db.run(`ALTER TABLE audit_events ADD COLUMN ${column}`, error => {
      if (error && !/duplicate column name/i.test(error.message)) throw error;
    });
  }
  db.run('CREATE INDEX IF NOT EXISTS audit_correlation ON audit_events (correlation_id)');
  // Usuários do painel não editam nem apagam eventos: não há rota para isso e o banco recusa.
  db.run(`CREATE TRIGGER IF NOT EXISTS audit_no_update BEFORE UPDATE ON audit_events
    BEGIN SELECT RAISE(ABORT, 'audit_events é somente inserção'); END`);
  db.run(`CREATE TRIGGER IF NOT EXISTS audit_no_delete BEFORE DELETE ON audit_events
    WHEN (SELECT COUNT(*) FROM audit_retention_window WHERE OLD.occurred_at < cutoff) = 0
    BEGIN SELECT RAISE(ABORT, 'audit_events é somente inserção'); END`);
  db.run('CREATE INDEX IF NOT EXISTS audit_module_id ON audit_events (module, id)');
  db.run('CREATE INDEX IF NOT EXISTS audit_outcome_id ON audit_events (outcome, id)');
}

module.exports = { createAuditSchema };
