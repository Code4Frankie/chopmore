import * as indexesAndLafia from './001-indexes-and-lafia.js';
import * as marketplaceIndexes from './002-marketplace-indexes.js';
import * as ahmarsFood from './003-ahmars-food.js';

// Add new migrations at the end. Never edit one that has run on a live database.
export const migrations = [indexesAndLafia, marketplaceIndexes, ahmarsFood];

const DUPLICATE_KEY = 11000;

// Returns the new record's id, or null when another copy of the API recorded it first.
async function markApplied(Migration, name) {
  try {
    const record = await Migration.create({ name });
    return String(record._id);
  } catch (error) {
    if (error.code === DUPLICATE_KEY) return null;
    throw error;
  }
}

// Each migration must be safe to run twice, because two copies of the API can start together.
export async function runMigrations({ list = migrations, Migration, audit, logger }) {
  let applied = 0;
  for (const migration of list) {
    if (await Migration.exists({ name: migration.name })) continue;
    // Audited before it runs: a repeated entry is better than a missing one.
    await audit.record({
      actorType: 'system',
      action: 'migration.started',
      targetType: 'Migration',
      source: 'script',
    });
    await migration.up();
    const recordId = await markApplied(Migration, migration.name);
    if (recordId) {
      await audit.record({
        actorType: 'system',
        action: 'migration.applied',
        targetType: 'Migration',
        targetRef: recordId,
        source: 'script',
      });
      logger.info('migration applied', { migration: migration.name });
      applied += 1;
    }
  }
  return applied;
}
