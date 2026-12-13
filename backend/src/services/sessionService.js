const { randomUUID } = require('node:crypto');
const jwt = require('jsonwebtoken');
const db = require('../database/init');
const { jwtSecret } = require('../config/env');

const ABSOLUTE_SECONDS = 8 * 60 * 60;
const IDLE_SECONDS = 30 * 60;
const LOGIN_WINDOW = 15 * 60;
const LOGIN_LIMIT = 10;
const seconds = () => Math.floor(Date.now() / 1000);

function run(sql, args) {
  return new Promise((resolve, reject) => {
    db.run(sql, args, function (error) { error ? reject(error) : resolve(this.changes); });
  });
}

function get(sql, args) {
  return new Promise((resolve, reject) => db.get(sql, args, (err, row) => err ? reject(err) : resolve(row)));
}

// Reserve one comparison before bcrypt runs, including competing requests.
async function reserveLogin(source) {
  const now = seconds();
  await run('DELETE FROM login_limits WHERE starts_at <= ?', [now - LOGIN_WINDOW]);
  return run(`INSERT INTO login_limits (source, starts_at, attempts) VALUES (?, ?, 1)
    ON CONFLICT(source) DO UPDATE SET attempts = attempts + 1
    WHERE attempts < ?`, [source, now, LOGIN_LIMIT]);
}

async function issueSession(user, source) {
  const now = seconds();
  const id = randomUUID();
  const token = jwt.sign({ id: user.id }, jwtSecret, {
    algorithm: 'HS256', expiresIn: ABSOLUTE_SECONDS, jwtid: id
  });
  await run('DELETE FROM auth_sessions WHERE expires_at <= ? OR last_activity <= ?', [now, now - IDLE_SECONDS]);
  const created = await run(`INSERT INTO auth_sessions (id, user_id, expires_at, last_activity)
    SELECT ?, id, ?, ? FROM users WHERE id = ? AND password = ? AND role = ? AND username = ?`,
  [id, now + ABSOLUTE_SECONDS, now, user.id, user.password, user.role, user.username]);
  if (!created) return null;
  await run('UPDATE login_limits SET attempts = MAX(0, attempts - 1) WHERE source = ?', [source]);
  return token;
}

async function readSession(claims, activity) {
  if (typeof claims.jti !== 'string' || !Number.isSafeInteger(claims.id)) return null;
  const now = seconds();
  const args = [claims.jti, claims.id, now, now - IDLE_SECONDS];
  const valid = 's.id = ? AND s.user_id = ? AND s.expires_at > ? AND s.last_activity > ?';
  if (activity) {
    await run(`UPDATE auth_sessions AS s SET last_activity = ? WHERE ${valid}`, [now, ...args]);
  }
  return get(`SELECT u.id, u.username, u.name, u.role, u.permissions_json, u.mailboxes_json FROM users u
    JOIN auth_sessions s ON s.user_id = u.id WHERE ${valid}`, args);
}

const revokeSession = id => run('DELETE FROM auth_sessions WHERE id = ?', [id]);
module.exports = { reserveLogin, issueSession, readSession, revokeSession, LOGIN_WINDOW };
