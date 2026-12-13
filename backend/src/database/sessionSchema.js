function createSessionSchema(db) {
  db.run(`CREATE TABLE IF NOT EXISTS auth_sessions (
    id TEXT PRIMARY KEY, user_id INTEGER NOT NULL, expires_at INTEGER NOT NULL,
    last_activity INTEGER NOT NULL
  )`);
  db.run('CREATE INDEX IF NOT EXISTS auth_sessions_user ON auth_sessions(user_id)');
  db.run(`CREATE TABLE IF NOT EXISTS login_limits (
    source TEXT PRIMARY KEY, starts_at INTEGER NOT NULL, attempts INTEGER NOT NULL
  )`);
  db.run(`CREATE TRIGGER IF NOT EXISTS revoke_on_user_change
    AFTER UPDATE OF password, username, role ON users
    WHEN NEW.password <> OLD.password OR NEW.username <> OLD.username OR NEW.role <> OLD.role
    BEGIN DELETE FROM auth_sessions WHERE user_id = OLD.id; END`);
  db.run(`CREATE TRIGGER IF NOT EXISTS revoke_on_user_delete AFTER DELETE ON users
    BEGIN DELETE FROM auth_sessions WHERE user_id = OLD.id; END`);
}

module.exports = { createSessionSchema };
