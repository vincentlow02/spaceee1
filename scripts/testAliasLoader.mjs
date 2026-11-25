import { access } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const extensions = ['.js', '.jsx', '.mjs', '.json'];

export async function resolve(specifier, context, nextResolve) {
  if (specifier === 'server-only') return {url:'data:text/javascript,export{}',shortCircuit:true};
  if (!specifier.startsWith('@/')) return nextResolve(specifier, context);

  const base = path.resolve(process.cwd(), specifier.slice(2));
  const candidates = [base, ...extensions.map(extension => `${base}${extension}`),
    ...extensions.map(extension => path.join(base, `index${extension}`))];
  for (const candidate of candidates) {
    try {
      await access(candidate);
      return {url:pathToFileURL(candidate).href,shortCircuit:true};
    } catch {}
  }
  throw new Error(`Unable to resolve workspace alias: ${specifier}`);
}
