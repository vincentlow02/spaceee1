import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const LOCAL_API = 'http://127.0.0.1:55321';
const MOCK_IMAGE_URL = 'https://dashscope-p9-local.oss-ap-southeast-1.aliyuncs.com/mock.png';
const fixturePath = fileURLToPath(new URL('../public/materials/bamboo-slat-01.png', import.meta.url));

export function assertLocalMockEnvironment(env = process.env) {
  if (env.NODE_ENV === 'production' || env.SPACEEE_LOCAL_MOCK_PROVIDER !== '1' ||
      env.NEXT_PUBLIC_SUPABASE_URL !== LOCAL_API || env.QWEN_API_KEY) {
    throw new Error('LOCAL_MOCK_REQUIRES_ISOLATED_SUPABASE_AND_NO_QWEN_KEY');
  }
}

export function createLocalMockPipelineDependencies(base, env = process.env) {
  assertLocalMockEnvironment(env);
  return {
    ...base,
    generateQwenImage: async () => {
      if (env.SPACEEE_LOCAL_MOCK_FAILURE === 'image_unknown') {
        throw Object.assign(new Error('Simulated unknown provider result.'), { code: 'MOCK_IMAGE_RESULT_UNKNOWN' });
      }
      return { imageUrl: MOCK_IMAGE_URL, requestId: 'p9-local-mock' };
    },
  };
}

export async function downloadLocalMockImage(_url, env = process.env) {
  assertLocalMockEnvironment(env);
  if (env.SPACEEE_LOCAL_MOCK_FAILURE === 'save_failed') {
    throw Object.assign(new Error('Simulated Storage failure.'), { code: 'STORAGE_VERIFY_FAILED' });
  }
  return { bytes: new Uint8Array(readFileSync(fixturePath)), type: 'image/png' };
}
