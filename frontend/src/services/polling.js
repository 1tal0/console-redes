const CYCLE = 5000;

export function startPolling(fetchData, accept, reportError, setStale, clock = globalThis) {
  const controller = new AbortController();
  let pending = false;
  let deadline;
  function armDeadline() {
    clock.clearTimeout(deadline);
    deadline = clock.setTimeout(() => setStale(true), 3 * CYCLE);
  }
  async function collect() {
    if (pending) return;
    pending = true;
    try {
      const result = await fetchData(controller.signal);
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
