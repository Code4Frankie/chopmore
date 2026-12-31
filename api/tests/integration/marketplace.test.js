import { afterAll, beforeAll, beforeEach, describe, expect, test } from '@jest/globals';
import mongoose from 'mongoose';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { closeDb, connectDb } from '../../src/config/db.js';
import { loadConfig } from '../../src/config/env.js';
import { runMigrations } from '../../src/migrations/index.js';
import { AuditLog } from '../../src/models/AuditLog.js';
import { City } from '../../src/models/City.js';
import { MenuItem } from '../../src/models/MenuItem.js';
import { Migration } from '../../src/models/Migration.js';
import { Order } from '../../src/models/Order.js';
import { Refund } from '../../src/models/Refund.js';
import { User } from '../../src/models/User.js';
import { Vendor } from '../../src/models/Vendor.js';
import { setOwner } from '../../src/services/ownerService.js';
import { createServices } from '../../src/services/index.js';
import { addAhmarsFood } from '../../src/tenants/ahmars-food/index.js';
import { Photo } from '../../src/models/Photo.js';
import { createLogger } from '../../src/utils/logger.js';
import { testEnv } from '../helpers/testApp.js';

const uri = process.env.TEST_MONGODB_URI;
const withDatabase = uri ? describe : describe.skip;

const ADMIN = '08030000001';
const OWNER = '08030000002';
const CUSTOMER = '08030000003';
const RIDER = '08030000004';
const OTHER_OWNER = '08030000005';
const PASSWORD = 'correct horse';
const POINTS = [
  'cleanWater',
  'handWashing',
  'cleanSurfaces',
  'coveredStorage',
  'pestControl',
  'healthyHandlers',
];

