import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

process.env.VITE_CLIENT_VERSION ??= "dev";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
});
