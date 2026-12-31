import { runMigrations } from '../src/migrations/index.js';
import { Migration } from '../src/models/Migration.js';
import { runScript } from './runScript.js';

await runScript(async ({ audit, logger }) => {
  await Migration.createIndexes();
  const count = await runMigrations({ Migration, audit, logger });
  logger.info('migrations finished', { count });
});
