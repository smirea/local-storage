# What this is

`@stefan.inc/local-storage`: typed, namespaced browser storage with automatic `?DEBUG_ID=` tab isolation, in-memory fallback when `localStorage` is unavailable or throws, cross-tab sync, and React + Svelte 5 bindings.

- Zero runtime dependencies. Ships TypeScript source with no build step.
- `src/debug-id.ts`: URL/search `?DEBUG_ID=` / `?debug_id=` extraction (including relative `returnTo`), `preserveDebugId`, and `debugNamespace`.
- `src/storage.ts`: `LocalStorage` class, `createLocalStorage`, and `.storage()` (namespaced Web `Storage` adapter for libraries like `@stefan.inc/game-networking`).
- `src/react.ts`: `@stefan.inc/local-storage/react` (`useStorageValue`, `createReactLocalStorage`).
- `src/svelte.ts`: `@stefan.inc/local-storage/svelte` (`storageRef`, `reactiveStorage`, `createSvelteLocalStorage`, built on Svelte 5's `createSubscriber` from `svelte/reactivity` so it is pure `.ts`).

# Checks and releases

- `bun run lint:ci`, `bun run typecheck` (includes strict `tsconfig.consumer.json` over all three entry points), `bun run test`, and `bun run package`.
- Tests follow the `tests` skill: logic and contract rules only, in-process in milliseconds.
- Changesets drive npm releases on push to `master` via `.github/workflows/release.yml` (trusted publishing).
