/** @type {import('next').NextConfig} */
const nextConfig = {
  ...(process.env.SPACEEE_DIST_DIR ? {distDir:process.env.SPACEEE_DIST_DIR} : {}),
  ...(process.env.SPACEEE_WEBPACK_MEMORY_CACHE === '1' && {
    webpack(config) {
      config.cache = {type: 'memory'};
      return config;
    },
  }),
  // Optional cap for memory-constrained local validation; production defaults stay intact.
  ...(process.env.SPACEEE_BUILD_WORKERS ? {experimental:{cpus:Math.max(1,Math.min(4,Number(process.env.SPACEEE_BUILD_WORKERS)||1))}} : {}),
  async headers() {
    return [{
      source:'/materials/:photo([^/]+\\.(?:jpg|jpeg|png|webp))',
      headers:[{key:'Cache-Control',value:'public, max-age=3600, stale-while-revalidate=86400'}],
    }];
  },
  // Include the fixed input in the server bundle, including serverless builds.
  outputFileTracingIncludes: {
    '/api/generate-space': ['./public/images/space-base.png', './public/images/space-bases/*', './public/materials/reference-samples/*'],
  },
};

export default nextConfig;
