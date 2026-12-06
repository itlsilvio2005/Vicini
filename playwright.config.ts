import { defineConfig, devices } from '@playwright/test';

// Smoke test delle pagine principali. La build usa un Supabase finto:
// tutte le chiamate a test.supabase.co vengono intercettate in tests/smoke.spec.ts.
const PORTA = 4173;

export default defineConfig({
  testDir: './tests',
  testMatch: /.*\.spec\.ts/,
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${PORTA}`,
    trace: 'off',
    // Solo in locale: browser già installato altrove (in CI si usa quello di Playwright).
    launchOptions: process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {},
  },
  projects: [
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: `npx vite build --outDir dist-test --emptyOutDir && npx vite preview --outDir dist-test --port ${PORTA} --strictPort --host 127.0.0.1`,
    url: `http://127.0.0.1:${PORTA}/bacheca`,
    timeout: 180_000,
    reuseExistingServer: !process.env.CI,
    env: {
      VITE_SUPABASE_URL: 'https://test.supabase.co',
      VITE_SUPABASE_ANON_KEY: 'chiave-di-test',
    },
  },
});
