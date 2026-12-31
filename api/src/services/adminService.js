import { AuditLog } from '../models/AuditLog.js';
import { City } from '../models/City.js';
import { MenuItem } from '../models/MenuItem.js';
import { Order } from '../models/Order.js';
import { Refund } from '../models/Refund.js';
import { Review } from '../models/Review.js';
import { Vendor } from '../models/Vendor.js';
import { AppError } from '../utils/AppError.js';
import { DAY, conflict, missing } from '../utils/common.js';
import { paymentFee } from './paymentProvider.js';

const HYGIENE_DAYS = 180;
const MOST_ORDERS_IN_REPORT = 20000;

const showVendor = (vendor) => ({
  id: vendor._id,
  slug: vendor.slug,
  name: vendor.name,
  kind: vendor.kind,
  about: vendor.about,
  address: vendor.address,
  phone: vendor.phone,
  status: vendor.status,
  statusReason: vendor.statusReason,
  requestedName: vendor.requestedName,
  declared: vendor.declared,
  hygieneCheckedOn: vendor.hygieneCheckedOn,
  hygieneExpiresOn: vendor.hygieneExpiresOn,
  commissionPercent: vendor.commissionPercent,
  paystackSubaccount: vendor.paystackSubaccount,
});

export function createAdminService({ audit, alerts, payments }) {
  async function change(ctx, id, from, set, action) {
    const vendor = await Vendor.findOneAndUpdate(
      { _id: id, status: { $in: from } },
      { $set: set },
      { returnDocument: 'after' },
    ).lean();
    if (!vendor) {
      if (await Vendor.exists({ _id: id })) throw conflict('That cannot be done at this stage.');
      throw missing();
    }
    await audit(ctx, action, 'Vendor', vendor._id, Object.keys(set));
    return showVendor(vendor);
  }

  return {
    async vendors(ctx, { status = 'submitted' }) {
      const filter = status === 'renaming' ? { requestedName: { $nin: ['', null] } } : { status };
      const vendors = await Vendor.find(filter).sort({ createdAt: 1 }).limit(200).lean();
      return { vendors: vendors.map(showVendor) };
    },

    // Also used to renew an approved vendor after a new visit.
    async approve(ctx, id, { commissionPercent, paystackSubaccount }) {
      if (payments.needsSubaccount && !paystackSubaccount) {
        throw new AppError(400, 'CHECK_INPUT', 'Enter the Paystack subaccount code. It starts with ACCT_.');
      }
      const now = Date.now();
      return change(
        ctx,
        id,
        ['submitted', 'approved', 'suspended'],
        {
          status: 'approved',
          statusReason: '',
          commissionPercent,
          ...(paystackSubaccount ? { paystackSubaccount } : {}),
          hygieneCheckedOn: new Date(now),
          hygieneExpiresOn: new Date(now + HYGIENE_DAYS * DAY),
        },
        'vendor.approved',
      );
    },
    reject: (ctx, id, { reason }) =>
      change(ctx, id, ['submitted'], { status: 'rejected', statusReason: reason }, 'vendor.rejected'),
    // Orders the kitchen has not started are cancelled and refunded. Food already being made is
    // left for an admin to judge.
    async suspend(ctx, id, { reason }) {
      const vendor = await change(
        ctx,
        id,
        ['approved'],
        { status: 'suspended', statusReason: reason, isAcceptingOrders: false },
        'vendor.suspended',
      );
      const waiting = await Order.find({ vendorId: id, status: 'paid' }).limit(500).lean();
      for (const order of waiting) await payments.stopPaidOrder(order);
      return vendor;
    },

    async setCity(ctx, slug, { isOpen }) {
      const city = await City.findOneAndUpdate(
        { slug },
        { $set: { isOpen } },
        { returnDocument: 'after' },
      ).lean();
      if (!city) throw missing();
      await audit(ctx, isOpen ? 'city.opened' : 'city.closed', 'City', city._id, ['isOpen']);
      return { slug: city.slug, name: city.name, isOpen: city.isOpen };
    },

    // `name` is the one the admin was looking at, in case the kitchen has changed it since.
    async decideName(ctx, id, { name, accept }) {
      const vendor = await Vendor.findOneAndUpdate(
        { _id: id, requestedName: name },
        { $set: { requestedName: '', ...(accept ? { name } : {}) } },
        { returnDocument: 'after' },
      ).lean();
      if (!vendor) throw conflict('That request has changed. Refresh to see it.');
      await audit(ctx, accept ? 'vendor.nameaccepted' : 'vendor.namerefused', 'Vendor', vendor._id, ['name']);
      return showVendor(vendor);
    },

    async summary() {
      const [waiting, approved, items, refundsNeedingHelp, wrongPayments, namesWaiting, city] =
        await Promise.all([
          Vendor.countDocuments({ status: 'submitted' }),
          Vendor.countDocuments({ status: 'approved' }),
          MenuItem.countDocuments({ isDeleted: false }),
          Refund.countDocuments({ status: 'failed' }),
          Order.countDocuments({ problemReference: { $exists: true } }),
          Vendor.countDocuments({ requestedName: { $nin: ['', null] } }),
          City.findOne({ slug: 'lafia' }).lean(),
        ]);
      return {
        vendorsWaiting: waiting,
        vendorsApproved: approved,
        menuItems: items,
        refundsNeedingHelp,
        wrongPayments,
        namesWaiting,
        cityIsOpen: Boolean(city?.isOpen),
      };
    },

    // Totals per vendor, for checking against the payment provider's own report.
    async payouts(ctx, { from, to }) {
      const start = new Date(from);
      const end = new Date(to);
      if (!(end > start) || end - start > 92 * DAY) {
        throw new AppError(400, 'CHECK_INPUT', 'Choose a period of up to three months.');
      }
      alerts.note('report.viewed');
      await audit(ctx, 'report.viewed', 'Order');
      const orders = await Order.find({ paidAt: { $gte: start, $lt: end } })
        .limit(MOST_ORDERS_IN_REPORT + 1)
        .lean();
      if (orders.length > MOST_ORDERS_IN_REPORT) throw conflict('Too many orders. Choose a shorter period.');
      const rows = new Map();
      for (const order of orders) {
        const key = String(order.vendorId);
        const row = rows.get(key) || {
          vendorName: order.vendorName,
          orders: 0,
          sales: 0,
          commission: 0,
          paymentFees: 0,
          chopmoreKeeps: 0,
          vendorShare: 0,
          cancelledOrders: 0,
          cancelledValue: 0,
        };
        if (order.status === 'cancelled') {
          row.cancelledOrders += 1;
          row.cancelledValue += order.total;
        } else {
          row.orders += 1;
          row.sales += order.total;
          const fee = order.paymentFee ?? paymentFee(order.total);
          row.commission += order.commission;
          row.paymentFees += fee;
          row.chopmoreKeeps += order.commission - fee;
          row.vendorShare += order.total - order.commission;
        }
        rows.set(key, row);
      }
      return { rows: [...rows.values()].sort((a, b) => b.sales - a.sales) };
    },

    async refunds() {
      const list = await Refund.find({ status: { $ne: 'done' } })
        .sort({ createdAt: 1 })
        .limit(100)
        .lean();
      const orders = await Order.find({ _id: { $in: list.map((item) => item.orderId) } }).lean();
      const wrong = await Order.find({ problemReference: { $exists: true } })
        .sort({ createdAt: -1 })
        .limit(100)
        .lean();
      const refs = new Map(orders.map((order) => [String(order._id), order.ref]));
      return {
        wrongPayments: wrong.map((order) => ({
          orderRef: order.ref,
          reference: order.problemReference,
          paid: order.problemAmount,
          expected: order.total,
        })),
        refunds: list.map((item) => ({
          id: item._id,
          orderRef: refs.get(String(item.orderId)),
          amount: item.amount,
          status: item.status,
        })),
      };
    },
    async retryRefund(ctx, id) {
      const refund = await Refund.findOneAndUpdate(
        { _id: id, status: 'failed' },
        { $set: { status: 'due', tries: 0 } },
        { returnDocument: 'after' },
      ).lean();
      if (!refund) throw missing();
      await audit(ctx, 'refund.retried', 'Refund', refund._id);
      await payments.sendRefund(refund);
      return { message: 'Refund sent again.' };
    },

    async hideReview(ctx, id) {
      const review = await Review.findOneAndUpdate(
        { _id: id, isHidden: false },
        { $set: { isHidden: true } },
      ).lean();
      if (!review) throw missing();
      await Vendor.updateOne({ _id: review.vendorId }, { $inc: { starTotal: -review.stars, starCount: -1 } });
      await audit(ctx, 'review.hidden', 'Review', review._id);
      return { message: 'Review hidden.' };
    },
    async reviews() {
      const reviews = await Review.find({ isHidden: false }).sort({ createdAt: -1 }).limit(100).lean();
      return {
        reviews: reviews.map((r) => ({
          id: r._id,
          stars: r.stars,
          comment: r.comment,
          reply: r.reply,
          createdAt: r.createdAt,
        })),
      };
    },

    async audit(ctx, { before }) {
      const entries = await AuditLog.find(before ? { createdAt: { $lt: new Date(before) } } : {})
        .sort({ createdAt: -1 })
        .limit(100)
        .lean();
      return {
        entries: entries.map((e) => ({
          at: e.createdAt,
          actor: e.actorRef || e.actorType,
          action: e.action,
          target: e.targetType,
          targetRef: e.targetRef,
          fields: e.changedFields,
          requestId: e.requestId,
        })),
      };
    },
  };
}
