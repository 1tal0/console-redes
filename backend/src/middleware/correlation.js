const { randomUUID } = require('node:crypto');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// Identificador de correlação por requisição (seção 7.3, p.5). Aceita o do cliente se for UUID.
function correlation(req, res, next) {
  const incoming = req.headers['x-correlation-id'];
  req.correlationId = typeof incoming === 'string' && UUID.test(incoming) ? incoming.toLowerCase() : randomUUID();
  res.locals.correlationId = req.correlationId;
  if (typeof res.set === 'function') res.set('X-Correlation-Id', req.correlationId);
  next();
}

module.exports = { correlation, UUID };
