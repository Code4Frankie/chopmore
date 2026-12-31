import { City } from '../models/City.js';
import { MenuItem } from '../models/MenuItem.js';
import { Order } from '../models/Order.js';
import { Refund } from '../models/Refund.js';
import { Review } from '../models/Review.js';
import { User } from '../models/User.js';
import { Vendor } from '../models/Vendor.js';
import { AppError } from '../utils/AppError.js';
import {
  DAY,
  DUPLICATE_KEY,
  conflict,
  digits,
  lagosMidnight,
  missing,
  orderRef,
  sameText,
} from '../utils/common.js';
import { commissionFor } from './paymentProvider.js';
import { isOpenNow, visibleVendors } from './vendorService.js';

const ACTIVE = ['paid', 'preparing', 'ready', 'on_the_way'];
const PAST = ['completed', 'cancelled'];
const HANDOVER_TRIES = 5;
const MOST_ORDERS = 20000;

const step = (status) => ({ status, at: new Date() });

const forEveryone = (order) => ({
  id: order._id,
  ref: order.ref,
  status: order.status,
  history: order.history,
  cancelledBy: order.cancelledBy,
  vendorName: order.vendorName,
  items: order.items.map(({ name, price, quantity }) => ({ name, price, quantity })),
  foodTotal: order.foodTotal,
  deliveryFee: order.deliveryFee,
  total: order.total,
  method: order.method,
  createdAt: order.createdAt,
});

const forCustomer = (order) => ({
  ...forEveryone(order),
  area: order.area,
  address: order.address,
  note: order.note,
  handoverCode: ACTIVE.includes(order.status) ? order.handoverCode : undefined,
});

// Contact details are only shown while the order is being worked on.
const contact = (order) =>
  ACTIVE.includes(order.status)
    ? {
        customerName: order.customerName,
        customerPhone: order.customerPhone,
        area: order.area,
        address: order.address,
        note: order.note,
      }
    : {};

const forVendor = (order) => ({
  ...forEveryone(order),
  ...contact(order),
  commission: order.commission,
  riderId: order.riderId,
});

