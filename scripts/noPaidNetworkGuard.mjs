const originalFetch = globalThis.fetch;
const loopbackHosts = new Set(['localhost', '127.0.0.1', '::1']);

globalThis.fetch = async (input, init) => {
  const value = input instanceof Request ? input.url : input;
  const url = new URL(value);
  if (!loopbackHosts.has(url.hostname)) {
    const error = new Error(`External network access is disabled during tests (${url.hostname}).`);
    error.code = 'TEST_NETWORK_BLOCKED';
    throw error;
  }
  return originalFetch(input, init);
};
