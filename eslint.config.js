import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

// Configuração única para frontend, backend, tests, e2e e evals.
export default tseslint.config(
  { ignores: ['**/dist/**', '**/node_modules/**', 'logs/**', 'playwright-report/**', 'test-results/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      ecmaVersion: 2023,
      globals: { ...globals.node },
    },
  },
  {
    files: ['frontend/**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser } },
  },
);
