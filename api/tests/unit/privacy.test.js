import { describe, expect, test } from '@jest/globals';
import { checkAuditEntry, createAuditService } from '../../src/services/auditService.js';
import { createLogger, describeError } from '../../src/utils/logger.js';

const REF = 'a'.repeat(24);
const REQUEST = '123e4567-e89b-42d3-a456-426614174000';
const good = {
  actorType: 'user',
  actorRef: REF,
  action: 'vendor.approved',
  targetType: 'Vendor',
  targetRef: REF,
  changedFields: ['status'],
  source: 'api',
  requestId: REQUEST,
};

describe('log', () => {
  function logOnce(fields, level = 'info') {
    const lines = [];
    createLogger({ level, write: (line) => lines.push(line) }).info('test', fields);
    return lines.join('');
  }

  test('keeps known fields and drops the rest without showing them', () => {
    const text = logOnce({ status: 200, phone: '08030000000', name: 'Amina' });
    expect(text).toContain('"status":200');
    expect(text).toContain('"droppedFields":2');
    expect(text).not.toContain('08030000000');
    expect(text).not.toContain('Amina');
  });

  test('drops objects hidden inside a known field', () => {
    expect(logOnce({ route: { phone: '08030000000' } })).not.toContain('08030000000');
  });

  test('stays quiet when told to', () => {
    expect(logOnce({ status: 200 }, 'error')).toBe('');
  });

  test('leaves the message out of errors, even over several lines', () => {
    const error = new Error('duplicate phone 08030000000\n    at Amina (08030000000)');
    const described = describeError(error);
    expect(described.errorName).toBe('Error');
    expect(JSON.stringify(described)).not.toContain('08030000000');
    expect(described.errorStack).toContain('privacy.test.js');
  });

  test('leaves out old message text when the message was changed later', () => {
    const error = new Error('first\n    at 08030000000:1:2');
    error.message = 'second';
    expect(JSON.stringify(describeError(error))).not.toContain('08030000000');
  });
});

describe('audit trail', () => {
  test('saves an entry made of references', async () => {
    const saved = [];
    await createAuditService({ create: async (entry) => saved.push(entry) }).record(good);
    expect(saved).toEqual([good]);
  });

  test('refuses anything that could hold personal data', () => {
    const phone = '08030000000';
    const bad = [
      { actorRef: phone },
      { targetRef: phone },
      { targetRef: 'Amina Bello' },
      { changedFields: ['Amina Bello'] },
      { changedFields: phone },
      { note: 'Amina called' },
      { requestId: phone },
      { action: 'Amina Bello' },
      { source: phone },
    ];
    for (const change of bad) {
      expect(() => checkAuditEntry({ ...good, ...change })).toThrow('Audit entry refused');
    }
  });

  test('does not repeat the refused value', () => {
    let message = '';
    try {
      checkAuditEntry({ ...good, targetRef: '08030000000', Amina: 1 });
    } catch (error) {
      message = error.message;
    }
    expect(message).toContain('targetRef');
    expect(message).not.toContain('08030000000');
    expect(message).not.toContain('Amina');
  });

  test('needs to know who and from where', () => {
    expect(() => checkAuditEntry({ ...good, actorRef: undefined })).toThrow('actorRef');
    expect(() => checkAuditEntry({ ...good, source: undefined })).toThrow('source');
    expect(() => checkAuditEntry({ ...good, requestId: undefined })).toThrow('requestId');
  });
});
