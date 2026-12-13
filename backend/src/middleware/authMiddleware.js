const jwt = require('jsonwebtoken');
const { jwtSecret } = require('../config/env');
const { readSession } = require('../services/sessionService');
const { publicUser, allowed, PERMISSIONS } = require('../services/permissions');

const JWT_SECRET = jwtSecret;

const verifyToken = async (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = /^Bearer ([^\s]+)$/i.exec(authHeader || '')?.[1];

  if (!token) {
    res.locals.auditReason = 'Token ausente.';
    return res.status(401).json({ code: 'SESSION_INVALID', error: 'Acesso negado. Token não fornecido.' });
  }

  let claims;
  try {
    claims = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
  } catch (err) {
    res.locals.auditReason = err.name === 'TokenExpiredError' ? 'Token expirado.' : 'Token inválido.';
    return res.status(401).json({ code: 'SESSION_INVALID', error: 'Token inválido ou expirado.' });
  }
  try {
    const row = await readSession(claims, req.headers['x-session-activity'] === '1');
    if (!row) {
      res.locals.auditReason = 'Sessão revogada ou expirada.';
      return res.status(401).json({ code: 'SESSION_INVALID', error: res.locals.auditReason });
    }
    req.user = publicUser(row);
    req.sessionId = claims.jti;
    return next();
  } catch {
    return res.status(500).json({ error: 'Falha ao verificar a sessão.' });
  }
};

const checkRole = (allowedRoles) => {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      res.locals.auditReason = 'Perfil sem permissão.';
      return res.status(403).json({
        error: 'Permissão insuficiente. Operação não autorizada para este perfil.'
      });
    }
    next();
  };
};

const requirePermission = (permission) => (req, res, next) => {
  const id = typeof permission === 'function' ? permission(req) : permission;
  if (!PERMISSIONS.has(id)) return res.status(400).json({ error: 'Serviço ou ação não permitidos.' });
  if (!allowed(req.user, id)) {
    res.locals.auditReason = `Permissão ausente: ${id}.`;
    return res.status(403).json({ error: 'Permissão insuficiente para esta operação.' });
  }
  return next();
};

module.exports = { verifyToken, checkRole, requirePermission, JWT_SECRET };
