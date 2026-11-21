import { defineConfig } from '@playwright/test';

// E2E: run ONLY on a build/LAB machine with a browser (never on the production firewall).
export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  use: { baseURL: process.env.FWC_E2E_URL ?? 'http://127.0.0.1:4173', trace: 'retain-on-failure' },
});
