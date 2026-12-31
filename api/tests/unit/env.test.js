import { describe, expect, test } from '@jest/globals';
import { ConfigError, loadConfig } from '../../src/config/env.js';

const live = {
  NODE_ENV: 'production',
  MONGODB_URI: 'mongodb+srv://user:very-secret@cluster.example/chopmore',
  CORS_ORIGINS: 'https://chopmore.example',
  JWT_SECRET: 'x'.repeat(40),
};

function problemsFor(env) {
  try {
    loadConfig(env);
  } catch (error) {
    expect(error instanceof ConfigError).toBe(true);
    return error.message;
  }
  return '';
}

describe('settings', () => {
  test('accepts a complete production setup', () => {
    const config = loadConfig(live);
    expect(config.isProduction).toBe(true);
    expect(config.demoMode).toBe(false);
    expect(config.corsOrigins).toEqual(['https://chopmore.example']);
  });

  test('refuses to start without the database address', () => {
    expect(problemsFor({ ...live, MONGODB_URI: '' })).toContain('MONGODB_URI is required');
  });

  test('refuses to start in production without allowed websites', () => {
    expect(problemsFor({ ...live, CORS_ORIGINS: '' })).toContain('CORS_ORIGINS is required');
  });

  test('refuses open or badly written website lists', () => {
    for (const value of ['*', 'https://*.example.com', 'https://a.example/', 'a.example', 'null']) {
      expect(problemsFor({ ...live, CORS_ORIGINS: value })).toContain('CORS_ORIGINS');
    }
  });

  test('refuses plain http websites in production', () => {
    expect(problemsFor({ ...live, CORS_ORIGINS: 'http://chopmore.example' })).toContain('https');
  });

  test('refuses demo mode in production unless it is allowed on purpose', () => {
    expect(problemsFor({ ...live, DEMO_MODE: 'true' })).toContain('DEMO_MODE');
    const config = loadConfig({ ...live, DEMO_MODE: 'true', ALLOW_DEMO_IN_PRODUCTION: 'true' });
    expect(config.demoMode).toBe(true);
  });

  test('treats a missing environment name as production', () => {
    expect(problemsFor({ ...live, NODE_ENV: undefined, DEMO_MODE: 'true' })).toContain('DEMO_MODE');
  });

  test('refuses an unknown environment name', () => {
    expect(problemsFor({ ...live, NODE_ENV: 'prod' })).toContain('NODE_ENV');
  });

  test('refuses unclear on/off and number values', () => {
    expect(problemsFor({ ...live, DEMO_MODE: 'yes' })).toContain('DEMO_MODE');
    expect(problemsFor({ ...live, PORT: 'abc' })).toContain('PORT');
    expect(problemsFor({ ...live, RATE_LIMIT_PER_MINUTE: '0' })).toContain('RATE_LIMIT_PER_MINUTE');
  });

  test('refuses a missing or short sign-in secret in production', () => {
    expect(problemsFor({ ...live, JWT_SECRET: '' })).toContain('JWT_SECRET');
    expect(problemsFor({ ...live, JWT_SECRET: 'short' })).toContain('JWT_SECRET');
  });

  test('refuses half-finished or practice providers in production', () => {
    expect(problemsFor({ ...live, SMS_PROVIDER: 'demo' })).toContain('DEMO_MODE');
    expect(problemsFor({ ...live, PAYMENT_PROVIDER: 'demo' })).toContain('DEMO_MODE');
    expect(problemsFor({ ...live, SMS_PROVIDER: 'termii' })).toContain('TERMII_API_KEY');
    expect(problemsFor({ ...live, PAYMENT_PROVIDER: 'paystack' })).toContain('PAYSTACK_WEBHOOK_SECRET');
  });

  test('never repeats a secret in the error', () => {
    const message = problemsFor({ ...live, MONGODB_URI: 'very-secret', DEMO_MODE: 'very-secret' });
    expect(message).toContain('MONGODB_URI');
    expect(message).not.toContain('very-secret');
  });
});
