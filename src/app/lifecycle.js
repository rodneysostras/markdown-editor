const cleanups = [];

export function listen(target, type, handler, options) {
  target.addEventListener(type, handler, options);
  cleanups.push(() => target.removeEventListener(type, handler, options));
}

export function onCleanup(fn) {
  cleanups.push(fn);
}

export function runCleanups() {
  const pending = cleanups.splice(0).reverse();
  for (const cleanup of pending) cleanup();
}
