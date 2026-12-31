import { closeDb, connectDb } from '../src/config/db.js';
import { ConfigError, loadConfig } from '../src/config/env.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { createAuditService } from '../src/services/auditService.js';
import { createLogger, describeError, logCrashesSafely } from '../src/utils/logger.js';

// Shared start and finish for command-line jobs. `check` runs before the database is touched.
export async function runScript(work, check = () => {}) {
  let logger = createLogger();
  logCrashesSafely(logger);
  try {
    const config = loadConfig();
    logger = createLogger({ level: config.logLevel });
    check(config);
    await connectDb(config.mongoUri);
    await work({ config, logger, audit: createAuditService(AuditLog) });
  } catch (error) {
    if (error instanceof ConfigError) process.stderr.write(`${error.message}\n`);
    else logger.error('script failed', describeError(error));
    process.exitCode = 1;
  } finally {
    await closeDb();
  }
}