export function createOrderService({ config, audit, payments }) {
  // Moves an order only if it is still at one of the expected steps, so two people
  // pressing buttons at once cannot both succeed.
  async function move(filter, from, status, set = {}) {
    return Order.findOneAndUpdate(
      { ...filter, status: { $in: from } },
      { $set: { ...set, status }, $push: { history: step(status) } },
      { returnDocument: 'after' },
    ).lean();
  }

  async function moveOrExplain(ctx, filter, from, status, set) {
    const order = await move(filter, from, status, set);
    if (!order) {
      if (await Order.exists(filter)) throw conflict('This order has already moved on. Refresh to see it.');
      throw missing();
    }
    await audit(ctx, `order.${status.replaceAll('_', '')}`, 'Order', order._id, ['status']);
    return order;
  }

  async function cancel(ctx, filter, from, cancelledBy) {
    const order = await moveOrExplain(ctx, filter, from, 'cancelled', { cancelledBy });
    if (order.paidReference) await payments.refundOrder(order);
    return order;
  }

  async function finish(ctx, filter, code) {
    const order = await Order.findOneAndUpdate(
      { ...filter, status: { $in: ['ready', 'on_the_way'] }, handoverTries: { $lt: HANDOVER_TRIES } },
      { $inc: { handoverTries: 1 } },
      { returnDocument: 'after' },
    ).lean();
    if (!order) {
      if (!(await Order.exists(filter))) throw missing();
      throw conflict('This order cannot be completed with a code now. Ask ChopMore support for help.');
    }
    if (!sameText(order.handoverCode, code)) {
      throw new AppError(
        400,
        'CODE_NOT_ACCEPTED',
        'That is not the code for this order. Ask the customer again.',
      );
    }
    return moveOrExplain(ctx, filter, ['ready', 'on_the_way'], 'completed');
  }

  const own = (ctx, id) => ({ _id: id, customerId: ctx.user._id });
  const vendors = (ctx, id) => ({ _id: id, vendorId: ctx.user.vendorId });
  const riders = (ctx, id) => ({ _id: id, vendorId: ctx.user.vendorId, riderId: ctx.user._id });

  return {
    async create(ctx, input) {
      const repeat = () => Order.findOne({ customerId: ctx.user._id, requestKey: input.requestKey }).lean();
      // The same request again gives the same order, unless the cart was changed in between.
      const sameAgain = (order) => {
        const lines = (list) =>
          list
            .map((item) => `${item.itemId}x${item.quantity}`)
            .sort()
            .join();
        if (order.total !== input.expectedTotal || lines(order.items) !== lines(input.items)) {
          throw new AppError(
            409,
            'ALREADY_ORDERED',
            'Your earlier order was saved. Open My orders to pay for it or cancel it.',
          );
        }
        return forCustomer(order);
      };
      const existing = await repeat();
      if (existing) return sameAgain(existing);

      if (!config.paymentProvider || config.paymentProvider === 'off') {
        throw new AppError(503, 'NOT_READY', 'Ordering is not open yet. Please check back soon.');
      }
      const vendor = await Vendor.findOne({ ...visibleVendors(), _id: input.vendorId }).lean();
      if (!vendor) throw missing();
      const city = await City.findOne({ slug: vendor.citySlug }).lean();
      if (!city?.isOpen) throw conflict('ChopMore is not taking orders in this city yet.');
      if (!isOpenNow(vendor)) throw conflict(`${vendor.name} is closed right now.`);
      if (payments.needsSubaccount && !vendor.paystackSubaccount) {
        throw conflict(`${vendor.name} cannot take payments yet.`);
      }

      const found = await MenuItem.find({
        _id: { $in: input.items.map((item) => item.itemId) },
        vendorId: vendor._id,
        isDeleted: false,
      }).lean();
      const menu = new Map(found.map((item) => [String(item._id), item]));
      const items = input.items.map(({ itemId, quantity }) => {
        const item = menu.get(itemId);
        if (!item) throw conflict('Something in your cart is no longer on the menu.');
        if (!item.isAvailable) throw conflict(`${item.name} is sold out.`);
        return { itemId: item._id, name: item.name, price: item.price, quantity };
      });
      const foodTotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);

      let deliveryFee = 0;
      if (input.method === 'delivery') {
        const area = vendor.deliveryAreas.find((item) => item.name === input.area);
        if (!area) throw conflict('Choose one of the delivery areas.');
        if (!input.address) throw new AppError(400, 'CHECK_INPUT', 'Enter the delivery address.');
        deliveryFee = area.fee;
      } else if (!vendor.offersPickup) {
        throw conflict(`${vendor.name} does not offer pickup.`);
      }
      const total = foodTotal + deliveryFee;
      if (total !== input.expectedTotal) {
        throw new AppError(409, 'PRICE_CHANGED', 'A price has changed. Please check your cart again.');
      }

      const fields = {
        requestKey: input.requestKey,
        customerId: ctx.user._id,
        customerName: ctx.user.name,
        customerPhone: ctx.user.phone,
        vendorId: vendor._id,
        vendorName: vendor.name,
        items,
        foodTotal,
        deliveryFee,
        total,
        commission: commissionFor(foodTotal, total, vendor.commissionPercent),
        method: input.method,
        area: input.method === 'delivery' ? input.area : '',
        address: input.method === 'delivery' ? input.address : '',
        note: input.note || '',
        history: [step('awaiting_payment')],
        handoverCode: digits(4),
        isTestData: ctx.isDemo,
      };
      let order;
      try {
        order = await Order.create({ ...fields, ref: orderRef() });
      } catch (error) {
        if (error.code !== DUPLICATE_KEY) throw error;
        const other = await repeat();
        if (other) return sameAgain(other);
        order = await Order.create({ ...fields, ref: orderRef() });
      }
      await audit(ctx, 'order.placed', 'Order', order._id);
      return forCustomer(order);
    },

    async mine(ctx) {
      const orders = await Order.find({ customerId: ctx.user._id }).sort({ createdAt: -1 }).limit(50).lean();
      return { orders: orders.map(forEveryone) };
    },

    async mineOne(ctx, id) {
      const order = await Order.findOne(own(ctx, id)).lean();
      if (!order) throw missing();
      const [refund, reviewed] = await Promise.all([
        Refund.findOne({ orderId: order._id }).lean(),
        Review.exists({ orderId: order._id }),
      ]);
      return { ...forCustomer(order), refundStatus: refund?.status, isReviewed: Boolean(reviewed) };
    },

    async cancelMine(ctx, id) {
      return forCustomer(await cancel(ctx, own(ctx, id), ['awaiting_payment', 'paid'], 'customer'));
    },

    async review(ctx, id, { stars, comment = '' }) {
      const order = await Order.findOne({ ...own(ctx, id), status: 'completed' }).lean();
      if (!order) throw missing();
      try {
        await Review.create({
          orderId: order._id,
          vendorId: order.vendorId,
          customerId: ctx.user._id,
          stars,
          comment,
        });
      } catch (error) {
        if (error.code === DUPLICATE_KEY) throw conflict('You have already reviewed this order.');
        throw error;
      }
      await Vendor.updateOne({ _id: order.vendorId }, { $inc: { starTotal: stars, starCount: 1 } });
      await audit(ctx, 'review.added', 'Order', order._id);
      return { message: 'Thank you for your review.' };
    },

    // ----- vendor -----
    async forVendor(ctx, { view = 'active' }) {
      const orders = await Order.find({
        vendorId: ctx.user.vendorId,
        status: { $in: view === 'active' ? ACTIVE : PAST },
        // Orders that were never paid for are not the vendor's concern.
        paidReference: { $exists: true },
      })
        .sort({ createdAt: view === 'active' ? 1 : -1 })
        .limit(100)
        .lean();
      return { orders: orders.map(forVendor) };
    },
    async accept(ctx, id) {
      if (!(await Vendor.exists({ _id: ctx.user.vendorId, status: 'approved' }))) {
        throw conflict('Your kitchen is not approved to cook orders right now.');
      }
      return forVendor(await moveOrExplain(ctx, vendors(ctx, id), ['paid'], 'preparing'));
    },
    ready: async (ctx, id) => forVendor(await moveOrExplain(ctx, vendors(ctx, id), ['preparing'], 'ready')),
    async send(ctx, id, { riderId }) {
      const filter = { ...vendors(ctx, id), method: 'delivery' };
      const set = {};
      if (riderId) {
        const rider = await User.exists({ _id: riderId, vendorId: ctx.user.vendorId, vendorRole: 'rider' });
        if (!rider) throw missing();
        set.riderId = riderId;
      }
      return forVendor(await moveOrExplain(ctx, filter, ['ready'], 'on_the_way', set));
    },
    complete: async (ctx, id, { code }) => forVendor(await finish(ctx, vendors(ctx, id), code)),
    cancelByVendor: async (ctx, id) =>
      forVendor(await cancel(ctx, vendors(ctx, id), ['paid', 'preparing', 'ready'], 'vendor')),

    // What the kitchen sold, by the day in Lafia. Paid orders count unless they were cancelled.
    async sales(ctx) {
      const today = lagosMidnight();
      const start = new Date(today.getTime() - 29 * DAY);
      const orders = await Order.find({ vendorId: ctx.user.vendorId, paidAt: { $gte: start } })
        .sort({ paidAt: -1 })
        .limit(MOST_ORDERS)
        .lean();
      const sum = (list) => {
        const sold = list.filter((order) => order.status !== 'cancelled');
        const add = (field) => sold.reduce((total, order) => total + order[field], 0);
        return {
          orders: sold.length,
          food: add('foodTotal'),
          delivery: add('deliveryFee'),
          commission: add('commission'),
          earned: add('total') - add('commission'),
          cancelled: list.length - sold.length,
        };
      };
      const since = (days) => {
        const from = new Date(today.getTime() - (days - 1) * DAY);
        return sum(orders.filter((order) => order.paidAt >= from));
      };
      const days = Array.from({ length: 7 }, (_, index) => {
        const from = new Date(today.getTime() - index * DAY);
        const to = new Date(from.getTime() + DAY);
        const { orders: count, earned } = sum(
          orders.filter((order) => order.paidAt >= from && order.paidAt < to),
        );
        return { day: from, orders: count, earned };
      });
      const dishes = new Map();
      for (const order of orders.filter((item) => item.status !== 'cancelled')) {
        for (const { name, price, quantity } of order.items) {
          const row = dishes.get(name) || { name, quantity: 0, sales: 0 };
          dishes.set(name, { name, quantity: row.quantity + quantity, sales: row.sales + price * quantity });
        }
      }
      return {
        today: since(1),
        week: since(7),
        month: since(30),
        days,
        dishes: [...dishes.values()]
          .sort((a, b) => b.quantity - a.quantity || b.sales - a.sales)
          .slice(0, 10),
        isPartial: orders.length === MOST_ORDERS,
      };
    },

    // ----- rider -----
    async forRider(ctx) {
      const orders = await Order.find({
        vendorId: ctx.user.vendorId,
        riderId: ctx.user._id,
        status: 'on_the_way',
      })
        .sort({ createdAt: 1 })
        .limit(50)
        .lean();
      return {
        orders: orders.map((order) => ({
          id: order._id,
          ref: order.ref,
          vendorName: order.vendorName,
          ...contact(order),
        })),
      };
    },
    async deliver(ctx, id, { code }) {
      const order = await finish(ctx, riders(ctx, id), code);
      return { id: order._id, ref: order.ref, status: order.status };
    },

    // ----- admin -----
    async find(ctx, { ref }) {
      const order = await Order.findOne({ ref }).lean();
      if (!order) throw missing();
      await audit(ctx, 'order.viewed', 'Order', order._id);
      const refund = await Refund.findOne({ orderId: order._id }).lean();
      return { ...forVendor(order), customerPhone: order.customerPhone, refundStatus: refund?.status };
    },
    adminCancel: async (ctx, id) =>
      forVendor(await cancel(ctx, { _id: id }, ['awaiting_payment', ...ACTIVE], 'admin')),
    adminComplete: async (ctx, id) =>
      forVendor(await moveOrExplain(ctx, { _id: id }, ['ready', 'on_the_way'], 'completed')),
  };
}
