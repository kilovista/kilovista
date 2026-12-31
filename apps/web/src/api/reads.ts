// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

type Pending<T> = {
  controller: AbortController;
  promise: Promise<T>;
  subscribers: number;
};

export function deadline(signal?: AbortSignal, ms = 15000) {
  const timeout = AbortSignal.timeout(ms);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

// A cancelled subscriber must not interrupt another component's read of the same plan.
export function cachedReads<T extends object>(
  load: (key: string, signal: AbortSignal) => Promise<T>,
  pinned?: string,
) {
  const values = new Map<string, T>();
  const pending = new Map<string, Pending<T>>();
  function start(key: string) {
    const controller = new AbortController();
    const promise = load(key, controller.signal)
      .then((value) => {
        controller.signal.throwIfAborted();
        values.set(key, value);
        if (values.size > 32) {
          for (const oldest of values.keys()) {
            if (oldest !== pinned) {
              values.delete(oldest);
              break;
            }
          }
        }
        return value;
      })
      .finally(() => {
        if (pending.get(key)?.controller === controller) {
          pending.delete(key);
        }
      });
    const entry = { controller, promise, subscribers: 0 };
    pending.set(key, entry);
    return entry;
  }

  async function read(key: string, signal?: AbortSignal) {
    signal?.throwIfAborted();
    const hit = values.get(key);
    if (hit) {
      values.delete(key);
      values.set(key, hit);
      return hit;
    }
    const entry = pending.get(key) ?? start(key);
    entry.subscribers++;
    const leave = () => {
      entry.subscribers--;
      if (!entry.subscribers && pending.get(key) === entry) {
        pending.delete(key);
        entry.controller.abort();
      }
    };
    signal?.addEventListener('abort', leave, { once: true });
    try {
      const value = await entry.promise;
      signal?.throwIfAborted();
      return value;
    } finally {
      signal?.removeEventListener('abort', leave);
      if (!signal?.aborted) {
        leave();
      }
    }
  }

  return { read, cached: (key: string) => values.get(key) };
}
