import { hmac, sameText } from '../utils/common.js';

// Paystack's local price in kobo: 1.5% plus ₦100, no ₦100 under ₦2,500, never more than ₦2,000.
// From paystack.com/pricing on 31 December 2026. Cards from abroad cost more.
export function paymentFee(total) {
  const flat = total < 250000 ? 0 : 10000;
  return Math.min(Math.ceil((total * 15) / 1000) + flat, 200000);
}

// ChopMore's share of an order. It is never less than the payment fee ChopMore has to pay.
export const commissionFor = (foodTotal, total, percent) =>
  Math.max(Math.round((foodTotal * percent) / 100), paymentFee(total));

const API = 'https://api.paystack.co';
const TIMEOUT_MS = 15000;

// Reads "t=123,v1=keyid:signature". There can be more than one v1 while a key is being changed.
// Messages older than five minutes are refused, as Paystack advises.
export function isPaystackSignature(header, rawBody, secret, now = Date.now()) {
  if (!header || !rawBody || !secret) return false;
  const parts = String(header)
    .split(',')
    .map((part) => part.trim());
  const time = parts.find((part) => part.startsWith('t='))?.slice(2);
  if (!/^\d+$/.test(time || '')) return false;
  if (Math.abs(now / 1000 - Number(time)) > 300) return false;
  const expected = hmac('sha512', secret, Buffer.concat([Buffer.from(`${time}.`), rawBody]));
  return parts
    .filter((part) => part.startsWith('v1='))
    .some((part) => sameText(part.slice(part.indexOf(':') + 1), expected));
}

function createPaystack({ paystack, webUrl }, fetcher) {
  async function call(path, body) {
    const res = await fetcher(`${API}${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${paystack.secretKey}`, 'Content-Type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const answer = await res.json().catch(() => ({}));
    if (!res.ok || !answer.status) {
      throw Object.assign(new Error('Payment provider refused the request'), { status: res.status });
    }
    return answer.data;
  }

  return {
    name: 'paystack',
    needsSubaccount: true,
    // The vendor's share goes straight to the vendor. Only the commission comes to ChopMore.
    async start({ reference, amount, commission, subaccount, orderId }) {
      const data = await call('/transaction/initialize', {
        email: paystack.receiptEmail,
        amount,
        currency: 'NGN',
        reference,
        subaccount,
        transaction_charge: commission,
        // ChopMore pays Paystack's fee out of its commission.
        bearer: 'account',
        callback_url: `${webUrl}/order?id=${orderId}`,
      });
      return data.authorization_url;
    },
    async check(reference) {
      let data;
      try {
        data = await call(`/transaction/verify/${encodeURIComponent(reference)}`);
      } catch (error) {
        // Paystack has never heard of it: the payment page did not open, so nothing was paid.
        if ([400, 404].includes(error.status)) return { paid: false };
        throw error;
      }
      return {
        paid: data.status === 'success',
        amount: data.amount,
        currency: data.currency,
        fee: data.fees,
      };
    },
    async refund({ reference }) {
      await call('/refund', { transaction: reference });
      return 'sent';
    },
    readWebhook(req) {
      if (!isPaystackSignature(req.get('paystack-signature'), req.rawBody, paystack.webhookSecret))
        return null;
      const { event, data } = req.body || {};
      if (event === 'charge.success') return { type: 'paid', reference: String(data?.reference) };
      const outcome = { 'refund.processed': 'done', 'refund.failed': 'failed' }[event];
      if (outcome) {
        return { type: 'refund', outcome, reference: String(data?.transaction_reference) };
      }
      return { type: 'ignored' };
    },
  };
}

// Takes no real money. Payments are remembered only while the API is running.
function createDemo({ webUrl }) {
  const payments = new Map();
  return {
    name: 'demo',
    needsSubaccount: false,
    async start({ reference, amount, orderId }) {
      payments.set(reference, { paid: false, amount, currency: 'NGN' });
      return `${webUrl}/pay-demo?reference=${reference}&id=${orderId}`;
    },
    async check(reference) {
      return payments.get(reference) || { paid: false };
    },
    async refund() {
      return 'done';
    },
    readWebhook: () => null,
    markPaid(reference) {
      const payment = payments.get(reference);
      if (payment) payment.paid = true;
      return Boolean(payment);
    },
  };
}

export function createPaymentProvider(config, fetcher = fetch) {
  if (config.paymentProvider === 'paystack') return createPaystack(config, fetcher);
  if (config.paymentProvider === 'demo') return createDemo(config);
  return null;
}
