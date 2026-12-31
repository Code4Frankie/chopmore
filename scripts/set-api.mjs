// Points the website at your API. Run from the repo root:
//   node scripts/set-api.mjs https://your-api.onrender.com
import { readFileSync, writeFileSync } from 'node:fs';

let origin;
try {
  const url = new URL(process.argv[2]);
  if (url.protocol === 'https:' && url.pathname === '/') origin = url.origin;
} catch {
  origin = undefined;
}
if (!origin) {
  process.stderr.write('Usage: node scripts/set-api.mjs https://your-api.onrender.com\n');
  process.exit(1);
}

const configFile = new URL('../web/js/config.js', import.meta.url);
writeFileSync(
  configFile,
  readFileSync(configFile, 'utf8').replace(/const LIVE_API = '.*';/, `const LIVE_API = '${origin}';`),
);

const vercelFile = new URL('../web/vercel.json', import.meta.url);
const vercel = JSON.parse(readFileSync(vercelFile, 'utf8'));
const policy = vercel.headers[0].headers.find((item) => item.key === 'Content-Security-Policy');
policy.value = policy.value
  .replace(/img-src [^;]*/, `img-src 'self' blob: ${origin}`)
  .replace(/connect-src [^;]*/, `connect-src 'self' ${origin}`);
writeFileSync(vercelFile, `${JSON.stringify(vercel, null, 2)}\n`);
process.stdout.write(`The website now uses ${origin}. Commit web/js/config.js and web/vercel.json.\n`);
