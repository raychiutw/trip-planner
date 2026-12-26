export type OfflineLock = <T>(name: string, fn: () => Promise<T>) => Promise<T>;

export function createInProcessLock(): OfflineLock {
  const tails = new Map<string, Promise<unknown>>();
  return (name, fn) => {
    const run = (tails.get(name) ?? Promise.resolve()).then(fn, fn);
    const tail = run.catch(() => undefined);
    tails.set(name, tail);
    void tail.then(() => { if (tails.get(name) === tail) tails.delete(name); });
    return run;
  };
}

export function browserLock(): OfflineLock {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
  if (!locks) return createInProcessLock();
  return (name, fn) => locks.request(name, fn);
}
