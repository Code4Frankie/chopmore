import { writeFileSync } from 'node:fs';
import { listRoutes } from '../src/routes/index.js';
import { buildDocs } from '../src/docs/buildDocs.js';
import { version } from '../src/utils/version.js';

// Writes src/docs/openapi.json from the route list, so the two cannot drift apart.
const group = () => new Proxy({}, { get: () => () => {} });
const services = new Proxy({}, { get: group });
const routes = listRoutes({ config: { demoMode: false }, version, isDbReady: async () => true, services });
const file = new URL('../src/docs/openapi.json', import.meta.url);
writeFileSync(file, `${JSON.stringify(buildDocs(routes, version), null, 2)}\n`);
process.stdout.write(`${routes.length} routes written to src/docs/openapi.json\n`);
