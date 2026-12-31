// One JSON object per line. Only the fields named here can be logged, so personal data
// cannot slip in by accident. To log something new, add its name here on purpose.
const ALLOWED_FIELDS = new Set([
  'requestId',
  'method',
  'route',
  'status',
  'ms',
  'errorCode',
  'errorName',
  'errorStack',
  'count',
  'port',
  'environment',
  'version',
  'migration',
  'signal',
]);

const RANK = { silent: 0, error: 1, warn: 2, info: 3 };

export function createLogger({ level = 'info', write = (line) => process.stdout.write(line) } = {}) {
  function log(severity, message, fields = {}) {
    if (RANK[severity] > RANK[level]) return;
    const entry = { time: new Date().toISOString(), level: severity, message };
    let dropped = 0;
    for (const [name, value] of Object.entries(fields)) {
      const plain = ['string', 'number', 'boolean'].includes(typeof value);
      if (ALLOWED_FIELDS.has(name) && plain) entry[name] = value;
      else if (value !== undefined) dropped += 1;
    }
    if (dropped > 0) entry.droppedFields = dropped;
    write(`${JSON.stringify(entry)}\n`);
  }

  return {
    // `message` must be fixed text written by a developer, never built from user input.
    info: (message, fields) => log('info', message, fields),
    warn: (message, fields) => log('warn', message, fields),
    error: (message, fields) => log('error', message, fields),
  };
}

// Error messages can hold personal data (a duplicate-key error repeats the phone number),
// so only the type and the code locations are kept.
export function describeError(error) {
  if (!(error instanceof Error)) return { errorName: 'NonError' };
  const stack = String(error.stack || '')
    .replace(error.message, '')
    .split('\n')
    .filter((line) => /^\s+at (.*\()?(async )?(file:|node:|\/|[A-Z]:\\).*:\d+:\d+\)?$/.test(line))
    .slice(0, 8)
    .map((line) => line.trim())
    .join(' | ');
  return { errorName: error.constructor.name, errorStack: stack };
}

// Without this, Node prints the full message of any error nobody caught.
export function logCrashesSafely(logger) {
  const crash = (error) => {
    logger.error('stopped by an uncaught error', describeError(error));
    process.exit(1);
  };
  process.on('uncaughtException', crash);
  process.on('unhandledRejection', crash);
}
