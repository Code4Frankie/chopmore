import { Complaint } from '../models/Complaint.js';
import { Order } from '../models/Order.js';
import { Refund } from '../models/Refund.js';
import { DAY, MINUTE } from '../utils/common.js';
import { describeError } from '../utils/logger.js';

const UNPAID_MINUTES = 60;
const KEEP_DETAILS_DAYS = 30;
const KEEP_REPORTS_DAYS = 180;
const REMOVED = 'Removed after 180 days';
const BATCH = 100;

// Tidies up anything a crash or a missed webhook left behind. Safe to run at any time,
// and safe when two copies of the API run it together.
export function createUpkeep({ logger, payments, audit }) {
  const system = { source: 'script' };

  // Looks for payments we were never told about, including a second one on a paid order.
  async function findMissedPayments() {
    const orders = await Order.find({
      $or: [{ paidReference: { $exists: false } }, { 'paymentReferences.1': { $exists: true } }],
      'paymentReferences.0': { $exists: true },
      createdAt: { $lt: new Date(Date.now() - 10 * MINUTE), $gt: new Date(Date.now() - 2 * DAY) },
    })
      // Longest without a check first, so nobody is left waiting behind a long queue.
      .sort({ lastCheckedAt: 1 })
      .limit(BATCH)
      .lean();
    for (const order of orders) {
      await payments.confirmAll(order);
      await Order.updateOne(
        { _id: order._id },
        { $set: { lastCheckedAt: new Date() } },
        { timestamps: false },
      );
    }
  }

  async function cancelUnpaid() {
    const orders = await Order.find({
      status: 'awaiting_payment',
      createdAt: { $lt: new Date(Date.now() - UNPAID_MINUTES * MINUTE) },
    })
      .sort({ lastCheckedAt: 1 })
      .limit(BATCH)
      .lean();
    for (const order of orders) {
      // Not cancelled while we cannot tell whether it was paid.
      if (!(await payments.confirmAll(order))) continue;
      const result = await Order.updateOne(
        { _id: order._id, status: 'awaiting_payment' },
        {
          $set: { status: 'cancelled', cancelledBy: 'system' },
          $push: { history: { status: 'cancelled', at: new Date() } },
        },
      );
      if (result.modifiedCount === 1) await audit(system, 'order.expired', 'Order', order._id, ['status']);
    }
  }

  async function finishRefunds() {
    // A refund stuck half-way for 15 minutes is tried again. Paystack will not refund the same
    // payment in full twice.
    await Refund.updateMany(
      { status: 'sending', updatedAt: { $lt: new Date(Date.now() - 15 * MINUTE) } },
      { $set: { status: 'due' } },
    );
    const due = await Refund.find({ status: 'due' }).limit(BATCH).lean();
    for (const refund of due) await payments.sendRefund(refund);

    const cancelled = await Order.find({
      status: 'cancelled',
      paidReference: { $exists: true },
      updatedAt: { $gt: new Date(Date.now() - 2 * DAY) },
    })
      .limit(BATCH)
      .lean();
    for (const order of cancelled) {
      if (!(await Refund.exists({ paymentReference: order.paidReference })))
        await payments.refundOrder(order);
    }
  }

  async function removeOldDetails() {
    const result = await Order.updateMany(
      {
        detailsRemoved: false,
        updatedAt: { $lt: new Date(Date.now() - KEEP_DETAILS_DAYS * DAY) },
      },
      { $set: { customerName: '', customerPhone: '', address: '', note: '', detailsRemoved: true } },
    );
    if (result.modifiedCount > 0) await audit(system, 'order.detailsremoved', 'Order');
    const reports = await Complaint.updateMany(
      {
        status: 'closed',
        text: { $ne: REMOVED },
        updatedAt: { $lt: new Date(Date.now() - KEEP_REPORTS_DAYS * DAY) },
      },
      { $set: { text: REMOVED, reply: '' } },
    );
    if (reports.modifiedCount > 0) await audit(system, 'complaint.detailsremoved', 'Complaint');
  }

  return async function runUpkeep() {
    for (const job of [findMissedPayments, cancelUnpaid, finishRefunds, removeOldDetails]) {
      try {
        await job();
      } catch (error) {
        logger.error('upkeep job failed', describeError(error));
      }
    }
  };
}
