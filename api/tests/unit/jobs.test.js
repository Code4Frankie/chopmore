import { describe, expect, test } from '@jest/globals';
import { runMigrations } from '../../src/migrations/index.js';
import { addTestData, clearTestData } from '../../src/services/seedService.js';

const quiet = { info() {}, warn() {}, error() {} };

function fakeAudit() {
  const entries = [];
  return { entries, record: async (entry) => entries.push(entry) };
}

describe('migrations', () => {
  function fakeMigration() {
    const done = new Set();
    return {
      exists: async ({ name }) => done.has(name),
      create: async ({ name }) => {
        done.add(name);
        return { _id: 'b'.repeat(24) };
      },
    };
  }

  test('run once, in order, and are audited', async () => {
    const ran = [];
    const list = ['001', '002'].map((name) => ({ name, up: async () => ran.push(name) }));
    const Migration = fakeMigration();
    const audit = fakeAudit();
    expect(await runMigrations({ list, Migration, audit, logger: quiet })).toBe(2);
    expect(await runMigrations({ list, Migration, audit, logger: quiet })).toBe(0);
    expect(ran).toEqual(['001', '002']);
    expect(audit.entries.length).toBe(4);
  });

  test('change nothing when the audit entry cannot be saved', async () => {
    const ran = [];
    const audit = {
      record: async () => {
        throw new Error('audit down');
      },
    };
    const list = [{ name: '001', up: async () => ran.push(1) }];
    const parts = { list, Migration: fakeMigration(), audit, logger: quiet };
    await expect(runMigrations(parts)).rejects.toThrow('audit down');
    expect(ran.length).toBe(0);
  });

  test('carry on when another copy recorded the same migration first', async () => {
    const Migration = {
      exists: async () => false,
      create: async () => {
        throw Object.assign(new Error('duplicate'), { code: 11000 });
      },
    };
    const list = [{ name: '001', up: async () => {} }];
    expect(await runMigrations({ list, Migration, audit: fakeAudit(), logger: quiet })).toBe(0);
  });

  test('stop at a failure and do not record it as done', async () => {
    const Migration = fakeMigration();
    const list = [
      {
        name: '001',
        up: async () => {
          throw new Error('broken');
        },
      },
    ];
    await expect(runMigrations({ list, Migration, audit: fakeAudit(), logger: quiet })).rejects.toThrow(
      'broken',
    );
    expect(await Migration.exists({ name: '001' })).toBe(false);
  });
});

describe('practice data', () => {
  function countingModels() {
    const calls = [];
    const note = async () => calls.push(1);
    const model = { create: note, exists: note, find: note, updateOne: note, deleteMany: note };
    return {
      calls,
      models: { City: model, MenuItem: model, Order: model, Photo: model, User: model, Vendor: model },
    };
  }

  test('is refused when demo mode is off, before touching the database', async () => {
    const { calls, models } = countingModels();
    const parts = { config: { demoMode: false }, models, audit: fakeAudit() };
    await expect(addTestData(parts)).rejects.toThrow('DEMO_MODE');
    await expect(clearTestData(parts)).rejects.toThrow('DEMO_MODE');
    expect(calls.length).toBe(0);
  });

  test('is not changed when the audit entry cannot be saved', async () => {
    const { calls, models } = countingModels();
    const audit = {
      record: async () => {
        throw new Error('audit down');
      },
    };
    const parts = { config: { demoMode: true }, models, audit };
    await expect(addTestData(parts)).rejects.toThrow('audit down');
    await expect(clearTestData(parts)).rejects.toThrow('audit down');
    expect(calls.length).toBe(0);
  });
});
