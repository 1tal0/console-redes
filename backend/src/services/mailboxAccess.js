// Contas PAM de teste configuradas no Debian. Apenas atribuições explícitas dão acesso.
const MAILBOXES = ['aluno@empresa.test', 'suporte@empresa.test'];

function validMailboxes(value) {
  return Array.isArray(value) && value.length <= MAILBOXES.length &&
    value.every(address => MAILBOXES.includes(address)) && new Set(value).size === value.length;
}

function parseMailboxes(json) {
  try {
    const list = JSON.parse(json);
    return validMailboxes(list) ? list : [];
  } catch {
    return [];
  }
}

function requireMailbox(req, res, next) {
  const account = req.method === 'POST' ? req.body?.account : req.query.account;
  if (MAILBOXES.includes(account)) res.locals.auditResource = account;
  if (!MAILBOXES.includes(account) || !req.user.mailboxes.includes(account)) {
    res.locals.auditReason = 'Caixa de correio não atribuída.';
    return res.status(403).json({ error: 'Caixa de correio não atribuída a este usuário.' });
  }
  return next();
}

module.exports = { MAILBOXES, validMailboxes, parseMailboxes, requireMailbox };
