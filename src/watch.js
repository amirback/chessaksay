// At most one in-flight read per stream. Never let a response from an old
// tab lifecycle update the current page after reconnect or visibility change.
export function watchVisible(read, onError) {
  let timer,
    active,
    closed = false,
    errors = 0;
  async function next() {
    if (closed || document.hidden) return;
    const controller = new AbortController();
    active = controller;
    const kill = setTimeout(() => controller.abort(), 8500);
    try {
      await read(controller.signal);
      if (active === controller) errors = 0;
    } catch (e) {
      if (active === controller && !closed) {
        errors++;
        if (!controller.signal.aborted && errors === 1) onError?.(e);
      }
    } finally {
      clearTimeout(kill);
      if (!closed && active === controller)
        timer = setTimeout(
          next,
          errors ? Math.min(5000, 250 * 2 ** Math.min(5, errors - 1)) : 0,
        );
    }
  }
  function reset() {
    active?.abort();
    active = null;
    clearTimeout(timer);
    if (!closed) next();
  }
  document.addEventListener("visibilitychange", reset);
  window.addEventListener("online", reset);
  next();
  return () => {
    closed = true;
    reset();
    document.removeEventListener("visibilitychange", reset);
    window.removeEventListener("online", reset);
  };
}
