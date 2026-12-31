import { afterAll, beforeAll, describe, expect, test } from '@jest/globals';
import mongoose from 'mongoose';
import { closeDb, connectDb, isDbReady } from '../../src/config/db.js';
import { runMigrations } from '../../src/migrations/index.js';
import { AuditLog } from '../../src/models/AuditLog.js';
import { City } from '../../src/models/City.js';
import { MenuItem } from '../../src/models/MenuItem.js';
import { Migration } from '../../src/models/Migration.js';
import { Order } from '../../src/models/Order.js';
import { Photo } from '../../src/models/Photo.js';
import { User } from '../../src/models/User.js';
import { Vendor } from '../../src/models/Vendor.js';
import { createAuditService } from '../../src/services/auditService.js';
import { addTestData, clearTestData } from '../../src/services/seedService.js';

// Needs a real database. CI provides one. Locally: docker compose up -d mongo, then
// TEST_MONGODB_URI=mongodb://127.0.0.1:27017/chopmore-test npm test
const uri = process.env.TEST_MONGODB_URI;
const withDatabase = uri ? describe : describe.skip;
const quiet = { info() {}, warn() {}, error() {} };

withDatabase('with a real database', () => {
  const audit = createAuditService(AuditLog);

  beforeAll(async () => {
    // This suite empties the database, so it only accepts one named as a test database.
    if (!/\/[\w-]*test(\?|$)/.test(uri))
      throw new Error('TEST_MONGODB_URI must name a database ending in "test"');
    await connectDb(uri);
    await mongoose.connection.dropDatabase();
    await Migration.createIndexes();
  });

  afterAll(closeDb);

  test('answers the readiness check', async () => {
    expect(await isDbReady()).toBe(true);
  });

  test('migrations add Lafia once, closed until launch', async () => {
    expect(await runMigrations({ Migration, audit, logger: quiet })).toBe(3);
    expect(await runMigrations({ Migration, audit, logger: quiet })).toBe(0);
    const cities = await City.find({ slug: 'lafia' });
    expect(cities.length).toBe(1);
    expect(cities[0].isOpen).toBe(false);
  });

  test('audit entries cannot be changed or deleted', async () => {
    const entry = await AuditLog.findOne({ action: 'migration.applied' });
    await expect(AuditLog.updateOne({ _id: entry._id }, { action: 'x.y' })).rejects.toThrow(
      'cannot be changed',
    );
    await expect(AuditLog.deleteMany({})).rejects.toThrow('cannot be changed');
    await expect(AuditLog.bulkWrite([{ deleteOne: { filter: { _id: entry._id } } }])).rejects.toThrow(
      'cannot be changed',
    );
    await expect(entry.deleteOne()).rejects.toThrow('cannot be changed');
    entry.action = 'x.y';
    await expect(entry.save()).rejects.toThrow('cannot be changed');
  });

  test('unknown fields are refused by the models', async () => {
    let refused = false;
    try {
      await City.create({ slug: 'some-place', name: 'Some Place', state: 'Some State', phone: '1' });
    } catch {
      refused = true;
    }
    expect(refused).toBe(true);
  });

  test('practice data is added once and cleared without touching real records', async () => {
    const parts = {
      config: { demoMode: true },
      models: { City, MenuItem, Order, Photo, User, Vendor },
      audit,
    };
    expect((await addTestData(parts)).people.length).toBe(4);
    expect(await addTestData(parts)).toBe(null);
    // One kitchen, 12 dishes, 13 photos and 4 people.
    expect(await clearTestData(parts)).toBe(30);
    const ahmars = await Vendor.findOne({ slug: 'ahmars-food' }).lean();
    expect(ahmars.status).toBe('submitted');
    expect(ahmars.isTestData).toBe(false);
    expect(await MenuItem.countDocuments({ vendorId: ahmars._id })).toBe(12);
    expect(await User.countDocuments({})).toBe(0);
    expect(await City.countDocuments({ slug: 'lafia', isOpen: false })).toBe(1);
  });
});
