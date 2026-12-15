// Log operacional do agente (A15-PEND-004; seções 8.3.1 item 4 e 8.5): uma linha JSON por operação executada,
// recusada ou com falha. Arquivos UTF-8 operacoes-AAAAMMDD[-N].jsonl só no diretório configurado, com troca diária,
// tamanho máximo por arquivo e retenção dos N arquivos mais recentes. Nunca grava cabeçalhos, corpos, tokens,
// senhas ou credenciais: só os campos estruturados abaixo, com a mensagem saneada e truncada.
const fs = require('node:fs');
const path = require('node:path');

const FILE = /^operacoes-(\d{8})(?:-(\d{1,4}))?\.jsonl$/;
const OUTCOMES = ['sucesso', 'recusado', 'falha'];
const MAX_MESSAGE = 300;

function sanitizeMessage(message, secrets = []) {
  let text = String(message ?? '');
  for (const secret of secrets) {
    if (typeof secret === 'string' && secret.length >= 4) text = text.split(secret).join('[removido]');
  }
  text = text
    .replace(/Bearer\s+\S+/gi, 'Bearer [removido]')
    .replace(/(password|senha|token|secret|credential)\s*[=:]\s*\S+/gi, '$1=[removido]')
    .replace(/[\r\n\t]+/g, ' ');
  return text.length > MAX_MESSAGE ? `${text.slice(0, MAX_MESSAGE)}…` : text;
}

function createOpLog({ dir, retentionFiles = 14, maxBytes = 5 * 1024 * 1024, clock = Date, memoryLimit = 2000 } = {}) {
  const memory = [];
  let seq = 0;
  let current = null; // { name, size }

  if (dir) fs.mkdirSync(dir, { recursive: true });

  function files() {
    if (!dir) return [];
    return fs.readdirSync(dir)
      .map(name => ({ name, match: FILE.exec(name) }))
      .filter(entry => entry.match)
      .sort((a, b) => (a.match[1] === b.match[1]
        ? Number(a.match[2] || 0) - Number(b.match[2] || 0)
        : a.match[1].localeCompare(b.match[1])))
      .map(entry => entry.name);
  }

  function prune() {
    const all = files();
    for (const name of all.slice(0, Math.max(0, all.length - retentionFiles))) {
      fs.rmSync(path.join(dir, name), { force: true });
    }
  }

  function target(bytes) {
    const day = new Date(clock.now()).toISOString().slice(0, 10).replace(/-/g, '');
    if (!current || !current.name.startsWith(`operacoes-${day}`)) {
      const today = files().filter(name => name.startsWith(`operacoes-${day}`));
      const name = today.at(-1) || `operacoes-${day}.jsonl`;
      const exists = fs.existsSync(path.join(dir, name));
      current = { name, size: exists ? fs.statSync(path.join(dir, name)).size : 0, fresh: !exists };
    }
    if (current.size > 0 && current.size + bytes > maxBytes) {
      const suffix = Number(FILE.exec(current.name)[2] || 0) + 1;
      current = { name: `operacoes-${day}-${suffix}.jsonl`, size: 0, fresh: true };
    }
    return current;
  }

  function record(fields, secrets = []) {
    const ts = new Date(clock.now()).toISOString();
    seq = (seq + 1) % 1e6;
    const entry = {
      id: `${ts}#${String(seq).padStart(6, '0')}`,
      ts,
      action: fields.action || 'desconhecida',
      purpose: fields.purpose || null,
      route: fields.route || null,
      operationId: fields.operationId || null,
      correlationId: fields.correlationId || null,
      vm: fields.vm || null,
      uuid: fields.uuid || null,
      outcome: OUTCOMES.includes(fields.outcome) ? fields.outcome : 'falha',
      status: Number.isInteger(fields.status) ? fields.status : null,
      durationMs: Number.isFinite(fields.durationMs) ? Math.round(fields.durationMs) : null,
      state: fields.state || null,
      errorCode: fields.errorCode ?? null,
      message: fields.message ? sanitizeMessage(fields.message, secrets) : null
    };
    memory.push(entry);
    if (memory.length > memoryLimit) memory.shift();
    if (dir) {
      try {
        const line = `${JSON.stringify(entry)}\n`;
        const file = target(Buffer.byteLength(line));
        fs.appendFileSync(path.join(dir, file.name), line, { encoding: 'utf8', mode: 0o600 });
        file.size += Buffer.byteLength(line);
        // Retenção aplicada depois de criar um arquivo novo: ficam exatamente os N mais recentes.
        if (file.fresh) { file.fresh = false; prune(); }
      } catch (error) {
        console.error(new Date().toISOString(), 'falha ao gravar log operacional:', error.code || error.message);
      }
    }
    return entry;
  }

  function* newestFirst() {
    if (!dir) {
      for (let i = memory.length - 1; i >= 0; i -= 1) yield memory[i];
      return;
    }
    for (const name of files().reverse()) {
      let text;
      try { text = fs.readFileSync(path.join(dir, name), 'utf8'); } catch { continue; }
      const lines = text.split('\n');
      for (let i = lines.length - 1; i >= 0; i -= 1) {
        if (!lines[i]) continue;
        try { yield JSON.parse(lines[i]); } catch { /* linha incompleta */ }
      }
    }
  }

  // Mais recentes primeiro; cursor = id do último item da página anterior (ids crescem no tempo).
  function query({ operationId, vm, action, outcome, before, limit = 50 } = {}) {
    const max = Math.min(Math.max(Number(limit) || 50, 1), 200);
    const vmKey = vm ? String(vm).toLowerCase() : null;
    const entries = [];
    for (const entry of newestFirst()) {
      if (before && !(entry.id < before)) continue;
      if (operationId && entry.operationId !== operationId) continue;
      if (vmKey && entry.vm?.toLowerCase() !== vmKey && entry.uuid?.toLowerCase() !== vmKey) continue;
      if (action && entry.action !== action) continue;
      if (outcome && entry.outcome !== outcome) continue;
      entries.push(entry);
      if (entries.length > max) break;
    }
    const page = entries.slice(0, max);
    return { entries: page, nextBefore: entries.length > max ? page.at(-1).id : null };
  }

  return { record, query, files, prune };
}

module.exports = { createOpLog, sanitizeMessage, OUTCOMES };
