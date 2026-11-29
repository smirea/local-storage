export const DEBUG_ID_PARAM = "DEBUG_ID";
export const DEBUG_ID_PARAMS = ["DEBUG_ID", "debug_id"] as const;

const DUMMY_ORIGIN = "http://local.invalid";

function readDebugId(params: URLSearchParams, depth = 0): string | null {
  for (const name of DEBUG_ID_PARAMS) {
    const value = params.get(name)?.trim();
    if (value) return value;
  }
  if (depth > 0) return null;

  const returnTo = params.get("returnTo");
  if (!returnTo || !returnTo.startsWith("/") || returnTo.startsWith("//")) return null;

  try {
    return readDebugId(new URL(returnTo, DUMMY_ORIGIN).searchParams, depth + 1);
  } catch {
    return null;
  }
}

/** Extracts `?DEBUG_ID=` or `?debug_id=` from `url`, falling back to a relative `returnTo` query parameter. */
export function debugIdFromUrl(url: URL): string | null {
  return readDebugId(url.searchParams);
}

/** Extracts `?DEBUG_ID=` or `?debug_id=` from a query string (defaults to `location.search` in a browser). */
export function debugIdFromSearch(search?: string): string | null {
  const raw =
    search ?? (typeof globalThis.location !== "undefined" ? globalThis.location.search : "");
  return raw ? readDebugId(new URLSearchParams(raw)) : null;
}

/** Whether `url` directly carries a `DEBUG_ID` or `debug_id` query parameter. */
export function hasDebugId(url: URL): boolean {
  return DEBUG_ID_PARAMS.some((name) => url.searchParams.has(name));
}

/** Appends `?DEBUG_ID=<id>` to `path` (preserving existing query params and hash) so navigation keeps the same tab identity. */
export function preserveDebugId(path: string, id?: string | null): string {
  const resolved = id === undefined ? debugIdFromSearch() : id;
  if (!resolved) return path;

  const absolute = /^https?:\/\//i.test(path);
  const url = new URL(path, DUMMY_ORIGIN);
  if (!hasDebugId(url)) url.searchParams.set(DEBUG_ID_PARAM, resolved);
  return absolute ? url.href : `${url.pathname}${url.search}${url.hash}`;
}

/** Appends `-DEBUG_ID=<id>` to `base` when a debug id is active, otherwise returns `base`. */
export function debugNamespace(base: string, id?: string | null): string {
  const resolved = id === undefined ? debugIdFromSearch() : id;
  return resolved ? `${base}-DEBUG_ID=${resolved}` : base;
}
