export type Listener = () => void;

/**
 * Minimal external store. Compatible with React's `useSyncExternalStore`.
 * Updates are synchronous; listeners are notified once per `set` call.
 */
export class Store<S> {
  private state: S;
  private listeners = new Set<Listener>();

  constructor(initial: S) {
    this.state = initial;
  }

  get = (): S => this.state;

  set = (update: Partial<S> | ((s: S) => Partial<S>)): void => {
    const patch = typeof update === 'function' ? update(this.state) : update;
    let changed = false;
    for (const key in patch) {
      if (!Object.is(patch[key], this.state[key as keyof S])) {
        changed = true;
        break;
      }
    }
    if (!changed) return;
    this.state = { ...this.state, ...patch };
    this.emit();
  };

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  emit(): void {
    for (const l of this.listeners) l();
  }
}

/**
 * Memoizes a function on the identity of its inputs (like a selector).
 * Only the last result is cached, which is what derived pipelines need.
 */
export function memo<A extends readonly unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  let lastArgs: A | null = null;
  let lastResult: R;
  return (...args: A) => {
    if (lastArgs && lastArgs.length === args.length && lastArgs.every((a, i) => Object.is(a, args[i]))) {
      return lastResult;
    }
    lastResult = fn(...args);
    lastArgs = args;
    return lastResult;
  };
}
