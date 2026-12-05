import { defineConfig } from '@playwright/test';
import { lerUrlDeTeste } from './tests/helpers/banco';

// E2E (e2e/), sempre com LLM_PROVIDER=fake e contra o banco de teste.
// Falha cedo se TEST_DATABASE_URL faltar ou for igual a DATABASE_URL.
const urlDeTeste = lerUrlDeTeste();

export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.spec.ts',
  fullyParallel: false,
  workers: 1, // os testes compartilham um banco
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL: 'http://localhost:5173' },
  webServer: [
    {
      // O backend sobe com o banco de teste no lugar de DATABASE_URL e migra antes de atender.
      command: 'npm run db:migrate && npm start',
      url: 'http://localhost:3000/produtos',
      env: { DATABASE_URL: urlDeTeste, LLM_PROVIDER: 'fake', PORT: '3000' },
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: 'npm run dev -w frontend',
      url: 'http://localhost:5173',
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
