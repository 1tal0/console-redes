// Logs com filtros e paginação (seção 4, p.2), sem shell e sem sudo (seção 7.2, p.5).
// A conta técnica lê o journal pelos grupos systemd-journal/adm (docs/09-implementacao.md).
const { execFile } = require('node:child_process');
const fs = require('node:fs/promises');

const JOURNALCTL = '/usr/bin/journalctl';
const SOURCES = {
  system: { label: 'Sistema', journal: [] },
  auth: { label: 'Autenticação (sshd, sudo)', journal: ['SYSLOG_IDENTIFIER=sshd', 'SYSLOG_IDENTIFIER=sudo'] },
  ftp: { label: 'vsftpd', journal: ['-u', 'vsftpd.service'] },
  mail: { label: 'Correio (Postfix + Dovecot)', journal: ['-u', 'postfix.service', '-u', 'postfix@-.service', '-u', 'dovecot.service'] },
  postfix: { label: 'Postfix', journal: ['-u', 'postfix.service', '-u', 'postfix@-.service'] },
  dovecot: { label: 'Dovecot', journal: ['-u', 'dovecot.service'] },
  ssh: { label: 'OpenSSH', journal: ['-u', 'ssh.service'] },
  apache2: { label: 'Apache (serviço)', journal: ['-u', 'apache2.service'] },
  apache: { label: 'Apache (access.log)', file: '/var/log/apache2/access.log' },
  'apache-error': { label: 'Apache (error.log)', file: '/var/log/apache2/error.log' },
  dns: { label: 'BIND 9', journal: ['-u', 'named.service'] },
  dhcp: { label: 'Kea DHCPv4', journal: ['-u', 'kea-dhcp4-server.service'] },
  ntp: { label: 'Chrony', journal: ['-u', 'chrony.service'] },
  console: { label: 'Console N2', journal: ['-u', 'console-n2.service'] }
};
const READER_SOURCES = ['apache', 'ftp'];
const CURSOR = /^[A-Za-z0-9=;_-]{1,512}$/;
const FILE_CURSOR = /^f:(\d{1,7})$/;
const MAX_FILE_BYTES = 4 * 1024 * 1024;

function invalid(message) {
  return Object.assign(new Error(message), { status: 400 });
}

function parseQuery(query) {
  const { type = 'system', since, until, priority, q, cursor, limit } = query;
  if (typeof type !== 'string' || !Object.hasOwn(SOURCES, type)) throw invalid('Fonte de log inválida.');
  const size = limit === undefined ? 50 : Number(limit);
  if (!Number.isInteger(size) || size < 1 || size > 200) throw invalid('limit deve ser inteiro entre 1 e 200.');
  const parseTime = value => {
    if (value === undefined) return undefined;
    const time = typeof value === 'string' && value.length <= 40 ? Date.parse(value) : NaN;
    if (!Number.isFinite(time)) throw invalid('Data inválida (use ISO 8601).');
    return Math.floor(time / 1000);
  };
  const sinceS = parseTime(since);
  const untilS = parseTime(until);
  if (sinceS !== undefined && untilS !== undefined && sinceS >= untilS) throw invalid('Período inválido.');
  let level;
  if (priority !== undefined) {
    level = Number(priority);
    if (!Number.isInteger(level) || level < 0 || level > 7) throw invalid('Prioridade deve ser 0 a 7.');
  }
  if (q !== undefined && (typeof q !== 'string' || q.length > 100 || /[\u0000-\u001f\u007f]/.test(q))) throw invalid('Texto de busca inválido.');
  if (cursor !== undefined && (typeof cursor !== 'string' || !(CURSOR.test(cursor) || FILE_CURSOR.test(cursor)))) throw invalid('Cursor inválido.');
  return { type, since: sinceS, until: untilS, priority: level, q: q || undefined, cursor, limit: size };
}

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&');
}

function decodeMessage(value) {
  if (Array.isArray(value)) return Buffer.from(value).toString('utf8');
  return typeof value === 'string' ? value : '';
}

function runJournal(args) {
  return new Promise((resolve, reject) => {
    execFile(JOURNALCTL, args, { timeout: 20000, maxBuffer: 8 * 1024 * 1024, env: { LC_ALL: 'C.UTF-8', SYSTEMD_COLORS: '0' } },
      (error, stdout, stderr) => {
        if (/not seeing messages from other users/i.test(stderr)) {
          return reject(Object.assign(new Error('Conta do serviço sem acesso ao journal do sistema (grupo systemd-journal).'), { status: 503 }));
        }
        if (error?.killed) {
          return reject(Object.assign(new Error('A consulta excedeu 20 s. Restrinja o período (Desde/Até) ou a fonte.'), { status: 504 }));
        }
        // journalctl --grep sem correspondência termina com código 1 e saída vazia.
        if (error && !(error.code === 1 && !stdout.trim())) return reject(Object.assign(new Error(stderr.split('\n')[0] || error.message), { status: 502 }));
        return resolve(stdout);
      });
  });
}

