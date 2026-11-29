import { describe, expect, test } from "bun:test";
import {
  LocalStorage,
  createLocalStorage,
  debugIdFromSearch,
  debugIdFromUrl,
  debugNamespace,
  hasDebugId,
  preserveDebugId,
  type StorageAdapter,
  type StorageLike,
} from "./index.ts";
import { reactiveStorage, storageRef } from "./svelte.ts";

function memoryStore(): StorageAdapter & {
  length: number;
  key(index: number): string | null;
  map: Map<string, string>;
} {
  const map = new Map<string, string>();
  return {
    map,
    get length() {
      return map.size;
    },
    key: (index) => [...map.keys()][index] ?? null,
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  };
}

describe("debug ids", () => {
  test("extracts DEBUG_ID, debug_id, and relative returnTo params while ignoring external returnTo", () => {
    expect(debugIdFromSearch("?DEBUG_ID=1")).toBe("1");
    expect(debugIdFromSearch("?debug_id=alpha")).toBe("alpha");
    expect(debugIdFromSearch("?returnTo=%2Froom%2FKQXM%3FDEBUG_ID%3D2")).toBe("2");
    expect(debugIdFromSearch("?returnTo=https%3A%2F%2Fevil.test%2F%3FDEBUG_ID%3D3")).toBeNull();
    expect(debugIdFromSearch("?returnTo=%2F%2Fevil.test%2F%3FDEBUG_ID%3D3")).toBeNull();
    expect(debugIdFromUrl(new URL("http://app.localhost/room?debug_id=7"))).toBe("7");
    expect(hasDebugId(new URL("http://app.localhost/room?DEBUG_ID=7"))).toBe(true);
    expect(hasDebugId(new URL("http://app.localhost/room"))).toBe(false);
  });

  test("preserveDebugId carries DEBUG_ID onto relative and absolute URLs without clobbering params or hash", () => {
    expect(preserveDebugId("/room/KQXM", "2")).toBe("/room/KQXM?DEBUG_ID=2");
    expect(preserveDebugId("/room/KQXM?tab=1#top", "2")).toBe("/room/KQXM?tab=1&DEBUG_ID=2#top");
    expect(preserveDebugId("/room/KQXM?debug_id=9", "2")).toBe("/room/KQXM?debug_id=9");
    expect(preserveDebugId("https://example.com/a?x=1", "2")).toBe(
      "https://example.com/a?x=1&DEBUG_ID=2",
    );
    expect(preserveDebugId("/room/KQXM", null)).toBe("/room/KQXM");
    expect(debugNamespace("hanabi", "2")).toBe("hanabi-DEBUG_ID=2");
    expect(debugNamespace("hanabi", null)).toBe("hanabi");
  });
});

describe("LocalStorage", () => {
  test("namespaces keys with active debugId and keeps separate debug ids isolated", () => {
    const store = memoryStore();
    const p1 = createLocalStorage<{ name: string }>({
      namespace: "hanabi",
      debugId: "1",
      store,
      getDefaults: () => ({ name: "P1" }),
    });
    const p2 = createLocalStorage<{ name: string }>({
      namespace: "hanabi",
      debugId: "2",
      store,
      getDefaults: () => ({ name: "P2" }),
    });

    expect(p1.prefix).toBe("hanabi-DEBUG_ID=1:");
    expect(p2.prefix).toBe("hanabi-DEBUG_ID=2:");
    p1.set({ name: "Alice" });
    expect(p1.get("name")).toBe("Alice");
    expect(p2.get("name")).toBe("P2");
  });

  test("defaults fill missing keys without overwriting stored values, and corrupted JSON falls back cleanly", () => {
    const store = memoryStore();
    store.setItem("app:name", JSON.stringify("Saved"));
    store.setItem("app:count", "{broken-json");

    const ls = createLocalStorage<{ name: string; count: number; theme: string }>({
      namespace: "app",
      debugId: false,
      store,
      getDefaults: () => ({ name: "Default", count: 3, theme: "dark" }),
    });

    expect(ls.get("name")).toBe("Saved");
    expect(ls.get("count")).toBe(3);
    expect(ls.get("theme")).toBe("dark");
  });

  test("writes and deletions fall back to memory when the backing store throws", () => {
    const store = memoryStore();
    store.setItem("app:token", JSON.stringify("old"));
    let broken = false;
    const flaky: StorageLike = {
      get length() {
        return store.length;
      },
      key: (i) => store.key!(i),
      getItem: (k) => store.getItem!(k),
      setItem: (k, v) => {
        if (broken) throw new Error("QuotaExceededError");
        store.setItem!(k, v);
      },
      removeItem: (k) => {
        if (broken) throw new Error("SecurityError");
        store.removeItem!(k);
      },
    };

    const ls = new LocalStorage<{ token: string | null }>({
      namespace: "app",
      debugId: false,
      store: flaky,
    });
    broken = true;

    ls.set({ token: "in-memory" });
    expect(ls.get("token")).toBe("in-memory");

    ls.delete("token");
    expect(ls.get("token")).toBeUndefined();
  });

  test("reset clears every key in the namespace, restores defaults, and notifies onChange", () => {
    const store = memoryStore();
    store.setItem("other:keep", JSON.stringify(true));
    const ls = createLocalStorage<{ dark: boolean; extra?: string }>({
      namespace: "app",
      debugId: false,
      store,
      getDefaults: () => ({ dark: true }),
    });
    ls.set({ dark: false, extra: "temp" });

    const diffs: Partial<{ dark: boolean; extra?: string }>[] = [];
    ls.onChange((diff) => diffs.push(diff));
    ls.reset();

    expect(ls.get("dark")).toBe(true);
    expect(ls.get("extra")).toBeUndefined();
    expect(store.getItem("other:keep")).toBe("true");
    expect(diffs).toEqual([{ dark: true, extra: undefined }]);
  });

  test("storage() exposes a namespaced Web Storage adapter on the same prefix", () => {
    const store = memoryStore();
    const ls = createLocalStorage<Record<string, unknown>>({
      namespace: "hanabi",
      debugId: "3",
      store,
    });
    const raw = ls.storage();
    raw.setItem("reports", '{"pending":[]}');

    expect(store.getItem("hanabi-DEBUG_ID=3:reports")).toBe('{"pending":[]}');
    expect(raw.getItem("reports")).toBe('{"pending":[]}');
    raw.removeItem("reports");
    expect(raw.getItem("reports")).toBeNull();
  });

  test("Svelte reactiveStorage and storageRef read and write through LocalStorage", () => {
    const store = memoryStore();
    const ls = createLocalStorage<{ dark: boolean; name: string }>({
      namespace: "app",
      debugId: false,
      store,
      getDefaults: () => ({ dark: true, name: "Ada" }),
    });
    const state = reactiveStorage(ls);
    const darkRef = storageRef(ls, "dark", true);

    expect(state.dark).toBe(true);
    expect(darkRef.current).toBe(true);

    state.dark = false;
    expect(ls.get("dark")).toBe(false);
    expect(darkRef.current).toBe(false);

    darkRef.current = true;
    expect(state.dark).toBe(true);

    ls.set({ name: "Grace" });
    expect(state.name).toBe("Grace");
  });
});
