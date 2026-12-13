// Remove segredos antes de gravar diferenças na auditoria (seção 7.3, p.5).
const SENSITIVE = /pass(word)?|senha|secret|token|private|chave|credential|credencial|authorization|cookie|body|corpo|text|html|attachments?/i;
const MAX_STRING = 300;

function sanitize(value, depth = 0) {
  if (value == null || typeof value === 'number' || typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    if (/BEGIN [A-Z ]*PRIVATE KEY|^eyJ[\w-]{10,}\./.test(value)) return '[removido]';
    return value.length > MAX_STRING ? `${value.slice(0, MAX_STRING)}…` : value;
  }
  if (depth > 5) return '[profundidade]';
  if (Array.isArray(value)) return value.slice(0, 50).map(item => sanitize(item, depth + 1));
  if (typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) =>
      [key, SENSITIVE.test(key) ? '[removido]' : sanitize(item, depth + 1)]));
  }
  return String(value);
}

function sanitizedDiff(before, after) {
  if (before === undefined && after === undefined) return null;
  return JSON.stringify({ antes: sanitize(before ?? null), depois: sanitize(after ?? null) });
}

module.exports = { sanitize, sanitizedDiff };
