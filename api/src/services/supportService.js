import { Complaint } from '../models/Complaint.js';
import { Order } from '../models/Order.js';
import { conflict, missing } from '../utils/common.js';

const show = (item) => ({
  id: item._id,
  orderId: item.orderId,
  kind: item.kind,
  text: item.text,
  status: item.status,
  reply: item.reply,
  createdAt: item.createdAt,
});

export function createSupportService({ audit, alerts }) {
  return {
    async complain(ctx, { orderId, kind, text }) {
      const order = await Order.findOne({ _id: orderId, customerId: ctx.user._id }).lean();
      if (!order) throw missing();
      if ((await Complaint.countDocuments({ orderId, status: 'open' })) >= 3) {
        throw conflict('We already have your messages about this order and will reply soon.');
      }
      const complaint = await Complaint.create({
        customerId: ctx.user._id,
        orderId: order._id,
        vendorId: order.vendorId,
        kind,
        text,
      });
      await audit(ctx, 'complaint.added', 'Complaint', complaint._id);
      if (kind === 'hygiene') alerts.now('a hygiene complaint needs checking');
      return show(complaint);
    },
    async mine(ctx) {
      const items = await Complaint.find({ customerId: ctx.user._id })
        .sort({ createdAt: -1 })
        .limit(50)
        .lean();
      return { complaints: items.map(show) };
    },
    async open(ctx) {
      const items = await Complaint.find({ status: 'open' }).sort({ createdAt: 1 }).limit(100).lean();
      const orders = await Order.find({ _id: { $in: items.map((item) => item.orderId) } }).lean();
      const byId = new Map(orders.map((order) => [String(order._id), order]));
      await audit(ctx, 'complaint.listviewed', 'Complaint');
      return {
        complaints: items.map((item) => {
          const order = byId.get(String(item.orderId));
          return { ...show(item), orderRef: order?.ref, vendorName: order?.vendorName };
        }),
      };
    },
    async close(ctx, id, { reply }) {
      const item = await Complaint.findOneAndUpdate(
        { _id: id, status: 'open' },
        { $set: { status: 'closed', reply } },
        { returnDocument: 'after' },
      ).lean();
      if (!item) throw missing();
      await audit(ctx, 'complaint.closed', 'Complaint', item._id, ['status']);
      return show(item);
    },
  };
}
