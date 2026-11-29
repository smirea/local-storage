import { createSubscriber } from "svelte/reactivity";
import { LocalStorage, type LocalStorageOptions } from "./storage.ts";

export interface StorageRef<V> {
  current: V;
}

export function storageRef<T extends object, K extends keyof T>(
  ls: LocalStorage<T>,
  key: K,
  defaultValue: T[K],
): StorageRef<T[K]>;
export function storageRef<T extends object, K extends keyof T>(
  ls: LocalStorage<T>,
  key: K,
): StorageRef<T[K] | undefined>;
export function storageRef<T extends object, K extends keyof T>(
  ls: LocalStorage<T>,
  key: K,
  defaultValue?: T[K],
): StorageRef<T[K] | undefined> {
  return storageRefImpl(ls, key, defaultValue);
}

function storageRefImpl<T extends object, K extends keyof T>(
  ls: LocalStorage<T>,
  key: K,
  defaultValue?: T[K],
): StorageRef<T[K] | undefined> {
  let subscribed = false;
  let cached: { value: T[K] | undefined } | null = null;

  const read = () => (defaultValue !== undefined ? ls.get(key, defaultValue) : ls.get(key));

  const subscribe = createSubscriber((update) => {
    subscribed = true;
    const stop = ls.onChange((diff) => {
      if (key in diff) {
        cached = null;
        update();
      }
    });
    return () => {
      subscribed = false;
      cached = null;
      stop();
    };
  });

  return {
    get current() {
      subscribe();
      if (subscribed) {
        cached ??= { value: read() };
        return cached.value;
      }
      return read();
    },
    set current(value: T[K] | undefined) {
      cached = null;
      if (value === undefined) ls.delete(key);
      else ls.set({ [key]: value } as Partial<T>);
    },
  };
}

/**
 * Wraps `ls` in a Svelte 5 reactive object where each property tracks and writes its own key.
 * Works directly in templates, `$derived`, `$effect`, and `bind:value={state.key}`.
 */
export function reactiveStorage<T extends object>(ls: LocalStorage<T>): T {
  const refs = new Map<PropertyKey, StorageRef<unknown>>();
  const refFor = (prop: PropertyKey) => {
    let ref = refs.get(prop);
    if (!ref) {
      ref = storageRef(ls, prop as keyof T);
      refs.set(prop, ref);
    }
    return ref;
  };

  return new Proxy({} as T, {
    get(_target, prop) {
      if (typeof prop === "symbol") return undefined;
      return refFor(prop).current;
    },
    set(_target, prop, value) {
      if (typeof prop === "symbol") return false;
      refFor(prop).current = value;
      return true;
    },
    deleteProperty(_target, prop) {
      if (typeof prop === "symbol") return false;
      ls.delete(prop as keyof T);
      return true;
    },
  });
}

/**
 * Creates a `LocalStorage` instance paired with Svelte 5 reactivity:
 * - `state`: reactive proxy (`state.darkMode`, `bind:checked={state.darkMode}`)
 * - `ref(key, default?)`: standalone `{ current }` reactive handle for one key
 */
export function createSvelteLocalStorage<T extends object>(options: LocalStorageOptions<T>) {
  const LS = new LocalStorage<T>(options);
  const state = reactiveStorage(LS);

  function ref<K extends keyof T>(key: K, defaultValue: T[K]): StorageRef<T[K]>;
  function ref<K extends keyof T>(key: K): StorageRef<T[K] | undefined>;
  function ref<K extends keyof T>(key: K, defaultValue?: T[K]): StorageRef<T[K] | undefined> {
    return storageRefImpl(LS, key, defaultValue);
  }

  return { LS, state, ref };
}
