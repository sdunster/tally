#!/usr/bin/env node
// Collects the request telemetry a dev build sends with EXPO_PUBLIC_NET_TELEMETRY_URL set
// (src/dev/netTelemetry.ts), printing each request and appending every event to a JSONL file.
//
//   node scripts/net-telemetry.mjs [out.jsonl] [--port 8099]
//   EXPO_PUBLIC_NET_TELEMETRY_URL=http://localhost:8099 npx expo start --dev-client
//
// The iOS simulator reaches the Mac as localhost; on the Android emulator use
// http://10.0.2.2:8099.
import { appendFileSync } from 'node:fs';
import { createServer } from 'node:http';

const args = process.argv.slice(2);
const portFlag = args.indexOf('--port');
const port = portFlag >= 0 ? Number(args.splice(portFlag, 2)[1]) : 8099;
const out = args[0] ?? 'net-telemetry.jsonl';

createServer((req, res) => {
  if (req.method !== 'POST') {
    res.writeHead(404).end();
    return;
  }
  let body = '';
  req.on('data', (chunk) => (body += chunk));
  req.on('end', () => {
    res.writeHead(204).end();
    let batch;
    try {
      batch = JSON.parse(body);
    } catch {
      return;
    }
    const lines = batch.events.map((e) => JSON.stringify({ session: batch.session, startedAt: batch.startedAt, ...e }));
    appendFileSync(out, lines.map((l) => l + '\n').join(''));
    for (const e of batch.events) {
      if (e.type === 'mark') {
        console.log(`${String(e.at).padStart(7)}ms  -- ${e.name} (${batch.session})`);
        continue;
      }
      const what = e.op ?? `${e.method} ${new URL(e.url).pathname}`;
      const result = e.error ? `ERR ${e.error}` : `${e.status}${e.bytes != null ? ` ${e.bytes}B` : ''}`;
      console.log(`${String(e.start).padStart(7)}ms  #${e.seq} ${what}  ${e.duration}ms  ${result}`);
    }
  });
}).listen(port, () => console.log(`net-telemetry: listening on :${port}, writing ${out}`));
