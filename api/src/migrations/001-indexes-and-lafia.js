import { AuditLog } from '../models/AuditLog.js';
import { City } from '../models/City.js';

export const name = '001-indexes-and-lafia';

export async function up() {
  await AuditLog.createIndexes();
  await City.createIndexes();
  await City.updateOne(
    { slug: 'lafia' },
    { $setOnInsert: { name: 'Lafia', state: 'Nasarawa', isOpen: false, isTestData: false } },
    { upsert: true },
  );
}
