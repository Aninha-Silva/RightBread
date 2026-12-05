import { defineConfig } from '@playwright/test';

// E2E (e2e/), sempre com LLM_PROVIDER=fake. Sem webServer enquanto não há app.
export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.spec.ts',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? 'github' : 'list',
});
