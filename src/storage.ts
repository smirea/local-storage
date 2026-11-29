import { debugIdFromSearch, debugNamespace } from "./debug-id.ts";

export type StorageAdapter = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

export type StorageLike = {
  getItem?: (key: string) => string | null;
  setItem?: (key: string, value: string) => void;
  removeItem?: (key: string) => void;
  key?: (index: number) => string | null;
  length?: number;
  [key: string]: unknown;
};

export type LocalStorageOptions<T extends object> = {
  /** Base key prefix. When `debugId` resolves to a string, `-DEBUG_ID=<id>` is appended. */
  namespace: string;
  /**
   * Isolate storage per tab using `?DEBUG_ID=` / `?debug_id=` (or `returnTo`).
   * - `true` (default): read from `location.search`.
   * - `false` or `null`: do not append a debug id.
   * - `string`: use this explicit debug id.
   */
  debugId?: boolean | string | null;
  getDefaults?: () => Partial<T>;
  store?: StorageLike;
};

function createMemoryStore(): StorageLike {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    key(index: number) {
      return [...values.keys()][index] ?? null;
    },
    getItem(key: string) {
      return values.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      values.set(key, value);
    },
    removeItem(key: string) {
      values.delete(key);
    },
  };
}

function browserLocalStorage(): StorageLike | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function resolveDebugId(option: LocalStorageOptions<object>["debugId"]): string | null {
  if (option === false || option === null) return null;
  if (typeof option === "string") return option.trim() || null;
  return debugIdFromSearch();
}

export class LocalStorage<T extends object = Record<string, unknown>> {
  readonly debugId: string | null;
  readonly namespace: string;
  readonly prefix: string;

  private readonly getDefaults: () => Partial<T>;
  private readonly store: StorageLike;
  // Keeps writes alive for the tab when the browser refuses storage (private windows, quota, disabled site data).
  private readonly fallback = new Map<string, string | null>();
  private readonly listeners = new Set<(diff: Partial<T>) => void>();
  private readonly detachStorageEvent: (() => void) | null;
  private eventsEnabled = false;

  constructor(options: LocalStorageOptions<T>) {
    if (typeof options.namespace !== "string" || !options.namespace.trim()) {
      throw new TypeError("namespace must be a non-empty string");
    }
    this.debugId = resolveDebugId(options.debugId);
    this.namespace = debugNamespace(options.namespace, this.debugId);
    this.prefix = `${this.namespace}:`;
    this.getDefaults = options.getDefaults ?? (() => ({}));

    const native = options.store === undefined ? browserLocalStorage() : null;
    this.store = options.store ?? native ?? createMemoryStore();

    this.set({
      ...this.getDefaults(),
      ...this.getAll({ defaults: false }),
    });
    this.eventsEnabled = true;

    if (
      native !== null &&
      this.store === native &&
      typeof globalThis.addEventListener === "function" &&
      typeof globalThis.removeEventListener === "function"
    ) {
      const onStorage = (event: StorageEvent) => {
        if (event.storageArea && event.storageArea !== native) return;
        if (event.key === null) {
          this.fallback.clear();
          const diff: Partial<T> = {};
          for (const key of Object.keys(this.getDefaults()) as (keyof T)[]) {
            diff[key] = this.get(key);
          }
          this.triggerChange(diff);
          return;
        }
        if (!event.key.startsWith(this.prefix)) return;
        this.fallback.delete(event.key);
        const key = event.key.slice(this.prefix.length) as keyof T;
        this.triggerChange({ [key]: this.get(key) } as Partial<T>);
      };
      globalThis.addEventListener("storage", onStorage);
      this.detachStorageEvent = () => globalThis.removeEventListener("storage", onStorage);
    } else {
      this.detachStorageEvent = null;
    }
  }

  private keyName(key: PropertyKey): string {
    return `${this.prefix}${String(key)}`;
  }

  private readRaw(fullKey: string): string | null {
    if (this.fallback.has(fullKey)) return this.fallback.get(fullKey) ?? null;
    try {
      const value =
        typeof this.store.getItem === "function"
          ? this.store.getItem(fullKey)
          : this.store[fullKey];
      return typeof value === "string" ? value : null;
    } catch {
      return null;
    }
  }

  private writeRaw(fullKey: string, encoded: string): void {
    try {
      if (typeof this.store.setItem === "function") {
        this.store.setItem(fullKey, encoded);
      } else {
        this.store[fullKey] = encoded;
      }
      this.fallback.delete(fullKey);
    } catch {
      this.fallback.set(fullKey, encoded);
    }
  }

