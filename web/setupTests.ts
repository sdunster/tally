// Registers toBeInTheDocument and friends for every test file. Without it each
// file has to import it itself, and one that forgets fails with the unhelpful
// "Invalid Chai property: toBeInTheDocument" rather than anything pointing at
// the missing import.
import "@testing-library/jest-dom/vitest";
import { configure } from "@testing-library/react";
import { vi } from "vitest";

// How long `findBy…` and `waitFor` keep looking. The default of 1s is too close to what a
// passing test can need on a busy machine. Only a failing test waits this long. Keep it
// below `testTimeout` (vite.config.ts), or the test is cut off before it can say what it
// was looking for.
configure({ asyncUtilTimeout: 5_000 });

// jsdom doesn't reliably provide a working `localStorage` under recent Node
// versions (Node's own experimental global `localStorage` shadows it and
// throws without a `--localstorage-file` flag) — swap in a plain in-memory
// implementation so `lib/session.ts` works the same in tests as in a real
// browser.
const localStorageMock = (() => {
  let store: Record<string, string> = {};
  return {
    getItem: (key: string) => store[key] ?? null,
    setItem: (key: string, value: string) => {
      store[key] = String(value);
    },
    removeItem: (key: string) => {
      delete store[key];
    },
    clear: () => {
      store = {};
    },
    key: (index: number) => Object.keys(store)[index] ?? null,
    get length() {
      return Object.keys(store).length;
    },
  };
})();

vi.stubGlobal("localStorage", localStorageMock);
