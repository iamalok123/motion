import { defineConfig, devices } from "@playwright/test";

const url = "http://localhost:4173";

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { baseURL: url, trace: "retain-on-failure" },
  projects: [
    { name: "phone", use: { ...devices["Pixel 7"] } },
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
  ],
  webServer: [
    {
      command: "pnpm build && pnpm exec vite preview --port 4173 --strictPort",
      url,
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command: "node ../server/scripts/test-server.mjs",
      url: "http://127.0.0.1:8787/api/v1/config",
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
