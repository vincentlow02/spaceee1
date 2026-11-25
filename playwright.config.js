import {defineConfig} from '@playwright/test';

const port=process.env.SPACEEE_E2E_PORT || 3210;
const baseURL=process.env.SPACEEE_E2E_BASE_URL || `http://127.0.0.1:${port}`;
const production=process.env.SPACEEE_E2E_PRODUCTION==='1';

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
    command:`npm run ${production?'start':'dev'} -- --hostname 127.0.0.1 --port ${port}`,
    url:`http://127.0.0.1:${port}`,
    reuseExistingServer:!process.env.CI,
    timeout:120_000,
    env:{
      SPACEEE_DIST_DIR:production?(process.env.SPACEEE_DIST_DIR || '.next-hardening'):'.next-playwright',
      SPACEEE_EXHIBITION_GENERATION_PAUSED:'1',
      SPACEEE_ARUCO_V1:'1',
      NODE_OPTIONS:`${process.env.NODE_OPTIONS || ''} --import=./scripts/noPaidNetworkGuard.mjs`.trim(),
      NEXT_PUBLIC_SUPABASE_URL:'http://127.0.0.1:54321',
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'test-publishable-key',
      NEXT_PUBLIC_TEACHABLE_MODEL_URL:'',
    },
  },
});
