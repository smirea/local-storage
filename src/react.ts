import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { LocalStorage, type LocalStorageOptions } from "./storage.ts";

export function useStorageValue<T extends object, K extends keyof T>(
  ls: LocalStorage<T>,
  key: K,
  defaultValue: T[K],
): readonly [T[K], Dispatch<SetStateAction<T[K]>>];
export function useStorageValue<T extends object, K extends keyof T>(
  ls: LocalStorage<T>,
  key: K,
): readonly [T[K] | undefined, Dispatch<SetStateAction<T[K] | undefined>>];
export function useStorageValue<T extends object, K extends keyof T>(
  ls: LocalStorage<T>,
  key: K,
  defaultValue?: T[K],
): readonly [T[K] | undefined, Dispatch<SetStateAction<T[K] | undefined>>] {
  return useStorageValueImpl(ls, key, defaultValue);
}

function useStorageValueImpl<T extends object, K extends keyof T>(
  ls: LocalStorage<T>,
  key: K,
  defaultValue?: T[K],
): readonly [T[K] | undefined, Dispatch<SetStateAction<T[K] | undefined>>] {
  const read = useCallback(
    () => (defaultValue !== undefined ? ls.get(key, defaultValue) : ls.get(key)),
    [ls, key, defaultValue],
  );
  const [value, setValue] = useState<T[K] | undefined>(read);

  useEffect(() => {
    setValue(read());
  }, [read]);

  useEffect(() => {
    return ls.onChange((diff) => {
      if (key in diff) setValue(read());
    });
  }, [ls, key, read]);

  const setStoredValue: Dispatch<SetStateAction<T[K] | undefined>> = useCallback(
    (next) => {
      const current = read();
      const resolved =
        typeof next === "function"
          ? (next as (prev: T[K] | undefined) => T[K] | undefined)(current)
          : next;
      ls.set({ [key]: resolved } as Partial<T>);
      setValue(resolved);
    },
    [ls, key, read],
  );

  return [value, setStoredValue] as const;
}

/** Creates a `LocalStorage` instance paired with a typed `useLocalStorage` hook bound to it. */
export function createReactLocalStorage<T extends object>(options: LocalStorageOptions<T>) {
  const LS = new LocalStorage<T>(options);

  function useLocalStorage<K extends keyof T>(
    key: K,
    defaultValue: T[K],
  ): readonly [T[K], Dispatch<SetStateAction<T[K]>>];
  function useLocalStorage<K extends keyof T>(
    key: K,
  ): readonly [T[K] | undefined, Dispatch<SetStateAction<T[K] | undefined>>];
  function useLocalStorage<K extends keyof T>(
    key: K,
    defaultValue?: T[K],
  ): readonly [T[K] | undefined, Dispatch<SetStateAction<T[K] | undefined>>] {
    return useStorageValueImpl(LS, key, defaultValue);
  }

  return { LS, useLocalStorage };
}
