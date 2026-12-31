import { readFileSync } from 'node:fs';
import { describe, expect, test } from '@jest/globals';
import request from 'supertest';
import { buildRouter, listRoutes } from '../../src/routes/index.js';
import { buildTestApp } from '../helpers/testApp.js';

// The full list of routes anyone may call without signing in.
// Adding one here is a security decision, so it should be seen in review.
const OPEN_TO_EVERYONE = [
  'GET /health',
  'GET /health/ready',
  'POST /auth/code',
  'POST /auth/signup',
  'POST /auth/signin',
  'POST /auth/reset',
  'POST /auth/refresh',
  'POST /auth/signout',
  'GET /vendors',
  'GET /vendors/:slug',
  'GET /photos/:id',
  'POST /payments/webhook',
];

const services = new Proxy({}, { get: () => new Proxy({}, { get: () => () => {} }) });
const routes = listRoutes({
  config: { demoMode: false },
  version: '9.9.9',
  isDbReady: async () => true,
  services,
});
const emptyServices = Object.fromEntries(
  ['account', 'vendors', 'orders', 'payments', 'support', 'admin', 'photos'].map((name) => [
    name,
    new Proxy({}, { get: () => async () => ({}) }),
  ]),
);
const label = ({ method, path }) => `${method} ${path}`;

describe('access rules', () => {
  test('only the expected routes are public', () => {
    const open = routes.filter((route) => route.access === 'public').map(label);
    expect(open.sort()).toEqual([...OPEN_TO_EVERYONE].sort());
  });

  test('every route refuses everyone except the roles it names', async () => {
    const people = {
      nobody: null,
      customer: { _id: 'c'.repeat(24), role: 'customer' },
      staff: { _id: 'c'.repeat(24), role: 'customer', vendorRole: 'staff' },
      owner: { _id: 'c'.repeat(24), role: 'customer', vendorRole: 'owner' },
      rider: { _id: 'c'.repeat(24), role: 'customer', vendorRole: 'rider' },
      admin: { _id: 'c'.repeat(24), role: 'admin' },
    };
    const allowed = {
      user: ['customer', 'staff', 'owner', 'rider', 'admin'],
      vendor: ['staff', 'owner'],
      owner: ['owner'],
      rider: ['rider'],
      admin: ['admin'],
    };
    for (const [name, person] of Object.entries(people)) {
      const userFromToken = async () => person;
      const { app } = buildTestApp({
        env: { RATE_LIMIT_PER_MINUTE: '10000', STRICT_LIMIT_PER_MINUTE: '1000' },
        services: { ...emptyServices, auth: { userFromToken } },
      });
      for (const route of routes.filter((item) => item.access !== 'public')) {
        const address = route.path.replace(/:[a-zA-Z]+/g, 'a'.repeat(24));
        const res = await request(app)
          [route.method.toLowerCase()](address)
          .set('Authorization', `Bearer ${'x'.repeat(30)}`);
        const wasLetIn = ![401, 403].includes(res.status);
        expect(`${name} ${label(route)} ${wasLetIn}`).toBe(
          `${name} ${label(route)} ${allowed[route.access].includes(name)}`,
        );
        if (!person) expect(res.status).toBe(401);
      }
    }
  });

  test('a route without a valid access level stops the API from starting', () => {
    const handler = (_req, res) => res.json({});
    for (const access of [undefined, 'everyone', '']) {
      expect(() => buildRouter([{ method: 'GET', path: '/x', access, handler }])).toThrow('access level');
    }
  });

  test('routes and the API document match', () => {
    const file = new URL('../../src/docs/openapi.json', import.meta.url);
    const { paths } = JSON.parse(readFileSync(file, 'utf8'));
    const documented = Object.entries(paths).flatMap(([path, methods]) =>
      Object.keys(methods).map((method) => `${method.toUpperCase()} ${path.replace(/\{(\w+)\}/g, ':$1')}`),
    );
    expect(documented.sort()).toEqual(routes.map(label).sort());
  });
});
