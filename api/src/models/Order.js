import mongoose from 'mongoose';

const Id = mongoose.Schema.Types.ObjectId;
const part = (fields) => new mongoose.Schema(fields, { _id: false, strict: 'throw' });

export const STATUSES = [
  'awaiting_payment',
  'paid',
  'preparing',
  'ready',
  'on_the_way',
  'completed',
  'cancelled',
];

const schema = new mongoose.Schema(
  {
    ref: { type: String, required: true, unique: true },
    // Sent by the checkout page, so a double tap cannot create two orders.
    requestKey: { type: String, required: true },
    customerId: { type: Id, required: true },
    customerName: { type: String, default: '' },
    customerPhone: { type: String, default: '' },
    vendorId: { type: Id, required: true },
    vendorName: { type: String, required: true },
    items: { type: [part({ itemId: Id, name: String, price: Number, quantity: Number })], required: true },
    foodTotal: { type: Number, required: true },
    deliveryFee: { type: Number, required: true },
    total: { type: Number, required: true },
    commission: { type: Number, required: true },
    method: { type: String, required: true, enum: ['delivery', 'pickup'] },
    area: { type: String, default: '' },
    address: { type: String, default: '' },
    note: { type: String, default: '' },
    status: { type: String, required: true, enum: STATUSES, default: 'awaiting_payment' },
    history: { type: [part({ status: String, at: Date })], default: [] },
    cancelledBy: { type: String, enum: ['customer', 'vendor', 'admin', 'system'] },
    paymentReferences: { type: [String], default: [] },
    paidReference: String,
    paidAt: Date,
    // What the payment provider really charged, in kobo.
    paymentFee: Number,
    // A payment of the wrong amount, for an admin to sort out.
    problemReference: String,
    problemAmount: Number,
    lastCheckedAt: Date,
    payUrl: String,
    payUrlAt: Date,
    handoverCode: { type: String, required: true },
    handoverTries: { type: Number, default: 0 },
    riderId: Id,
    detailsRemoved: { type: Boolean, default: false },
    isTestData: { type: Boolean, default: false },
  },
  { strict: 'throw', timestamps: true },
);
schema.index({ customerId: 1, requestKey: 1 }, { unique: true });
schema.index({ customerId: 1, createdAt: -1 });
schema.index({ vendorId: 1, status: 1, createdAt: -1 });
schema.index({ paymentReferences: 1 });
schema.index({ riderId: 1, status: 1 });
schema.index({ status: 1, updatedAt: 1 });

export const Order = mongoose.model('Order', schema);
