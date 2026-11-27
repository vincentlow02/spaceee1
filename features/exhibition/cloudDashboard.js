const dashboardPaths=new Set([
  '/admin-dashboard',
  '/api/exhibition/admin',
  '/api/exhibition/dashboard',
  '/api/exhibition/dashboard/image',
  '/api/exhibition/health',
  '/favicon.ico',
  '/images/space-bases/tea-room-furnished-v1.png',
]);

export function cloudDashboardEnabled(env=process.env) {
  return env.SPACEEE_EXHIBITION_CLOUD_DASHBOARD==='1';
}

export function isCloudDashboardPath(pathname) {
  return dashboardPaths.has(pathname)||/^\/space-selection\/[a-z-]+\.(?:jpg|png|webp)$/.test(pathname);
}
