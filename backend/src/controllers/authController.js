const db = require('../database/init');
const bcrypt = require('bcryptjs');
const { reserveLogin, issueSession, revokeSession, LOGIN_WINDOW } = require('../services/sessionService');
const { publicUser } = require('../services/permissions');

const login = async (req, res) => {
  const { username, password } = req.body || {};
  if (typeof username === 'string' && username.length <= 128 && !/[\u0000-\u001f\u007f]/.test(username)) {
    res.locals.auditAttemptedUsername = username || null;
  }

  if (typeof username !== 'string' || !username || username.length > 128 || typeof password !== 'string' || !password || password.length > 1024) {
    res.locals.auditReason = 'Credenciais ausentes ou em formato inválido.';
    return res.status(400).json({ error: 'Utilizador e palavra-passe são obrigatórios.' });
  }

  const source = req.ip || req.socket.remoteAddress;
  try {
    if (!await reserveLogin(source)) {
      res.set('Retry-After', String(LOGIN_WINDOW));
      res.locals.auditReason = 'Limite de tentativas de login atingido.';
      return res.status(429).json({ error: 'Limite de tentativas de login. Tente novamente mais tarde.' });
    }
  } catch {
    return res.status(503).json({ error: 'Não foi possível verificar o limite de login.' });
  }

  db.get('SELECT * FROM users WHERE username = ?', [username], async (err, user) => {
    if (err) {
      return res.status(500).json({ error: 'Erro de comunicação com o banco de dados.' });
    }

    let validPassword;
    try {
      validPassword = user && await bcrypt.compare(password, user.password);
    } catch {
      return res.status(500).json({ error: 'Erro ao verificar as credenciais.' });
    }
    if (!validPassword) {
      res.locals.auditReason = 'Credenciais incorretas.';
      return res.status(401).json({ error: 'Utilizador ou palavra-passe incorretos.' });
    }

    let token;
    try {
      token = await issueSession(user, source);
      if (!token) return res.status(401).json({ error: 'Credenciais incorretas.' });
    } catch {
      return res.status(503).json({ error: 'Não foi possível iniciar a sessão.' });
    }

    req.user = publicUser(user);
    return res.set('Cache-Control', 'no-store').json({
      message: 'Login realizado com sucesso',
      token,
      user: req.user
    });
  });
};

const me = (req, res) => {
  return res.set('Cache-Control', 'no-store').json({ user: req.user });
};

const logout = async (req, res) => {
  try {
    await revokeSession(req.sessionId);
    return res.status(204).end();
  } catch {
    return res.status(503).json({ error: 'Não foi possível encerrar a sessão.' });
  }
};

module.exports = { login, logout, me };
