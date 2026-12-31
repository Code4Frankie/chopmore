// Records who did what, when and from where, using references only.
// Anything that could carry a name, phone number or free text is refused.

const ACTOR_TYPES = ['system', 'user'];
const SOURCES = ['api', 'script'];
const REFERENCE = /^[a-f0-9]{24}$/;
const ACTION = /^[a-z]+(\.[a-z]+)+$/;
const FIELD_NAME = /^[a-zA-Z]{1,40}$/;
const REQUEST_ID = /^[a-f0-9-]{36}$/;
const KNOWN_KEYS = [
  'actorType',
  'actorRef',
  'action',
  'targetType',
  'targetRef',
  'changedFields',
  'source',
  'requestId',
];

export function checkAuditEntry(entry) {
  const problems = [];
  for (const key of Object.keys(entry)) {
    if (!KNOWN_KEYS.includes(key)) problems.push('unknown field');
  }
  if (!ACTOR_TYPES.includes(entry.actorType)) problems.push('actorType');
  if (entry.actorType === 'user' && !REFERENCE.test(entry.actorRef || '')) problems.push('actorRef');
  if (entry.actorType === 'system' && entry.actorRef !== undefined) problems.push('actorRef');
  if (!ACTION.test(entry.action || '')) problems.push('action');
  if (!FIELD_NAME.test(entry.targetType || '')) problems.push('targetType');
  if (entry.targetRef !== undefined && !REFERENCE.test(entry.targetRef)) problems.push('targetRef');
  const changed = entry.changedFields ?? [];
  if (!Array.isArray(changed) || !changed.every((name) => FIELD_NAME.test(name))) {
    problems.push('changedFields');
  }
  if (!SOURCES.includes(entry.source)) problems.push('source');
  if (entry.source === 'api' && !REQUEST_ID.test(entry.requestId || '')) problems.push('requestId');
  if (entry.source === 'script' && entry.requestId !== undefined) problems.push('requestId');
  // The offending values are left out on purpose.
  if (problems.length > 0) throw new Error(`Audit entry refused: ${[...new Set(problems)].join(', ')}`);
}

export function createAuditService(AuditLog) {
  return {
    async record(entry) {
      checkAuditEntry(entry);
      await AuditLog.create(entry);
    },
  };
}
