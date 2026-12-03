const { listDns, queryDns, changeDns } = require('../services/dnsService');

function failure(res, error) {
  const status = error.status || 500;
  const message = error.status ? error.message : 'Não foi possível concluir a operação DNS.';
  res.locals.auditReason = message;
  res.locals.completeConfigAudit?.(status);
  return res.status(status).json({ error: message });
}

async function read(req, res) {
  try {
    const { before } = req.query;
    if (before !== undefined && (typeof before !== 'string' || !/^[1-9]\d*$/.test(before) || !Number.isSafeInteger(Number(before)))) {
      return res.status(400).json({ error: 'Cursor inválido.' });
    }
    return res.set('Cache-Control', 'no-store').json(await listDns(before && Number(before)));
  } catch (error) {
    return failure(res, error);
  }
}

async function query(req, res) {
  try {
    return res.set('Cache-Control', 'no-store').json(await queryDns(req.query.name, req.query.type));
  } catch (error) {
    return failure(res, error);
  }
}

const mutate = operation => async (req, res) => {
  res.locals.deferConfigAudit = true;
  try {
    const result = await changeDns(operation, req.body, req.user.username, req.get('Idempotency-Key'));
    const change = result.difference ? JSON.stringify(result.difference) : `Restaurado backup anterior ao evento #${req.body.versionId}.`;
    res.locals.auditReason = `Versão #${result.id}, serial ${result.forwardSerial}. ${change}`;
    res.locals.completeConfigAudit?.(201);
    return res.status(201).json(result);
  } catch (error) {
    return failure(res, error);
  }
};

module.exports = { read, query, mutate };
