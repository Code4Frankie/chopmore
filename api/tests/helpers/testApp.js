import { createApp } from '../../src/app.js';
import { loadConfig } from '../../src/config/env.js';
import { createLogger } from '../../src/utils/logger.js';

export const SITE = 'https://chopmore.example';

export function testEnv(overrides = {}) {
  return {
    NODE_ENV: 'test',
    MONGODB_URI: 'mongodb://127.0.0.1:27017/chopmore-test',
    CORS_ORIGINS: SITE,
    ...overrides,
  };
}

// The real app with a pretend database answer and a log we can read.
export function buildTestApp({ env = {}, isDbReady = async () => true, extraRoutes = [], services } = {}) {
  const lines = [];
  const app = createApp({
    config: loadConfig(testEnv(env)),
    logger: createLogger({ write: (line) => lines.push(line) }),
    version: '9.9.9',
    isDbReady,
    extraRoutes,
    ...(services ? { services } : {}),
  });
  return { app, logText: () => lines.join(''), logEntries: () => lines.map((line) => JSON.parse(line)) };
}