  private removeRaw(fullKey: string): void {
    this.fallback.set(fullKey, null);
    try {
      if (typeof this.store.removeItem === "function") {
        this.store.removeItem(fullKey);
      } else {
        delete this.store[fullKey];
      }
      this.fallback.delete(fullKey);
    } catch {
      // Keep the tombstone in `fallback` so reads still see the deletion.
    }
  }

  private allStoreKeys(): string[] {
    const keys = new Set<string>();
    try {
      if (typeof this.store.key === "function" && typeof this.store.length === "number") {
        for (let i = 0; i < this.store.length; i += 1) {
          const key = this.store.key(i);
          if (key !== null) keys.add(key);
        }
      } else {
        for (const key of Object.keys(this.store)) keys.add(key);
      }
    } catch {
      // Ignore backing enumeration errors; fallback keys are merged below.
    }
    for (const [key, value] of this.fallback) {
      if (value === null) keys.delete(key);
      else keys.add(key);
    }
    return [...keys];
  }

  private ownKeys(): (keyof T)[] {
    return this.allStoreKeys()
      .filter((key) => key.startsWith(this.prefix))
      .map((key) => key.slice(this.prefix.length) as keyof T);
  }

  getAll({ defaults = true } = {}): T {
    const result: Partial<T> = defaults ? { ...this.getDefaults() } : {};
    for (const key of this.ownKeys()) {
      const value = this.get(key);
      if (value !== undefined) result[key] = value;
    }
    return result as T;
  }

  get<K extends keyof T>(key: K, defaultValue: T[K]): T[K];
  get<K extends keyof T>(key: K): T[K] | undefined;
  get<K extends keyof T>(key: K, defaultValue?: T[K]): T[K] | undefined {
    const fullKey = this.keyName(key);
    const raw = this.readRaw(fullKey);
    if (raw !== null) {
      try {
        return JSON.parse(raw) as T[K];
      } catch {
        this.removeRaw(fullKey);
      }
    }
    return defaultValue !== undefined ? defaultValue : this.getDefaults()[key];
  }

  set(diff: Partial<T>): void {
    for (const [key, value] of Object.entries(diff) as Array<[keyof T, T[keyof T] | undefined]>) {
      const fullKey = this.keyName(key);
      if (value !== undefined) {
        this.writeRaw(fullKey, JSON.stringify(value));
      } else {
        this.removeRaw(fullKey);
      }
    }
    this.triggerChange(diff);
  }

  delete<K extends keyof T>(key: K): void {
    this.removeRaw(this.keyName(key));
    this.triggerChange({ [key]: undefined } as Partial<T>);
  }

  reset(): void {
    const previous = this.ownKeys();
    for (const key of previous) this.removeRaw(this.keyName(key));
    const defaults = this.getDefaults();
    const diff: Partial<T> = {};
    for (const key of previous) diff[key] = undefined;
    for (const [key, value] of Object.entries(defaults) as Array<[keyof T, T[keyof T] | undefined]>) {
      if (value !== undefined) {
        this.writeRaw(this.keyName(key), JSON.stringify(value));
        diff[key] = value;
      }
    }
    this.triggerChange(diff);
  }

  clearAll(): void {
    const previous = this.ownKeys();
    for (const key of this.allStoreKeys()) this.removeRaw(key);
    const defaults = this.getDefaults();
    const diff: Partial<T> = {};
    for (const key of previous) diff[key] = undefined;
    for (const [key, value] of Object.entries(defaults) as Array<[keyof T, T[keyof T] | undefined]>) {
      if (value !== undefined) {
        this.writeRaw(this.keyName(key), JSON.stringify(value));
        diff[key] = value;
      }
    }
    this.triggerChange(diff);
  }

  onChange(callback: (diff: Partial<T>) => void): () => void {
    this.listeners.add(callback);
    return () => void this.listeners.delete(callback);
  }

  /**
   * Returns a Web `Storage`-shaped adapter prefixed with this instance's namespace (including any active `DEBUG_ID`),
   * with the same in-memory fallback. Plugs directly into helpers like `@stefan.inc/game-networking`'s
   * `createGameReporter({ storage: LS.storage() })`.
   */
  storage(): StorageAdapter {
    return {
      getItem: (key) => this.readRaw(this.keyName(key)),
      setItem: (key, value) => this.writeRaw(this.keyName(key), value),
      removeItem: (key) => this.removeRaw(this.keyName(key)),
    };
  }

  dispose(): void {
    this.detachStorageEvent?.();
    this.listeners.clear();
  }

  private triggerChange(diff: Partial<T>): void {
    if (!this.eventsEnabled) return;
    for (const callback of this.listeners) callback(diff);
  }
}

export function createLocalStorage<T extends object>(
  options: LocalStorageOptions<T>,
): LocalStorage<T> {
  return new LocalStorage<T>(options);
}
