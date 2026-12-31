import { randomBytes } from 'node:crypto';

// Reads every setting once, checks it, and refuses to start on anything unsafe.
// Problems name the setting only. They never repeat its value.

export class ConfigError extends Error {
  constructor(problems) {
    super(`Settings need fixing before the API can start:\n- ${problems.join('\n- ')}`);
    this.name = 'ConfigError';
    this.problems = problems;
  }
}

const ENVIRONMENTS = ['development', 'test', 'production'];
const LOG_LEVELS = ['error', 'warn', 'info', 'silent'];

function readFlag(env, name, problems) {
  const value = env[name];
  if (value === undefined || value === '' || value === 'false') return false;
  if (value === 'true') return true;
  problems.push(`${name} must be true or false`);
  return false;
}

function readNumber(env, name, { fallback, min, max }, problems) {
  const value = env[name];
  if (value === undefined || value === '') return fallback;
  const number = Number(value);
  if (!Number.isInteger(number) || number < min || number > max) {
    problems.push(`${name} must be a whole number from ${min} to ${max}`);
    return fallback;
  }
  return number;
}

function readOrigins(env, isProduction, problems) {
  const origins = (env.CORS_ORIGINS || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

  for (const origin of origins) {
    let exact = false;
    try {
      const url = new URL(origin);
      exact = url.origin === origin && ['http:', 'https:'].includes(url.protocol);
      if (isProduction && url.protocol !== 'https:') {
        problems.push('CORS_ORIGINS must use https addresses in production');
      }
    } catch {
      exact = false;
    }
    if (!exact || origin.includes('*')) {
      problems.push(
        'CORS_ORIGINS must be exact site addresses such as https://example.com, with no path, slash or *',
      );
    }
  }

  if (isProduction && origins.length === 0) {
    problems.push('CORS_ORIGINS is required in production');
  }
  return origins;
}

function readChoice(env, name, choices, problems) {
  const value = env[name] || 'off';
  if (!choices.includes(value)) problems.push(`${name} must be one of ${choices.join(', ')}`);
  return value;
}

function requireAll(env, names, reason, problems) {
  for (const name of names) if (!env[name]) problems.push(`${name} is required ${reason}`);
}

export function loadConfig(env = process.env) {
  const problems = [];

  // An unset NODE_ENV counts as production, so forgetting it can never loosen a safeguard.
  const nodeEnv = env.NODE_ENV || 'production';
  if (!ENVIRONMENTS.includes(nodeEnv)) {
    problems.push(`NODE_ENV must be one of ${ENVIRONMENTS.join(', ')}`);
  }
  const isProduction = !['development', 'test'].includes(nodeEnv);

  const mongoUri = env.MONGODB_URI || '';
  if (!mongoUri) {
    problems.push('MONGODB_URI is required');
  } else if (!/^mongodb(\+srv)?:\/\//.test(mongoUri)) {
    problems.push('MONGODB_URI must start with mongodb:// or mongodb+srv://');
  }

  const demoMode = readFlag(env, 'DEMO_MODE', problems);
  const allowDemoInProduction = readFlag(env, 'ALLOW_DEMO_IN_PRODUCTION', problems);
  if (isProduction && demoMode && !allowDemoInProduction) {
    problems.push('DEMO_MODE is on in production. Turn it off');
  }

  const logLevel = env.LOG_LEVEL || 'info';
  if (!LOG_LEVELS.includes(logLevel)) {
    problems.push(`LOG_LEVEL must be one of ${LOG_LEVELS.join(', ')}`);
  }

  let jwtSecret = env.JWT_SECRET || '';
  if (!jwtSecret && !isProduction) jwtSecret = randomBytes(32).toString('hex');
  if (jwtSecret.length < 32) problems.push('JWT_SECRET is required, with at least 32 characters');

  const smsProvider = readChoice(env, 'SMS_PROVIDER', ['off', 'demo', 'termii'], problems);
  const paymentProvider = readChoice(env, 'PAYMENT_PROVIDER', ['off', 'demo', 'paystack'], problems);
  if (!demoMode && (smsProvider === 'demo' || paymentProvider === 'demo')) {
    problems.push('Demo SMS or demo payments need DEMO_MODE=true');
  }
  if (smsProvider === 'termii') {
    requireAll(env, ['TERMII_API_KEY', 'TERMII_BASE_URL', 'TERMII_SENDER'], 'for Termii', problems);
  }
  if (paymentProvider === 'paystack') {
    requireAll(
      env,
      ['PAYSTACK_SECRET_KEY', 'PAYSTACK_WEBHOOK_SECRET', 'PAYMENT_RECEIPT_EMAIL'],
      'for Paystack',
      problems,
    );
    if (isProduction && !demoMode && /^sk_test_/.test(env.PAYSTACK_SECRET_KEY || '')) {
      problems.push('PAYSTACK_SECRET_KEY is a test key. Use the live key in production');
    }
  }
  const corsOrigins = readOrigins(env, isProduction, problems);

  const config = {
    jwtSecret,
    smsProvider,
    paymentProvider,
    termii: { apiKey: env.TERMII_API_KEY, baseUrl: env.TERMII_BASE_URL, sender: env.TERMII_SENDER },
    paystack: {
      secretKey: env.PAYSTACK_SECRET_KEY,
      webhookSecret: env.PAYSTACK_WEBHOOK_SECRET,
      receiptEmail: env.PAYMENT_RECEIPT_EMAIL,
    },
    webUrl: corsOrigins[0] || 'http://localhost:3000',
    nodeEnv,
    isProduction,
    mongoUri,
    demoMode,
    logLevel,
    port: readNumber(env, 'PORT', { fallback: 4000, min: 1, max: 65535 }, problems),
    corsOrigins,
    trustProxyHops: readNumber(env, 'TRUST_PROXY_HOPS', { fallback: 0, min: 0, max: 5 }, problems),
    rateLimitPerMinute: readNumber(
      env,
      'RATE_LIMIT_PER_MINUTE',
      { fallback: 600, min: 1, max: 10000 },
      problems,
    ),
  };

  config.strictLimitPerMinute = readNumber(
    env,
    'STRICT_LIMIT_PER_MINUTE',
    { fallback: 30, min: 1, max: 1000 },
    problems,
  );

  config.smsPerDay = readNumber(env, 'SMS_PER_DAY', { fallback: 500, min: 1, max: 100000 }, problems);

  if (problems.length > 0) throw new ConfigError([...new Set(problems)]);
  return Object.freeze(config);
}
