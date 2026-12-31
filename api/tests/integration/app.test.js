import { describe, expect, test } from '@jest/globals';
import request from 'supertest';
import { AppError } from '../../src/utils/AppError.js';
import { buildTestApp, SITE } from '../helpers/testApp.js';

const PHONE = '08030000000';

describe('health checks', () => {
  test('say the API is running, even when the database is down', async () => {
    const { app } = buildTestApp({ isDbReady: async () => false });
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', version: '9.9.9', demoMode: false });
  });

  test('show when demo mode is on', async () => {
    const { app } = buildTestApp({ env: { DEMO_MODE: 'true' } });
    const res = await request(app).get('/health');
    expect(res.body.demoMode).toBe(true);
  });

  test('report the database honestly', async () => {
    const up = await request(buildTestApp().app).get('/health/ready');
    expect(up.status).toBe(200);
    expect(up.body.database).toBe('ok');
    const down = await request(buildTestApp({ isDbReady: async () => false }).app).get('/health/ready');
    expect(down.status).toBe(503);
    expect(down.body.database).toBe('unavailable');
  });
});

describe('errors', () => {
  const routes = [
    {
      method: 'POST',
      path: '/test/echo',
      access: 'public',
      handler: (_req, res) => res.json({ ok: true }),
    },
    {
      method: 'GET',
      path: '/test/crash/:id',
      access: 'public',
      handler: async (req) => {
        throw new Error(`failed for ${req.params.id}`);
      },
    },
    {
      method: 'GET',
      path: '/test/known',
      access: 'public',
      handler: () => {
        throw new AppError(409, 'ALREADY_DONE', 'That is already done.');
      },
    },
  ];

  test('unknown addresses get a plain 404 that does not repeat the address', async () => {
    const res = await request(buildTestApp().app).get(`/customers/${PHONE}`);
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ errorCode: 'NOT_FOUND', message: 'We could not find that.' });
  });

  test('known errors keep their code and message', async () => {
    const res = await request(buildTestApp({ extraRoutes: routes }).app).get('/test/known');
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ errorCode: 'ALREADY_DONE', message: 'That is already done.' });
  });

  test('crashes hide the details from the caller and keep personal data out of the log', async () => {
    const { app, logText } = buildTestApp({ extraRoutes: routes });
    const res = await request(app).get(`/test/crash/${PHONE}?name=Amina`);
    expect(res.status).toBe(500);
    expect(res.body.errorCode).toBe('SERVER_ERROR');
    expect(JSON.stringify(res.body)).not.toContain(PHONE);
    expect(logText()).toContain('unexpected error');
    expect(logText()).toContain('/test/crash/:id');
    expect(logText()).not.toContain(PHONE);
    expect(logText()).not.toContain('Amina');
  });

  test('an error halfway through an answer keeps personal data out of the log', async () => {
    const handler = async (_req, res) => {
      res.write('{');
      throw new Error(`duplicate phone ${PHONE}`);
    };
    const { app, logText } = buildTestApp({
      extraRoutes: [{ method: 'GET', path: '/test/half', access: 'public', handler }],
    });
    // Express prints errors it handles itself through console.error, so watch that too.
    const printed = [];
    const realWrite = process.stderr.write;
    process.stderr.write = (text) => printed.push(String(text)) > 0;
    let failed = false;
    try {
      await request(app).get('/test/half');
    } catch {
      failed = true;
    } finally {
      process.stderr.write = realWrite;
    }
    expect(failed).toBe(true);
    expect(logText()).toContain('answer cut off by an error');
    expect(logText() + printed.join('')).not.toContain(PHONE);
  });

  test('unreadable and oversized requests get plain answers', async () => {
    const { app } = buildTestApp({ extraRoutes: routes });
    const broken = await request(app)
      .post('/test/echo')
      .set('Content-Type', 'application/json')
      .send('{"phone": "0803');
    expect(broken.status).toBe(400);
    expect(broken.body.errorCode).toBe('BAD_REQUEST');
    const huge = await request(app)
      .post('/test/echo')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ text: 'x'.repeat(150 * 1024) }));
    expect(huge.status).toBe(413);
    expect(huge.body.errorCode).toBe('TOO_LARGE');
  });

  test('a badly encoded address gets a plain 400', async () => {
    const res = await request(buildTestApp({ extraRoutes: routes }).app).get('/test/crash/%E0%A4%A');
    expect(res.status).toBe(400);
    expect(res.body.errorCode).toBe('BAD_REQUEST');
  });
});

describe('protection', () => {
  test('sends security headers and hides the framework', async () => {
    const res = await request(buildTestApp().app).get('/health');
    expect(res.headers['content-security-policy']).toContain("default-src 'none'");
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['x-powered-by']).toBe(undefined);
    expect(res.headers['strict-transport-security']).toBe(undefined);
  });

  test('asks browsers to stay on https in production', async () => {
    const res = await request(
      buildTestApp({ env: { NODE_ENV: 'production', JWT_SECRET: 'x'.repeat(40) } }).app,
    ).get('/health');
    expect(res.headers['strict-transport-security']).toContain('max-age=');
  });

  test('allows only the listed website to read answers', async () => {
    const { app } = buildTestApp();
    const ours = await request(app).get('/health').set('Origin', SITE);
    expect(ours.headers['access-control-allow-origin']).toBe(SITE);
    const other = await request(app).get('/health').set('Origin', 'https://evil.example');
    expect(other.headers['access-control-allow-origin']).toBe(undefined);
  });

  test('makes its own request id and ignores one sent in', async () => {
    const { app, logText } = buildTestApp();
    const res = await request(app).get('/health').set('X-Request-Id', PHONE);
    expect(res.headers['x-request-id']).toMatch(/^[a-f0-9-]{36}$/);
    expect(logText()).toContain(res.headers['x-request-id']);
    expect(logText()).not.toContain(PHONE);
  });

  test('slows down a caller who asks too often', async () => {
    const { app } = buildTestApp({ env: { RATE_LIMIT_PER_MINUTE: '2' } });
    await request(app).get('/health');
    await request(app).get('/nothing-here');
    const res = await request(app).get('/health');
    expect(res.status).toBe(429);
    expect(res.body.errorCode).toBe('TOO_MANY_REQUESTS');
  });

  test('counts browser permission checks and still lets our site read the refusal', async () => {
    const { app } = buildTestApp({ env: { RATE_LIMIT_PER_MINUTE: '1' } });
    const first = await request(app).options('/health').set('Origin', SITE);
    expect(first.status).toBe(204);
    expect(first.headers['access-control-allow-origin']).toBe(SITE);
    const second = await request(app).options('/health').set('Origin', SITE);
    expect(second.status).toBe(429);
    expect(second.headers['access-control-allow-origin']).toBe(SITE);
  });

  test('cannot be fooled by a made-up address header when no proxy is trusted', async () => {
    const { app } = buildTestApp({ env: { RATE_LIMIT_PER_MINUTE: '1' } });
    await request(app).get('/health').set('X-Forwarded-For', '1.1.1.1');
    const res = await request(app).get('/health').set('X-Forwarded-For', '2.2.2.2');
    expect(res.status).toBe(429);
  });
});
