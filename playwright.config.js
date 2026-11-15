import {defineConfig} from '@playwright/test';

const port=3210;
const baseURL=process.env.SPACEEE_E2E_BASE_URL || `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir:'./tests/browser',
  fullyParallel:false,
  retries:0,
  reporter:'list',
  use:{
    baseURL,
    browserName:'chromium',
    headless:true,
  },
  webServer:process.env.SPACEEE_E2E_BASE_URL ? undefined : {
    command:`npm run dev -- --hostname 127.0.0.1 --port ${port}`,
    url:`http://127.0.0.1:${port}`,
    reuseExistingServer:!process.env.CI,
    timeout:120_000,
    env:{
      SPACEEE_DIST_DIR:'.next-playwright',
      NEXT_PUBLIC_SUPABASE_URL:'http://127.0.0.1:54321',
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'test-publishable-key',
      NEXT_PUBLIC_TEACHABLE_MODEL_URL:'',
    },
  },
});
