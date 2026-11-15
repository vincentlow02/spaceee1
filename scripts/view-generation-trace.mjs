import { readFile } from 'node:fs/promises';
import { stdin, stdout, stderr } from 'node:process';
import { GenerationTraceEventSchema, isGenerationId } from '../features/exploration/generationTrace.js';

const [, , generationId, ...paths] = process.argv;
if (!isGenerationId(generationId)) {
  stderr.write('Usage: node scripts/view-generation-trace.mjs <generation_id> [server.log] [browser-trace.json]\n');
  process.exitCode = 1;
} else {
  const inputs = paths.length ? await Promise.all(paths.map(path => readFile(path,'utf8'))) : [await new Promise((resolve,reject) => {
    let content = '';
    stdin.setEncoding('utf8');
    stdin.on('data',chunk => {content += chunk;});
    stdin.on('end',() => resolve(content));
    stdin.on('error',reject);
  })];
  const events = new Map();
  for (const input of inputs) {
    let candidates;
    try {
      const parsed = JSON.parse(input);
      candidates = Array.isArray(parsed) ? parsed : [parsed];
    } catch {
      candidates = input.split(/\r?\n/).map(line => {
        const marker = 'spaceee.trace ';
        const index = line.indexOf(marker);
        const json = index < 0 ? line.trim() : line.slice(index + marker.length).trim();
        try { return JSON.parse(json); } catch { return null; }
      });
    }
    for (const candidate of candidates) {
      const result = GenerationTraceEventSchema.safeParse(candidate);
      if (result.success && result.data.generation_id === generationId) events.set(result.data.event_id,result.data);
    }
  }
  const ordered = [...events.values()].sort((a,b) => a.timestamp.localeCompare(b.timestamp) || a.event_id.localeCompare(b.event_id));
  stdout.write(`Generation ${generationId}: ${ordered.length} event(s)\n`);
  for (const event of ordered) {
    const duration = event.duration_ms === null ? '' : ` ${event.duration_ms}ms`;
    const error = event.error_code ? ` ${event.error_code}` : '';
    const attempt = event.attempt_id ? ` attempt=${event.attempt_id}` : '';
    const metadata = Object.keys(event.metadata).length ? ` ${JSON.stringify(event.metadata)}` : '';
    stdout.write(`${event.timestamp} ${event.scope.padEnd(8)} ${event.stage.padEnd(20)} ${event.event_type.padEnd(34)} ${event.status}${duration}${error}${attempt}${metadata}\n`);
  }
}
