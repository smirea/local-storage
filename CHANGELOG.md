# @stefan.inc/local-storage

## 0.1.1

### Patch Changes

- c70250e: Internal cleanup: `reset` and `clearAll` share one restore-defaults step. No API change.

## 0.1.0

### Minor Changes

- e979285: Initial release: typed namespaced `LocalStorage` with automatic `?DEBUG_ID=` tab isolation, in-memory fallback, cross-tab sync, namespaced Web Storage adapter (`storage()`), and React (`@stefan.inc/local-storage/react`) + Svelte 5 (`@stefan.inc/local-storage/svelte`) bindings.
