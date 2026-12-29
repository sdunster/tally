/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import babel from "@rolldown/plugin-babel";
import relay from "vite-plugin-relay";
import tailwindcss from "@tailwindcss/vite";

process.env.VITE_CLIENT_VERSION ??= "dev";

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    relay,
    react(),
    babel({ presets: [reactCompilerPreset()] }),
    tailwindcss(),
  ],
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: ["./setupTests.ts"],
    testTimeout: 15_000,
  },
  server: {
    forwardConsole: true,
  },
});
