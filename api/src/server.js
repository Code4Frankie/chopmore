import { createApp } from './app.js';
import { closeDb, connectDb, isDbReady } from './config/db.js';
import { ConfigError, loadConfig } from './config/env.js';
import { createServices } from './services/index.js';
import { MINUTE } from './utils/common.js';
import { createLogger, describeError, logCrashesSafely } from './utils/logger.js';
import { version } from './utils/version.js';

const SHUTDOWN_LIMIT_MS = 10000;

logCrashesSafely(createLogger());

async function start() {
  const config = loadConfig();
  const logger = createLogger({ level: config.logLevel });
  if (config.demoMode) {
    logger.warn('DEMO_MODE is on. Practice data can be added. Do not use this for real customers');
  }

  await connectDb(config.mongoUri);
  const services = createServices({ config, logger });
  const app = createApp({ config, logger, version, isDbReady, services });
  const server = app.listen(config.port, (error) => {
    if (error) {
      logger.error('could not open the port', describeError(error));
      process.exit(1);
    }
    logger.info('api started', { port: config.port, environment: config.nodeEnv, version });
  });

  // Catches missed payments, sends waiting refunds and removes old personal details.
  const upkeep = setInterval(services.runUpkeep, 5 * MINUTE);
  upkeep.unref();

  // Finish requests already in progress before stopping.
  let stopping = false;
  const stop = (signal) => {
    if (stopping) return;
    stopping = true;
    clearInterval(upkeep);
    logger.info('api stopping', { signal });
    setTimeout(() => process.exit(1), SHUTDOWN_LIMIT_MS).unref();
    server.close(async () => {
      await closeDb();
      process.exit(0);
    });
  };
  process.on('SIGTERM', () => stop('SIGTERM'));
  process.on('SIGINT', () => stop('SIGINT'));
}

start().catch((error) => {
  // Settings problems name the setting only. Other errors could hold the database address.
  if (error instanceof ConfigError) process.stderr.write(`${error.message}\n`);
  else createLogger().error('api could not start', describeError(error));
  process.exit(1);
});