withDatabase('the marketplace', () => {
  let app;
  let services;
  let lines;
  let texts;
  let paidFor;
  let refunded;
  let refundsWork;
  let broken;

  // Stands in for Paystack. Nothing here uses the network.
  const provider = {
    needsSubaccount: true,
    start: async ({ reference }) => `https://pay.example/${reference}`,
    check: async (reference) => {
      if (broken.has(reference)) throw new Error('provider down');
      return paidFor.get(reference) || { paid: false };
    },
    refund: async ({ reference }) => {
      if (!refundsWork) throw new Error('refund refused');
      refunded.push(reference);
      return 'sent';
    },
    readWebhook: (req) =>
      req.get('x-test-signature') === 'good' ? { type: 'paid', reference: req.body.reference } : null,
  };
  const sms = { isOn: true, send: async (phone, text) => texts.push({ phone, text }) };

  const call = (token) => ({
    get: (path) => request(app).get(path).set('Authorization', `Bearer ${token}`),
    ...Object.fromEntries(
      ['post', 'patch', 'delete'].map((method) => [
        method,
        (path, body = {}) =>
          request(app)
            [method](path)
            .set('Authorization', `Bearer ${token}`)
            .set('Content-Type', 'application/json')
            .send(JSON.stringify(body)),
      ]),
    ),
  });
  const anyone = call('none');
  const referenceIn = (res) => res.body.payUrl.split('/').pop();

  async function codeFor(phone, purpose = 'signup') {
    texts = [];
    await anyone.post('/auth/code', { phone, purpose });
    return /code is (\d{6})/.exec(texts[0]?.text)?.[1];
  }
  async function join(phone, name) {
    const res = await anyone.post('/auth/signup', {
      phone,
      code: await codeFor(phone),
      name,
      password: PASSWORD,
    });
    expect(res.status).toBe(201);
    return call(res.body.accessToken);
  }

  let admin;
  let owner;
  let customer;
  let vendorId;
  let slug;
  let jollof;

  async function openKitchen(ownerPhone, name) {
    const person = await join(ownerPhone, `${name} Owner`);
    const applied = await person.post('/vendor/apply', {
      name,
      kind: 'home_kitchen',
      address: '1 Test Road',
      phone: ownerPhone,
      declared: POINTS,
    });
    expect(applied.status).toBe(201);
    const approval = { checked: POINTS, commissionPercent: 10, paystackSubaccount: 'ACCT_test' };
    const approved = await admin.post(`/admin/vendors/${applied.body.id}/approve`, approval);
    expect(approved.status).toBe(200);
    const updated = await person.patch('/vendor', {
      isAcceptingOrders: true,
      hours: Array.from({ length: 7 }, () => ({ open: '00:00', close: '23:59' })),
      deliveryAreas: [{ name: 'GRA', fee: 50000 }],
    });
    expect(updated.status).toBe(200);
    const item = await person.post('/vendor/items', { name: 'Jollof rice', category: 'Rice', price: 150000 });
    expect(item.status).toBe(201);
    return { person, id: applied.body.id, slug: applied.body.slug, itemId: item.body.id };
  }

  let keys = 0;
  const cart = (change = {}) => ({
    requestKey: `test-request-key-${(keys += 1)}`,
    vendorId,
    items: [{ itemId: jollof, quantity: 2 }],
    expectedTotal: 350000,
    method: 'delivery',
    area: 'GRA',
    address: '5 Secret Street',
    ...change,
  });
  async function placeOrder(change) {
    const res = await customer.post('/orders', cart(change));
    expect(res.status).toBe(201);
    return res.body;
  }
  const arrive = (reference, amount) => {
    paidFor.set(reference, { paid: true, amount, currency: 'NGN' });
    return request(app)
      .post('/payments/webhook')
      .set('x-test-signature', 'good')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ reference }));
  };
  async function paidOrder(change) {
    const order = await placeOrder(change);
    const { body } = await customer.post(`/orders/${order.id}/pay`);
    await arrive(body.payUrl.split('/').pop(), order.total);
    return order;
  }

  beforeAll(async () => {
    if (!/\/[\w-]*test(\?|$)/.test(uri))
      throw new Error('TEST_MONGODB_URI must name a database ending in "test"');
    // Its own database, because Jest runs test files at the same time.
    await connectDb(uri.replace(/test(\?|$)/, 'shop-test$1'));
  });
  afterAll(closeDb);

  beforeEach(async () => {
    lines = [];
    texts = [];
    refunded = [];
    refundsWork = true;
    broken = new Set();
    paidFor = new Map();
    const config = loadConfig(
      testEnv({
        RATE_LIMIT_PER_MINUTE: '10000',
        STRICT_LIMIT_PER_MINUTE: '1000',
        PAYMENT_PROVIDER: 'demo',
        DEMO_MODE: 'true',
      }),
    );
    const logger = createLogger({ write: (line) => lines.push(line) });
    services = createServices({ config, logger, sms, provider });
    app = createApp({ config, logger, version: '9.9.9', isDbReady: async () => true, services });

    await mongoose.connection.dropDatabase();
    await Migration.createIndexes();
    await runMigrations({ Migration, audit: { record: async () => {} }, logger });

    admin = await join(ADMIN, 'Ada Admin');
    await User.updateOne({ phone: '2348030000001' }, { $set: { role: 'admin' } });
    await admin.patch('/admin/cities/lafia', { isOpen: true });
    const kitchen = await openKitchen(OWNER, 'Test Kitchen');
    ({ person: owner, id: vendorId, slug, itemId: jollof } = kitchen);
    customer = await join(CUSTOMER, 'Amina Bello');
  });

  describe('accounts', () => {
    test('asking for a code gives the same answer whether or not the phone is known', async () => {
      await User.updateOne({ phone: '2348030000003' }, { $set: { name: 'Amina Bello' } });
      const known = await anyone.post('/auth/code', { phone: CUSTOMER, purpose: 'reset' });
      const unknown = await anyone.post('/auth/code', { phone: '08039999999', purpose: 'reset' });
      expect(known.status).toBe(200);
      expect(unknown.body).toEqual(known.body);
      expect(texts.some((item) => item.phone === '2348039999999')).toBe(false);
    });

    test('signing up again with a known phone does not send a usable code or say so', async () => {
      await mongoose.connection.collection('phonecodes').deleteMany({});
      expect(await codeFor(CUSTOMER)).toBe(undefined);
      const res = await anyone.post('/auth/signup', {
        phone: CUSTOMER,
        code: '000000',
        name: 'X',
        password: PASSWORD,
      });
      expect(res.body.errorCode).toBe('CODE_NOT_ACCEPTED');
    });

    test('a code works once and stops after five wrong tries', async () => {
      const code = await codeFor('08031111111');
      const body = { phone: '08031111111', name: 'New', password: PASSWORD };
      const wrong = code === '111111' ? '222222' : '111111';
      for (let i = 0; i < 5; i += 1) await anyone.post('/auth/signup', { ...body, code: wrong });
      expect((await anyone.post('/auth/signup', { ...body, code })).status).toBe(400);
    });

    test('codes are not sent twice within a minute', async () => {
      await codeFor('08031111112');
      expect(await codeFor('08031111112')).toBe(undefined);
    });

    test('wrong phone and wrong password look the same, and five tries lock the account', async () => {
      const wrong = await anyone.post('/auth/signin', { phone: CUSTOMER, password: 'nope' });
      const nobody = await anyone.post('/auth/signin', { phone: '08039999999', password: 'nope' });
      expect(wrong.status).toBe(401);
      expect(nobody.body).toEqual(wrong.body);
      for (let i = 0; i < 4; i += 1) await anyone.post('/auth/signin', { phone: CUSTOMER, password: 'nope' });
      const locked = await anyone.post('/auth/signin', { phone: CUSTOMER, password: PASSWORD });
      expect(locked.body).toEqual(wrong.body);
    });

    test('a stranger cannot lock someone out from somewhere else', async () => {
      const wrong = { phone: CUSTOMER, password: 'nope' };
      const right = { phone: CUSTOMER, password: PASSWORD };
      const stranger = { ip: '9.9.9.9' };
      for (let i = 0; i < 6; i += 1)
        await expect(services.auth.signIn(stranger, wrong)).rejects.toThrow('wrong');
      await expect(services.auth.signIn(stranger, right)).rejects.toThrow('wrong');
      expect((await anyone.post('/auth/signin', right)).status).toBe(200);
    });

    test('a sign-in that overlaps a password change does not survive it', async () => {
      const old = await User.findOne({ phone: '2348030000003' }).lean();
      await customer.post('/me/password', { currentPassword: PASSWORD, newPassword: 'another password' });
      const late = await services.auth.openSession(old);
      expect((await anyone.post('/auth/refresh', { refreshToken: late.refreshToken })).status).toBe(401);
      expect((await call(late.accessToken).get('/me')).status).toBe(401);
    });

    test('each refresh token works once, and signing out ends it', async () => {
      const first = await anyone.post('/auth/signin', { phone: CUSTOMER, password: PASSWORD });
      const { refreshToken } = first.body;
      const second = await anyone.post('/auth/refresh', { refreshToken });
      expect(second.status).toBe(200);
      expect((await anyone.post('/auth/refresh', { refreshToken })).status).toBe(401);
      await anyone.post('/auth/signout', { refreshToken: second.body.refreshToken });
      expect((await anyone.post('/auth/refresh', { refreshToken: second.body.refreshToken })).status).toBe(
        401,
      );
    });

    test('a new password ends every old sign-in', async () => {
      const change = { currentPassword: PASSWORD, newPassword: 'another password' };
      expect((await customer.post('/me/password', change)).status).toBe(200);
      expect((await customer.get('/me')).status).toBe(401);
      const code = await codeFor(CUSTOMER, 'reset');
      const reset = await anyone.post('/auth/reset', { phone: CUSTOMER, code, password: 'third password' });
      expect(reset.status).toBe(200);
    });

    test('things we never collect are refused', async () => {
      const code = await codeFor('08031111113');
      const good = { phone: '08031111113', code, name: 'New', password: PASSWORD };
      for (const field of [
        'bvn',
        'nin',
        'cardNumber',
        'cvv',
        'pin',
        'religion',
        'ethnicity',
        'dateOfBirth',
        'health',
      ]) {
        const res = await anyone.post('/auth/signup', { ...good, [field]: '1' });
        expect(res.body.errorCode).toBe('FIELD_NOT_ACCEPTED');
      }
      expect((await customer.patch('/me', { name: 'A', role: 'admin' })).status).toBe(400);
    });

    test('a deleted account keeps the order but none of the personal details', async () => {
      const order = await placeOrder();
      await customer.post(`/orders/${order.id}/cancel`);
      expect((await customer.post('/me/delete', { password: 'nope' })).status).toBe(400);
      expect((await customer.post('/me/delete', { password: PASSWORD })).status).toBe(200);
      expect((await customer.get('/me')).status).toBe(401);
      const kept = JSON.stringify(await Order.findOne({ _id: order.id }).lean());
      for (const secret of ['Amina', '2348030000003', 'Secret Street']) expect(kept).not.toContain(secret);
    });
  });

  test('deleting an account cancels unpaid orders, returns late payments and clears reports', async () => {
    const done = await paidOrder();
    await customer.post('/complaints', { orderId: done.id, kind: 'late', text: 'Call Amina on 0803' });
    await customer.post(`/orders/${done.id}/cancel`);
    const order = await placeOrder();
    const reference = referenceIn(await customer.post(`/orders/${order.id}/pay`));
    expect((await customer.post('/me/delete', { password: PASSWORD })).status).toBe(200);
    await arrive(reference, order.total);
    expect((await owner.get('/vendor/orders')).body.orders.length).toBe(0);
    expect(refunded.includes(reference)).toBe(true);
    expect((await admin.get('/admin/complaints')).text).not.toContain('Amina');
  });

  describe('vendors', () => {
    test('appear only after approval, and disappear when suspended or out of date', async () => {
      const newOwner = await join(OTHER_OWNER, 'New Owner');
      const applied = await newOwner.post('/vendor/apply', {
        name: 'Hidden Kitchen',
        kind: 'restaurant',
        address: '2 Test Road',
        phone: OTHER_OWNER,
        declared: [],
      });
      expect((await anyone.get(`/vendors/${applied.body.slug}`)).status).toBe(404);
      const half = { checked: ['cleanWater'], commissionPercent: 10, paystackSubaccount: 'ACCT_x' };
      expect((await admin.post(`/admin/vendors/${applied.body.id}/approve`, half)).status).toBe(400);

      expect((await anyone.get(`/vendors/${slug}`)).status).toBe(200);
      await Vendor.updateOne({ _id: vendorId }, { $set: { hygieneExpiresOn: new Date(0) } });
      expect((await anyone.get(`/vendors/${slug}`)).status).toBe(404);
      await Vendor.updateOne({ _id: vendorId }, { $set: { hygieneExpiresOn: new Date(Date.now() + 1e9) } });
      await admin.post(`/admin/vendors/${vendorId}/suspend`, { reason: 'Failed a visit' });
      expect((await anyone.get(`/vendors/${slug}`)).status).toBe(404);
      expect((await customer.post('/orders', cart())).status).toBe(404);
    });

    test('suspending stops unpaid, paid and newly paid orders, and refunds them', async () => {
      const paid = await paidOrder();
      const opening = await placeOrder();
      const reference = referenceIn(await customer.post(`/orders/${opening.id}/pay`));
      const unpaid = await placeOrder();
      await admin.post(`/admin/vendors/${vendorId}/suspend`, { reason: 'Rats' });
      expect((await customer.get(`/orders/${paid.id}`)).body.status).toBe('cancelled');
      expect((await customer.post(`/orders/${unpaid.id}/pay`)).status).toBe(409);
      await arrive(reference, opening.total);
      expect((await customer.get(`/orders/${opening.id}`)).body.status).toBe('cancelled');
      expect(refunded.length).toBe(2);
      expect((await owner.post(`/vendor/orders/${opening.id}/accept`)).status).toBe(409);
    });

    test('are found by dish, and the public page leaves out private details', async () => {
      const found = await anyone.get('/vendors?q=jollof');
      expect(found.body.vendors.length).toBe(1);
      expect((await anyone.get('/vendors?q=.*')).body.vendors.length).toBe(0);
      const page = await anyone.get(`/vendors/${slug}`);
      for (const secret of ['ACCT_', 'commission', '2348030000002']) expect(page.text).not.toContain(secret);
    });

    test('cannot see or touch each other', async () => {
      const other = await openKitchen(OTHER_OWNER, 'Other Kitchen');
      const order = await paidOrder();
      expect((await other.person.get('/vendor/orders')).body.orders.length).toBe(0);
      expect((await other.person.patch(`/vendor/items/${jollof}`, { price: 100 })).status).toBe(404);
      expect((await other.person.delete(`/vendor/items/${jollof}`)).status).toBe(404);
      for (const action of ['accept', 'ready', 'cancel']) {
        expect((await other.person.post(`/vendor/orders/${order.id}/${action}`)).status).toBe(404);
      }
      const mixed = cart({ items: [{ itemId: other.itemId, quantity: 1 }], expectedTotal: 200000 });
      expect((await customer.post('/orders', mixed)).status).toBe(409);
    });
  });

  describe('orders', () => {
    test('use our prices, never the ones sent in', async () => {
      const res = await customer.post('/orders', cart({ expectedTotal: 100 }));
      expect(res.body.errorCode).toBe('PRICE_CHANGED');
      const priced = cart();
      priced.items[0].price = 1;
      expect((await customer.post('/orders', priced)).status).toBe(400);
    });

    test('a double tap makes one order', async () => {
      const same = cart();
      const [a, b] = await Promise.all([customer.post('/orders', same), customer.post('/orders', same)]);
      expect(a.body.id).toBe(b.body.id);
      expect(await Order.countDocuments({})).toBe(1);
    });

    test('a changed cart is never answered with the old order', async () => {
      const first = cart();
      await customer.post('/orders', first);
      const changed = { ...first, items: [{ itemId: jollof, quantity: 1 }], expectedTotal: 200000 };
      expect((await customer.post('/orders', changed)).body.errorCode).toBe('ALREADY_ORDERED');
    });

    test('are refused when closed, sold out, or outside the delivery areas', async () => {
      expect((await customer.post('/orders', cart({ area: 'Abuja' }))).status).toBe(409);
      await owner.patch(`/vendor/items/${jollof}`, { isAvailable: false });
      expect((await customer.post('/orders', cart())).body.message).toContain('sold out');
      await owner.patch(`/vendor/items/${jollof}`, { isAvailable: true });
      await owner.patch('/vendor', { isAcceptingOrders: false });
      expect((await customer.post('/orders', cart())).body.message).toContain('closed');
      await owner.patch('/vendor', { isAcceptingOrders: true });
      await admin.patch('/admin/cities/lafia', { isOpen: false });
      expect((await customer.post('/orders', cart())).status).toBe(409);
    });

    test('go from payment to the door, with a rider and a code', async () => {
      const rider = await join(RIDER, 'Musa Rider');
      await owner.post('/vendor/team', { phone: RIDER, vendorRole: 'rider' });
      const { invites } = (await rider.get('/me')).body;
      expect((await rider.post(`/me/invites/${invites[0].id}/accept`)).status).toBe(200);
      const riderId = (await owner.get('/vendor/team')).body.people.find((p) => p.vendorRole === 'rider').id;

      const order = await placeOrder();
      expect((await owner.get('/vendor/orders')).body.orders.length).toBe(0);
      const pay = await customer.post(`/orders/${order.id}/pay`);
      await arrive(pay.body.payUrl.split('/').pop(), order.total);
      const seen = (await owner.get('/vendor/orders')).body.orders[0];
      expect(seen.address).toBe('5 Secret Street');
      expect(seen.handoverCode).toBe(undefined);

      expect((await owner.post(`/vendor/orders/${order.id}/ready`)).status).toBe(409);
      expect((await owner.post(`/vendor/orders/${order.id}/accept`)).status).toBe(200);
      expect((await customer.post(`/orders/${order.id}/cancel`)).status).toBe(409);
      expect((await owner.post(`/vendor/orders/${order.id}/ready`)).status).toBe(200);
      expect((await rider.get('/rider/orders')).body.orders.length).toBe(0);
      expect((await owner.post(`/vendor/orders/${order.id}/send`, { riderId })).status).toBe(200);
      expect((await rider.get('/rider/orders')).body.orders.length).toBe(1);

      const { handoverCode } = (await customer.get(`/orders/${order.id}`)).body;
      const wrong = handoverCode === '1111' ? '2222' : '1111';
      expect((await rider.post(`/rider/orders/${order.id}/deliver`, { code: wrong })).status).toBe(400);
      expect((await rider.post(`/rider/orders/${order.id}/deliver`, { code: handoverCode })).status).toBe(
        200,
      );
      const past = await owner.get('/vendor/orders?view=past');
      expect(past.text).not.toContain('Secret Street');

      expect((await customer.post(`/orders/${order.id}/review`, { stars: 5 })).status).toBe(201);
      expect((await customer.post(`/orders/${order.id}/review`, { stars: 1 })).status).toBe(409);
      expect((await anyone.get(`/vendors/${slug}`)).body.vendor.stars).toBe(5);

      const day = 24 * 60 * 60 * 1000;
      const from = new Date(Date.now() - day).toISOString();
      const to = new Date(Date.now() + day).toISOString();
      const { rows } = (await admin.get(`/admin/payouts?from=${from}&to=${to}`)).body;
      expect(rows[0]).toEqual({
        vendorName: 'Test Kitchen',
        orders: 1,
        sales: 350000,
        commission: 30000,
        paymentFees: 15250,
        chopmoreKeeps: 14750,
        vendorShare: 320000,
        cancelledOrders: 0,
        cancelledValue: 0,
      });
    });

    test('the handover code cannot be guessed', async () => {
      const order = await paidOrder({ method: 'pickup', expectedTotal: 300000 });
      await owner.post(`/vendor/orders/${order.id}/accept`);
      await owner.post(`/vendor/orders/${order.id}/ready`);
      const { handoverCode: code } = (await customer.get(`/orders/${order.id}`)).body;
      const wrong = code === '1111' ? '2222' : '1111';
      for (let i = 0; i < 5; i += 1) await owner.post(`/vendor/orders/${order.id}/complete`, { code: wrong });
      expect((await owner.post(`/vendor/orders/${order.id}/complete`, { code })).status).toBe(409);
      expect((await admin.post(`/admin/orders/${order.id}/complete`)).status).toBe(200);
    });

    test('belong to one customer only', async () => {
      const order = await placeOrder();
      const stranger = await join('08031111114', 'Stranger');
      expect((await stranger.get(`/orders/${order.id}`)).status).toBe(404);
      expect((await stranger.post(`/orders/${order.id}/cancel`)).status).toBe(404);
      expect((await stranger.post(`/orders/${order.id}/pay`)).status).toBe(404);
      const report = { orderId: order.id, kind: 'other', text: 'x' };
      expect((await stranger.post('/complaints', report)).status).toBe(404);
    });
  });

  describe('running a kitchen', () => {
    test('an approved kitchen gets a new name only when an admin agrees', async () => {
      expect((await owner.patch('/vendor', { name: 'Grand Kitchen' })).body.requestedName).toBe(
        'Grand Kitchen',
      );
      expect((await anyone.get(`/vendors/${slug}`)).body.vendor.name).toBe('Test Kitchen');
      expect((await anyone.get(`/vendors/${slug}`)).text).not.toContain('Grand Kitchen');
      const waiting = (await admin.get('/admin/vendors?status=renaming')).body.vendors;
      expect(waiting.length).toBe(1);
      const decide = (body) => admin.post(`/admin/vendors/${vendorId}/name`, body);
      expect((await decide({ name: 'Old Request', accept: true })).status).toBe(409);
      expect((await decide({ name: 'Grand Kitchen', accept: true })).status).toBe(200);
      expect((await anyone.get(`/vendors/${slug}`)).body.vendor.name).toBe('Grand Kitchen');
      await owner.patch('/vendor', { name: 'Another Name' });
      await decide({ name: 'Another Name', accept: false });
      expect((await owner.get('/vendor')).body.vendor.name).toBe('Grand Kitchen');
      expect((await admin.get('/admin/summary')).body.namesWaiting).toBe(0);
    });

    test('a kitchen still waiting for approval can fix its name itself', async () => {
      const person = await join(OTHER_OWNER, 'New Owner');
      const details = {
        name: 'Mispelt',
        kind: 'restaurant',
        address: '2 Test Road',
        phone: OTHER_OWNER,
        declared: [],
      };
      await person.post('/vendor/apply', details);
      const { body } = await person.patch('/vendor', { name: 'Spelt Right' });
      expect(body.name).toBe('Spelt Right');
      expect(body.requestedName).toBe('');
    });

    test('sales count paid orders, leave out cancelled ones, and belong to one kitchen', async () => {
      await paidOrder();
      await paidOrder({ method: 'pickup', expectedTotal: 300000 });
      const cancelled = await paidOrder();
      await owner.post(`/vendor/orders/${cancelled.id}/cancel`);
      await placeOrder();
      const { today, week, days, dishes } = (await owner.get('/vendor/sales')).body;
      expect(today).toEqual({
        orders: 2,
        food: 600000,
        delivery: 50000,
        commission: 60000,
        earned: 590000,
        cancelled: 1,
      });
      expect(week).toEqual(today);
      expect(days.length).toBe(7);
      expect(days[0].earned).toBe(590000);
      expect(dishes).toEqual([{ name: 'Jollof rice', quantity: 4, sales: 600000 }]);
      const other = await openKitchen(OTHER_OWNER, 'Other Kitchen');
      expect((await other.person.get('/vendor/sales')).body.month.orders).toBe(0);
    });

    test('the kitchen gets what its sales page says, and ChopMore never pays to serve an order', async () => {
      const small = await owner.post('/vendor/items', { name: 'Water', category: 'Drinks', price: 20000 });
      const items = [{ itemId: small.body.id, quantity: 1 }];
      // Food ₦200 and delivery ₦500. Ten percent is ₦20 and the payment fee is ₦10.50.
      await paidOrder({ items, expectedTotal: 70000 });
      // Now one percent is only ₦2, so the fee is kept instead.
      await Vendor.updateOne({ _id: vendorId }, { $set: { commissionPercent: 1 } });
      const order = await placeOrder({ items, expectedTotal: 70000 });
      const reference = referenceIn(await customer.post(`/orders/${order.id}/pay`));
      paidFor.set(reference, { paid: true, amount: order.total, currency: 'NGN', fee: 1100 });
      await customer.post(`/orders/${order.id}/check-payment`);
      const { today } = (await owner.get('/vendor/sales')).body;
      expect(today.commission).toBe(2000 + 1050);
      expect(today.earned).toBe(140000 - 3050);
      // The report uses the real fee when Paystack has told us.
      expect((await Order.findOne({ _id: order.id }).lean()).paymentFee).toBe(1100);
    });

    test('owners can reply to their own reviews, and customers see it', async () => {
      const order = await paidOrder({ method: 'pickup', expectedTotal: 300000 });
      await owner.post(`/vendor/orders/${order.id}/accept`);
      await owner.post(`/vendor/orders/${order.id}/ready`);
      const { handoverCode: code } = (await customer.get(`/orders/${order.id}`)).body;
      await owner.post(`/vendor/orders/${order.id}/complete`, { code });
      await customer.post(`/orders/${order.id}/review`, { stars: 3, comment: 'Too salty' });
      const { reviews } = (await owner.get('/vendor/reviews')).body;
      const path = `/vendor/reviews/${reviews[0].id}/reply`;
      const other = await openKitchen(OTHER_OWNER, 'Other Kitchen');
      expect((await other.person.post(path, { reply: 'Not mine' })).status).toBe(404);
      expect((await owner.post(path, { reply: 'Sorry. We use less salt now.' })).status).toBe(200);
      expect((await anyone.get(`/vendors/${slug}`)).body.reviews[0].reply).toBe(
        'Sorry. We use less salt now.',
      );
      await admin.post(`/admin/reviews/${reviews[0].id}/hide`);
      expect((await anyone.get(`/vendors/${slug}`)).text).not.toContain('less salt');
      expect((await owner.post(path, { reply: 'Again' })).status).toBe(404);
    });
  });

  describe('money', () => {
    test('a payment update without the right signature changes nothing', async () => {
      const order = await placeOrder();
      const pay = await customer.post(`/orders/${order.id}/pay`);
      const reference = pay.body.payUrl.split('/').pop();
      paidFor.set(reference, { paid: true, amount: order.total, currency: 'NGN' });
      const res = await anyone.post('/payments/webhook', { reference });
      expect(res.status).toBe(401);
      expect((await customer.get(`/orders/${order.id}`)).body.status).toBe('awaiting_payment');
    });

    test('an unpaid, short or repeated update never marks an order paid twice', async () => {
      const order = await placeOrder();
      const reference = (await customer.post(`/orders/${order.id}/pay`)).body.payUrl.split('/').pop();
      await arrive(reference, order.total - 1);
      expect((await customer.get(`/orders/${order.id}`)).body.status).toBe('awaiting_payment');
      await Promise.all([arrive(reference, order.total), arrive(reference, order.total)]);
      const { status, history } = (await customer.get(`/orders/${order.id}`)).body;
      expect(status).toBe('paid');
      expect(history.filter((item) => item.status === 'paid').length).toBe(1);
      expect(refunded).toEqual([]);
    });

    test('cancelling a paid order refunds it once', async () => {
      const order = await paidOrder();
      const [a, b] = await Promise.all([
        customer.post(`/orders/${order.id}/cancel`),
        owner.post(`/vendor/orders/${order.id}/cancel`),
      ]);
      expect([a.status, b.status].sort()).toEqual([200, 409]);
      await services.runUpkeep();
      expect(refunded.length).toBe(1);
    });

    test('money that arrives after cancelling is sent back', async () => {
      const order = await placeOrder();
      const reference = (await customer.post(`/orders/${order.id}/pay`)).body.payUrl.split('/').pop();
      await customer.post(`/orders/${order.id}/cancel`);
      await arrive(reference, order.total);
      expect(refunded).toEqual([reference]);
      expect((await customer.get(`/orders/${order.id}`)).body.status).toBe('cancelled');
    });

    test('a second payment for the same order is sent back', async () => {
      const order = await placeOrder();
      const first = (await customer.post(`/orders/${order.id}/pay`)).body.payUrl.split('/').pop();
      await Order.updateOne({ _id: order.id }, { $set: { payUrlAt: new Date(0) } });
      const second = (await customer.post(`/orders/${order.id}/pay`)).body.payUrl.split('/').pop();
      expect(first === second).toBe(false);
      await arrive(first, order.total);
      await arrive(second, order.total);
      expect(refunded).toEqual([second]);
      expect((await customer.get(`/orders/${order.id}`)).body.status).toBe('paid');
    });

    test('one payment that cannot be checked does not hide the others', async () => {
      const first = await placeOrder();
      broken.add(referenceIn(await customer.post(`/orders/${first.id}/pay`)));
      await Order.updateOne({ _id: first.id }, { $set: { payUrlAt: new Date(0) } });
      const good = referenceIn(await customer.post(`/orders/${first.id}/pay`));
      const other = await placeOrder();
      const otherReference = referenceIn(await customer.post(`/orders/${other.id}/pay`));
      const unsure = await placeOrder();
      broken.add(referenceIn(await customer.post(`/orders/${unsure.id}/pay`)));
      paidFor.set(good, { paid: true, amount: first.total, currency: 'NGN' });
      paidFor.set(otherReference, { paid: true, amount: other.total, currency: 'NGN' });
      const old = new Date(Date.now() - 2 * 60 * 60 * 1000);
      await mongoose.connection.collection('orders').updateMany({}, { $set: { createdAt: old } });
      await services.runUpkeep();
      const statusOf = async (order) => (await customer.get(`/orders/${order.id}`)).body.status;
      expect(await statusOf(first)).toBe('paid');
      expect(await statusOf(other)).toBe('paid');
      expect(await statusOf(unsure)).toBe('awaiting_payment');
    });

    test('a second payment is returned even when nobody told us about it', async () => {
      const order = await placeOrder();
      const first = referenceIn(await customer.post(`/orders/${order.id}/pay`));
      await Order.updateOne({ _id: order.id }, { $set: { payUrlAt: new Date(0) } });
      const second = referenceIn(await customer.post(`/orders/${order.id}/pay`));
      await arrive(first, order.total);
      paidFor.set(second, { paid: true, amount: order.total, currency: 'NGN' });
      const old = new Date(Date.now() - 20 * 60 * 1000);
      await mongoose.connection.collection('orders').updateMany({}, { $set: { createdAt: old } });
      await services.runUpkeep();
      await services.runUpkeep();
      expect(refunded).toEqual([second]);
    });

    test('a payment of the wrong amount is listed for an admin', async () => {
      const order = await placeOrder();
      const reference = referenceIn(await customer.post(`/orders/${order.id}/pay`));
      await arrive(reference, 100);
      const { wrongPayments } = (await admin.get('/admin/refunds')).body;
      expect(wrongPayments).toEqual([{ orderRef: order.ref, reference, paid: 100, expected: order.total }]);
    });

    test('a refund that fails is tried again, then handed to an admin', async () => {
      refundsWork = false;
      const order = await paidOrder();
      await owner.post(`/vendor/orders/${order.id}/cancel`);
      await services.runUpkeep();
      await services.runUpkeep();
      await services.runUpkeep();
      const { refunds } = (await admin.get('/admin/refunds')).body;
      expect(refunds[0].status).toBe('failed');
      expect(lines.join('')).toContain('alert: a refund needs help');
      refundsWork = true;
      await admin.post(`/admin/refunds/${refunds[0].id}/retry`);
      expect(refunded.length).toBe(1);
    });

    test('a missed payment update is found later, and unpaid orders expire', async () => {
      const paid = await placeOrder();
      const reference = (await customer.post(`/orders/${paid.id}/pay`)).body.payUrl.split('/').pop();
      paidFor.set(reference, { paid: true, amount: paid.total, currency: 'NGN' });
      const unpaid = await placeOrder();
      const old = new Date(Date.now() - 2 * 60 * 60 * 1000);
      await mongoose.connection.collection('orders').updateMany({}, { $set: { createdAt: old } });
      await services.runUpkeep();
      expect((await customer.get(`/orders/${paid.id}`)).body.status).toBe('paid');
      expect((await customer.get(`/orders/${unpaid.id}`)).body.status).toBe('cancelled');
      expect(await Refund.countDocuments({})).toBe(0);
    });
  });

  describe('Ahmars Food, the first kitchen', () => {
    const findIt = () => Vendor.findOne({ slug: 'ahmars-food' }).lean();

    test('arrives with its menu, hidden until its hygiene visit', async () => {
      expect((await anyone.get('/vendors/ahmars-food')).status).toBe(404);
      const vendor = await findIt();
      expect(vendor.status).toBe('submitted');
      expect(vendor.hygieneCheckedOn).toBe(undefined);
      await addAhmarsFood({ Vendor, MenuItem, Photo });
      expect(await MenuItem.countDocuments({ vendorId: vendor._id })).toBe(12);
    });

    test('is shown first once approved, with photos of its dishes', async () => {
      const { _id } = await findIt();
      const approval = { checked: POINTS, commissionPercent: 5, paystackSubaccount: 'ACCT_a' };
      expect((await admin.post(`/admin/vendors/${_id}/approve`, approval)).status).toBe(200);
      const home = (await anyone.get('/vendors')).body;
      expect(home.vendors.map((item) => item.name)).toEqual(['Ahmars Food', 'Test Kitchen']);
      expect(home.dishes.length).toBe(8);
      expect(home.dishes[0].vendorSlug).toBe('ahmars-food');
      const photo = await anyone.get(`/photos/${home.dishes[0].photoId}`);
      expect(photo.headers['content-type']).toContain('image/jpeg');
      const page = await anyone.get('/vendors/ahmars-food');
      expect(page.body.items.find((item) => item.name === 'Table Water').price).toBe(30000);
      expect(page.text).not.toContain('8114077101');
    });

    test('can be given to one owner, who must already have an account', async () => {
      const audit = { record: async () => {} };
      const give = (phone) => setOwner({ models: { User, Vendor }, audit, slug: 'ahmars-food', phone });
      await expect(give('2348039999999')).rejects.toThrow('sign up first');
      await expect(give('2348030000001')).rejects.toThrow('sign up first');
      await give('2348030000003');
      expect((await customer.get('/vendor')).body.vendor.name).toBe('Ahmars Food');
      await expect(give('2348030000003')).rejects.toThrow('already has an owner');
    });
  });

  test('complaints reach the admin, and the reply reaches the customer', async () => {
    const order = await paidOrder();
    const report = { orderId: order.id, kind: 'hygiene', text: 'Hair in the food' };
    expect((await customer.post('/complaints', report)).status).toBe(201);
    expect(lines.join('')).toContain('alert: a hygiene complaint');
    const { complaints } = (await admin.get('/admin/complaints')).body;
    await admin.post(`/admin/complaints/${complaints[0].id}/close`, { reply: 'We are visiting today.' });
    expect((await customer.get('/complaints')).body.complaints[0].reply).toBe('We are visiting today.');
  });

  test('old orders lose their personal details', async () => {
    const order = await placeOrder();
    await customer.post(`/orders/${order.id}/cancel`);
    const old = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000);
    await mongoose.connection.collection('orders').updateMany({}, { $set: { updatedAt: old } });
    await services.runUpkeep();
    expect(JSON.stringify(await Order.findOne({ _id: order.id }).lean())).not.toContain('Secret Street');
  });

  test('no personal details in the logs or the audit trail', async () => {
    const order = await paidOrder({ note: 'No pepper for Amina' });
    await owner.post(`/vendor/orders/${order.id}/accept`);
    await admin.get(`/admin/orders?ref=${order.ref}`);
    await customer.post('/complaints', { orderId: order.id, kind: 'late', text: 'Amina is waiting' });
    const trail = JSON.stringify(await AuditLog.find({}).lean());
    expect(await AuditLog.countDocuments({ action: 'order.paid' })).toBe(1);
    expect((await City.findOne({ slug: 'lafia' }).lean()).isOpen).toBe(true);
    for (const secret of ['Amina', '8030000003', 'Secret Street', 'pepper', PASSWORD, order.ref]) {
      expect(lines.join('')).not.toContain(secret);
      expect(trail).not.toContain(secret);
    }
  });
});
