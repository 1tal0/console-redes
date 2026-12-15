const CYCLE = 5000;

// Marca as repetições automáticas (não a primeira carga) para que o backend não as grave na auditoria quando bem-
// sucedidas (seção 7.3: auditar ações iniciadas por usuários). Recusas e falhas continuam registradas.
export const POLLING_HEADERS = Object.freeze({ 'X-Console-Polling': '1' });

export function startPolling(fetchData, accept, reportError, setStale, clock = globalThis) {
  const controller = new AbortController();
  let pending = false;
  let deadline;
  function armDeadline() {
    clock.clearTimeout(deadline);
    deadline = clock.setTimeout(() => setStale(true), 3 * CYCLE);
  }
  let automatic = false;
  async function collect() {
    if (pending) return;
    pending = true;
    const headers = automatic ? POLLING_HEADERS : {};
    automatic = true;
    try {
      const result = await fetchData(controller.signal, headers);
      if (!controller.signal.aborted) {
        accept(result);
        setStale(false);
        armDeadline();
      }
    } catch (err) {
      if (!controller.signal.aborted) reportError(err);
    } finally {
      pending = false;
    }
  }
  armDeadline();
  void collect();
  const timer = clock.setInterval(collect, CYCLE);
  return () => {
    controller.abort();
    clock.clearTimeout(deadline);
    clock.clearInterval(timer);
  };
}
