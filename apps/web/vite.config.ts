import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

/** The server of `apps/server`, while both run on this computer. */
const proxy = { "/api": { target: "http://127.0.0.1:8787", ws: true } };

export default defineConfig({
  server: { proxy },
  preview: { proxy },
  plugins: [react()],
  test: { environment: "jsdom", include: ["src/**/*.test.{ts,tsx}"], passWithNoTests: true },
});
