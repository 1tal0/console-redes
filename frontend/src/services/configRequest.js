import api from './api';

// Keep the same key when the browser loses the response, including after a page reload.
export async function configRequest(options) {
  const storageKey = 'console_n2_request:' + JSON.stringify([
    JSON.parse(localStorage.getItem('console_n2_user') || 'null')?.id, options.method, options.url, options.data
  ]);
  let key = sessionStorage.getItem(storageKey);
  if (!key) {
    key = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
    sessionStorage.setItem(storageKey, key);
  }
  try {
    const result = await api.request({ ...options, headers: { 'Idempotency-Key': key } });
    sessionStorage.removeItem(storageKey);
    return result;
  } catch (err) {
    const status = err.response?.status;
    if (status < 500 && (status !== 409 || !/pendente|andamento|registrada\. Atualize/.test(err.response.data?.error || ''))) sessionStorage.removeItem(storageKey);
    throw err;
  }
}
