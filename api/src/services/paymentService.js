import { Order } from '../models/Order.js';
import { Refund } from '../models/Refund.js';
import { Vendor } from '../models/Vendor.js';
import { AppError } from '../utils/AppError.js';
import { MINUTE, conflict, missing } from '../utils/common.js';
import { describeError } from '../utils/logger.js';
import { visibleVendors } from './vendorService.js';

const PAY_LINK_MINUTES = 30;

export function createPaymentService({ logger, provider, audit, alerts }) {
  const system = { source: 'script' };
  const notReady = () => new AppError(503, 'NOT_READY', 'Payments are not open yet. Please check back soon.');

  // Safe to call again: a refund already on its way is never sent twice.
  async function sendRefund(refund) {
    const claimed = await Refund.findOneAndUpdate(
      { _id: refund._id, status: 'due' },
      { $set: { status: 'sending' }, $inc: { tries: 1 } },
      { returnDocument: 'after' },
    ).lean();
    if (!claimed || !provider) return;
    try {
      const status = await provider.refund({ reference: claimed.paymentReference });
      await Refund.updateOne({ _id: claimed._id, status: 'sending' }, { $set: { status } });
      await audit(system, 'refund.sent', 'Refund', claimed._id);
    } catch (error) {
      logger.error('refund not sent', describeError(error));
      // An admin decides after three tries.
      const status = claimed.tries >= 3 ? 'failed' : 'due';
      await Refund.updateOne({ _id: claimed._id, status: 'sending' }, { $set: { status } });
      if (status === 'failed') alerts.now('a refund needs help');
    }
  }

  async function refundPayment(order, paymentReference) {
    await Refund.updateOne(
      { paymentReference },
      { $setOnInsert: { orderId: order._id, amount: order.total, status: 'due', tries: 0 } },
      { upsert: true },
    );
    const refund = await Refund.findOne({ paymentReference }).lean();
    await audit(system, 'refund.due', 'Refund', refund._id);
    await sendRefund(refund);
  }

  // Cancels an order the kitchen has not started, and sends the money back.
  async function stopPaidOrder(order) {
    const stopped = await Order.findOneAndUpdate(
      { _id: order._id, status: 'paid' },
      {
        $set: { status: 'cancelled', cancelledBy: 'system' },
        $push: { history: { status: 'cancelled', at: new Date() } },
      },
      { returnDocument: 'after' },
    ).lean();
    if (!stopped) return;
    await audit(system, 'order.cancelled', 'Order', order._id, ['status']);
    await refundPayment(stopped, stopped.paidReference);
  }

  // Checks each payment on its own, so one failure cannot hide another. True if all were checked.
  async function confirmAll(order) {
    let allChecked = true;
    for (const reference of order.paymentReferences) {
      try {
        await confirm(reference);
      } catch (error) {
        allChecked = false;
        logger.error('payment not checked', describeError(error));
      }
    }
    return allChecked;
  }

  // Always asks the provider directly. A webhook is only a hint that it is time to ask.
  async function confirm(reference) {
    if (!provider) return;
    const order = await Order.findOne({ paymentReferences: reference }).lean();
    if (!order || order.paidReference === reference) return;
    if (await Refund.exists({ paymentReference: reference })) return;
    const payment = await provider.check(reference);
    if (!payment.paid) return;
    if (payment.amount !== order.total || payment.currency !== 'NGN') {
      const noted = await Order.updateOne(
        { _id: order._id, problemReference: { $exists: false } },
        { $set: { problemReference: reference, problemAmount: payment.amount } },
      );
      if (noted.modifiedCount === 1) {
        await audit(system, 'payment.mismatch', 'Order', order._id);
        alerts.now('a payment amount does not match its order');
      }
      return;
    }

    const unpaid = { _id: order._id, paidReference: { $exists: false } };
    const paidNow = {
      paidReference: reference,
      paidAt: new Date(),
      ...(Number.isInteger(payment.fee) ? { paymentFee: payment.fee } : {}),
    };
    const paid = await Order.findOneAndUpdate(
      { ...unpaid, status: 'awaiting_payment' },
      { $set: { ...paidNow, status: 'paid' }, $push: { history: { status: 'paid', at: new Date() } } },
      { returnDocument: 'after' },
    ).lean();
    if (paid) {
      await audit(system, 'order.paid', 'Order', order._id, ['status']);
      // The kitchen was suspended while the customer was paying.
      const vendor = await Vendor.findOne({ _id: order.vendorId }).lean();
      if (vendor?.status !== 'approved') await stopPaidOrder(paid);
      return;
    }
    // Paid after it was cancelled.
    await Order.updateOne({ ...unpaid, status: 'cancelled' }, { $set: paidNow });
    const latest = await Order.findOne({ _id: order._id }).lean();
    const isSecondPayment = latest.paidReference !== reference;
    if (isSecondPayment || latest.status === 'cancelled') await refundPayment(latest, reference);
  }

  return {
    needsSubaccount: Boolean(provider?.needsSubaccount),
    confirm,
    confirmAll,
    stopPaidOrder,
    sendRefund,
    refundOrder: (order) => refundPayment(order, order.paidReference),

    async start(ctx, id) {
      if (!provider) throw notReady();
      const order = await Order.findOne({ _id: id, customerId: ctx.user._id }).lean();
      if (!order) throw missing();
      if (order.status !== 'awaiting_payment') throw conflict('This order is not waiting for payment.');
      const vendor = await Vendor.findOne({ ...visibleVendors(), _id: order.vendorId }).lean();
      if (!vendor) throw conflict('This kitchen is not taking orders now. Please cancel this order.');
      if (order.payUrl && Date.now() - order.payUrlAt.getTime() < PAY_LINK_MINUTES * MINUTE) {
        return { payUrl: order.payUrl };
      }
      const reference = `${order.ref}-${order.paymentReferences.length + 1}`;
      // Saved before the customer can pay, so a payment can always be matched to its order.
      const saved = await Order.updateOne(
        {
          _id: order._id,
          status: 'awaiting_payment',
          paymentReferences: { $size: order.paymentReferences.length },
        },
        { $push: { paymentReferences: reference } },
      );
      if (saved.modifiedCount !== 1) throw conflict('Your payment is already opening. Please try again.');
      const payUrl = await provider.start({
        reference,
        orderId: String(order._id),
        amount: order.total,
        commission: order.commission,
        subaccount: vendor.paystackSubaccount,
      });
      await Order.updateOne({ _id: order._id }, { $set: { payUrl, payUrlAt: new Date() } });
      await audit(ctx, 'payment.started', 'Order', order._id);
      return { payUrl };
    },

    // The customer came back from the payment page.
    async refresh(ctx, id) {
      const order = await Order.findOne({ _id: id, customerId: ctx.user._id }).lean();
      if (!order) throw missing();
      await confirmAll(order);
      return { status: (await Order.findOne({ _id: id }).lean()).status };
    },

    async webhook(req) {
      const event = provider?.readWebhook(req);
      if (!event) throw new AppError(401, 'NOT_ACCEPTED', 'Not accepted.');
      if (event.type === 'paid') await confirm(event.reference);
      if (event.type === 'refund') {
        const result = await Refund.findOneAndUpdate(
          { paymentReference: event.reference, status: { $ne: 'done' } },
          { $set: { status: event.outcome } },
          { returnDocument: 'after' },
        ).lean();
        if (result) await audit(system, 'refund.updated', 'Refund', result._id, ['status']);
        if (result && event.outcome === 'failed') alerts.now('a refund needs help');
      }
      return { received: true };
    },

    async demoPay(ctx, reference) {
      const order = await Order.findOne({ paymentReferences: reference, customerId: ctx.user._id }).lean();
      if (!order || !provider.markPaid(reference)) throw missing();
      await confirm(reference);
      return { id: order._id };
    },
  };
}
