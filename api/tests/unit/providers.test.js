import { createHmac } from 'node:crypto';
import { describe, expect, test } from '@jest/globals';
import {
  commissionFor,
  createPaymentProvider,
  isPaystackSignature,
  paymentFee,
} from '../../src/services/paymentProvider.js';
import { cleanJpeg } from '../../src/services/photoService.js';
import { createSms } from '../../src/services/smsService.js';
import { lagosMidnight, lagosNow, toPhone } from '../../src/utils/common.js';

const SECRET = 'whsec_test-only';
const NOW = String(Math.floor(Date.now() / 1000));
const body = Buffer.from('{"event":"charge.success"}');
const sign = (secret = SECRET, time = NOW) =>
  `t=${time},v1=key1:${createHmac('sha512', secret).update(`${time}.`).update(body).digest('hex')}`;

const paystackConfig = {
  paymentProvider: 'paystack',
  webUrl: 'https://chopmore.example',
  paystack: { secretKey: 'sk', webhookSecret: SECRET, receiptEmail: 'pay@chopmore.example' },
};

describe('Paystack', () => {
  test('accepts only a signature made with our secret over the exact message', () => {
    expect(isPaystackSignature(sign(), body, SECRET)).toBe(true);
    expect(isPaystackSignature(sign('other'), body, SECRET)).toBe(false);
    expect(isPaystackSignature(sign(), Buffer.from('{}'), SECRET)).toBe(false);
    expect(isPaystackSignature(sign(SECRET, String(Number(NOW) - 400)), body, SECRET)).toBe(false);
    for (const header of [undefined, '', 't=1', 'v1=key1:abc', 't=x,v1=key1:abc']) {
      expect(isPaystackSignature(header, body, SECRET)).toBe(false);
    }
  });

  test('sends the vendor share to the vendor and no customer details', async () => {
    const calls = [];
    const provider = createPaymentProvider(paystackConfig, async (url, options) => {
      calls.push({ url, body: JSON.parse(options.body) });
      return { ok: true, json: async () => ({ status: true, data: { authorization_url: 'https://pay' } }) };
    });
    const url = await provider.start({
      reference: 'CM-ABCDEFGH-1',
      amount: 200000,
      commission: 15000,
      subaccount: 'ACCT_x',
      orderId: 'o1',
    });
    expect(url).toBe('https://pay');
    expect(calls[0].body).toEqual({
      email: 'pay@chopmore.example',
      amount: 200000,
      currency: 'NGN',
      reference: 'CM-ABCDEFGH-1',
      subaccount: 'ACCT_x',
      transaction_charge: 15000,
      bearer: 'account',
      callback_url: 'https://chopmore.example/order?id=o1',
    });
  });

  test('its fee follows the published prices', () => {
    expect(paymentFee(30000)).toBe(450);
    expect(paymentFee(249999)).toBe(3750);
    expect(paymentFee(250000)).toBe(13750);
    expect(paymentFee(460000)).toBe(16900);
    expect(paymentFee(50000000)).toBe(200000);
  });

  test('commission is the agreed percent, or the payment fee when that is more', () => {
    expect(commissionFor(400000, 460000, 10)).toBe(40000);
    expect(commissionFor(70000, 250000, 10)).toBe(13750);
    expect(commissionFor(400000, 460000, 0)).toBe(16900);
  });

  test('fails loudly when Paystack refuses', async () => {
    const provider = createPaymentProvider(paystackConfig, async () => ({
      ok: false,
      json: async () => ({}),
    }));
    await expect(provider.check('CM-1')).rejects.toThrow('refused');
  });

  test('treats a payment Paystack has never heard of as unpaid', async () => {
    const provider = createPaymentProvider(paystackConfig, async () => ({
      ok: false,
      status: 404,
      json: async () => ({}),
    }));
    expect((await provider.check('CM-1')).paid).toBe(false);
  });
});

test('Termii messages use the route for one-time codes', async () => {
  const calls = [];
  const config = {
    smsProvider: 'termii',
    termii: { apiKey: 'k', baseUrl: 'https://sms.example/', sender: 'ChopMore' },
  };
  await createSms(config, async (url, options) => {
    calls.push({ url, body: JSON.parse(options.body) });
    return { ok: true };
  }).send('2348030000000', 'hello');
  expect(calls[0].url).toBe('https://sms.example/api/sms/send');
  expect(calls[0].body.channel).toBe('dnd');
});

describe('photos', () => {
  const segment = (marker, content) => {
    const head = Buffer.from([0xff, marker, 0, 0]);
    head.writeUInt16BE(content.length + 2, 2);
    return Buffer.concat([head, Buffer.from(content)]);
  };
  const start = Buffer.from([0xff, 0xd8]);
  const end = Buffer.from([0xff, 0xd9]);
  const picture = [segment(0xc0, 'frame'), segment(0xda, 'scan'), Buffer.from([1, 2, 3]), end];

  test('lose their location, comments and anything after the picture', () => {
    const extra = segment(0xe1, 'GPS-of-home');
    const cleaned = cleanJpeg(
      Buffer.concat([start, extra, segment(0xfe, 'note'), ...picture, start, extra, end]),
    );
    expect(cleaned.equals(Buffer.concat([start, ...picture]))).toBe(true);
  });

  test('other files are refused, whatever they claim to be', () => {
    const files = [Buffer.from('<svg onload=alert(1)>'), Buffer.from('GIF89a'), Buffer.alloc(0), {}, start];
    files.push(Buffer.concat([start, segment(0xe1, 'no picture')]));
    for (const file of files) expect(() => cleanJpeg(file)).toThrow('JPEG');
  });
});

test('one phone is one phone, however it is typed', () => {
  for (const typed of ['08030000000', '2348030000000', '+2348030000000']) {
    expect(toPhone(typed)).toBe('2348030000000');
  }
});

test('a sales day starts at midnight in Lafia', () => {
  const late = lagosMidnight(Date.parse('2027-01-03T23:30:00Z'));
  expect(late.toISOString()).toBe('2027-01-03T23:00:00.000Z');
  const early = lagosMidnight(Date.parse('2027-01-03T22:30:00Z'));
  expect(early.toISOString()).toBe('2027-01-02T23:00:00.000Z');
});

test('opening hours follow the clock in Lafia', () => {
  expect(lagosNow(new Date('2027-01-03T23:30:00Z'))).toEqual({ day: 1, time: '00:30' });
});
