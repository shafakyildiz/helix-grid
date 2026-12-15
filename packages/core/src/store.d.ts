export type Listener = () => void;
/**
 * Minimal external store. Compatible with React's `useSyncExternalStore`.
 * Updates are synchronous; listeners are notified once per `set` call.
 */
export declare class Store<S> {
    private state;
    private listeners;
    constructor(initial: S);
    get: () => S;
    set: (update: Partial<S> | ((s: S) => Partial<S>)) => void;
    subscribe: (listener: Listener) => (() => void);
    emit(): void;
}
/**
 * Memoizes a function on the identity of its inputs (like a selector).
 * Only the last result is cached, which is what derived pipelines need.
 */
export declare function memo<A extends readonly unknown[], R>(fn: (...args: A) => R): (...args: A) => R;
//# sourceMappingURL=store.d.ts.map