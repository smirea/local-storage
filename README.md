# @stefan.inc/local-storage

Typed, namespaced `localStorage` with automatic `?DEBUG_ID=` tab isolation, graceful private-mode/quota fallback, cross-tab sync, and lightweight React and Svelte 5 bindings.

```sh
bun add @stefan.inc/local-storage
```

Ships TypeScript source with zero runtime dependencies. Consumers' `tsconfig.json` should enable `allowImportingTsExtensions`.

## Core

```ts
import { createLocalStorage, preserveDebugId } from "@stefan.inc/local-storage";

export const LS = createLocalStorage<{
  playerName: string;
  darkMode: boolean;
}>({
  namespace: "my-game",
  getDefaults: () => ({ playerName: "", darkMode: true }),
});

LS.get("darkMode"); // true
LS.set({ playerName: "Ada" });
LS.onChange((diff) => console.log("changed", diff));

// Namespaced Web Storage adapter (plugs straight into @stefan.inc/game-networking's createGameReporter)
const adapter = LS.storage();

// Carry ?DEBUG_ID= across internal links
const href = preserveDebugId("/room/KQXM");
```

- `?DEBUG_ID=` (or `?debug_id=`, including inside a relative `returnTo` query parameter) is read automatically and appended as `<namespace>-DEBUG_ID=<id>` so multiple tabs in one browser act as independent players. Pass `debugId: false` to disable, or a string to pin a specific id.
- If `localStorage` is unavailable, disabled, or throws on write (private mode, quota), values fall back to an in-memory map for the life of the tab.

## React

```ts
import { createReactLocalStorage } from "@stefan.inc/local-storage/react";

export const { LS, useLocalStorage } = createReactLocalStorage<{
  darkMode: boolean;
  playerName: string;
}>({
  namespace: "my-game",
  getDefaults: () => ({ darkMode: false, playerName: "" }),
});

// Inside a component:
const [darkMode, setDarkMode] = useLocalStorage("darkMode", false);
```

You can also bind an existing `LocalStorage` instance with `useStorageValue(LS, "darkMode", false)`.

## Svelte 5

```ts
import { createSvelteLocalStorage } from "@stefan.inc/local-storage/svelte";

export const { LS, state, ref } = createSvelteLocalStorage<{
  darkMode: boolean;
  playerName: string;
}>({
  namespace: "my-game",
  getDefaults: () => ({ darkMode: true, playerName: "" }),
});
```

```svelte
<input type="checkbox" bind:checked={state.darkMode} />
```

- `state` is a reactive proxy powered by Svelte 5's `createSubscriber` (`svelte/reactivity`): each property tracks only its own key and writes through to `LS`.
- `ref("darkMode")` (or `storageRef(LS, "darkMode")`) gives a standalone `{ current }` reactive handle for a single key.
- Pure `.ts` — requires no `.svelte.ts` compilation inside `node_modules`.