async function readJournal(source, filters) {
  const args = ['--no-pager', '-o', 'json', '-r', '-n', String(filters.limit), ...source.journal];
  // Busca textual sem período percorreria o journal inteiro: limita às últimas 24 h por padrão.
  let note;
  if (filters.q && filters.since === undefined && !filters.cursor) {
    filters.since = Math.floor(Date.now() / 1000) - 24 * 3600;
    note = 'Busca por texto limitada às últimas 24 h; informe “Desde” para ampliar.';
  }
  if (filters.since !== undefined) args.push(`--since=@${filters.since}`);
  if (filters.until !== undefined) args.push(`--until=@${filters.until}`);
  if (filters.priority !== undefined) args.push('-p', String(filters.priority));
  if (filters.q) args.push(`--grep=${escapeRegex(filters.q)}`, '--case-sensitive=false');
  if (filters.cursor) args.push(`--after-cursor=${filters.cursor}`);
  const output = await runJournal(args);
  const entries = output.split('\n').filter(Boolean).flatMap(line => {
    try {
      const row = JSON.parse(line);
      return [{
        time: new Date(Number(row.__REALTIME_TIMESTAMP) / 1000).toISOString(),
        priority: row.PRIORITY === undefined ? null : Number(row.PRIORITY),
        unit: row._SYSTEMD_UNIT || null,
        identifier: row.SYSLOG_IDENTIFIER || null,
        message: decodeMessage(row.MESSAGE).slice(0, 2000),
        cursor: row.__CURSOR
      }];
    } catch {
      return [];
    }
  });
  return { entries, nextCursor: entries.length === filters.limit ? entries.at(-1).cursor : null, ...(note ? { note } : {}) };
}

async function readFileSource(source, filters) {
  let handle;
  try {
    handle = await fs.open(source.file, 'r');
  } catch (error) {
    if (error.code === 'EACCES') throw Object.assign(new Error('Conta do serviço sem leitura do arquivo de log (grupo adm).'), { status: 503 });
    if (error.code === 'ENOENT') return { entries: [], nextCursor: null };
    throw error;
  }
  try {
    const { size } = await handle.stat();
    const length = Math.min(size, MAX_FILE_BYTES);
    const buffer = Buffer.alloc(length);
    await handle.read(buffer, 0, length, size - length);
    let lines = buffer.toString('utf8').split('\n').filter(Boolean).reverse();
    if (size > length) lines = lines.slice(0, -1); // primeira linha pode estar cortada
    if (filters.q) {
      const needle = filters.q.toLowerCase();
      lines = lines.filter(line => line.toLowerCase().includes(needle));
    }
    const offset = filters.cursor ? Number(FILE_CURSOR.exec(filters.cursor)?.[1] ?? 0) : 0;
    const page = lines.slice(offset, offset + filters.limit);
    return {
      entries: page.map(message => ({ time: null, priority: null, unit: null, identifier: source.file, message: message.slice(0, 2000) })),
      nextCursor: offset + filters.limit < lines.length ? `f:${offset + filters.limit}` : null,
      note: `Arquivo lido a partir do fim (até ${MAX_FILE_BYTES / 1048576} MiB); filtros de data e prioridade não se aplicam.`
    };
  } finally {
    await handle.close();
  }
}

const getLogs = async (req, res) => {
  let filters;
  try {
    const query = { ...req.query };
    if (query.type === undefined) query.type = req.user.role === 'leitor' ? 'apache' : 'system';
    filters = parseQuery(query);
  } catch (error) {
    res.locals.auditReason = error.message;
    return res.status(400).json({ error: error.message });
  }
  res.locals.auditResource = filters.type;
  if (req.user.role === 'leitor' && !READER_SOURCES.includes(filters.type)) {
    res.locals.auditReason = 'Fonte de log fora do escopo de leitura.';
    return res.status(403).json({ error: 'Fonte de log fora do escopo de leitura.' });
  }
  const source = SOURCES[filters.type];
  try {
    const page = source.file ? await readFileSource(source, filters) : await readJournal(source, filters);
    return res.set('Cache-Control', 'no-store').json({
      type: filters.type, label: source.label, filters: { ...filters, cursor: undefined }, ...page,
      collectedAt: new Date().toISOString()
    });
  } catch (error) {
    // Detalhe técnico só no log do servidor, ligado ao identificador de correlação.
    console.error(`[${req.correlationId}] logs ${filters.type}:`, error.message);
    res.locals.auditReason = 'Falha ao consultar logs.';
    const known = error.status === 503 || error.status === 504;
    return res.status(known ? error.status : 502).json({
      error: known ? error.message : 'Falha ao consultar logs no servidor Debian.', correlationId: req.correlationId
    });
  }
};

const listSources = (req, res) => res.json({
  sources: Object.entries(SOURCES)
    .filter(([id]) => req.user.role !== 'leitor' || READER_SOURCES.includes(id))
    .map(([id, source]) => ({ id, label: source.label, kind: source.file ? 'arquivo' : 'journal' }))
});

module.exports = { getLogs, listSources, parseQuery, SOURCES, READER_SOURCES };
