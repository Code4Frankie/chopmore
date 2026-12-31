import mongoose from 'mongoose';

const part = (fields) => new mongoose.Schema(fields, { _id: false, strict: 'throw' });

export const HYGIENE_POINTS = [
  'cleanWater',
  'handWashing',
  'cleanSurfaces',
  'coveredStorage',
  'pestControl',
  'healthyHandlers',
];

const schema = new mongoose.Schema(
  {
    slug: { type: String, required: true, unique: true },
    name: { type: String, required: true, maxlength: 80 },
    // A new name for an approved kitchen, waiting for an admin.
    requestedName: { type: String, default: '', maxlength: 80 },
    kind: { type: String, required: true, enum: ['restaurant', 'home_kitchen', 'food_vendor'] },
    about: { type: String, default: '', maxlength: 300 },
    citySlug: { type: String, required: true, default: 'lafia' },
    address: { type: String, required: true, maxlength: 160 },
    phone: { type: String, required: true },
    photoId: mongoose.Schema.Types.ObjectId,
    status: {
      type: String,
      enum: ['submitted', 'approved', 'rejected', 'suspended'],
      default: 'submitted',
      index: true,
    },
    statusReason: { type: String, default: '', maxlength: 300 },
    declared: { type: [String], enum: HYGIENE_POINTS, default: [] },
    hygieneCheckedOn: Date,
    hygieneExpiresOn: Date,
    isAcceptingOrders: { type: Boolean, default: false },
    // Seven entries, Sunday first. An entry with no times means closed that day.
    hours: { type: [part({ open: String, close: String })], default: [] },
    offersPickup: { type: Boolean, default: true },
    deliveryAreas: { type: [part({ name: String, fee: Number })], default: [] },
    // Both set by an admin at approval.
    commissionPercent: { type: Number, min: 0, max: 50 },
    paystackSubaccount: { type: String, match: /^ACCT_[a-zA-Z0-9]+$/ },
    // Shown first on the home page.
    isFeatured: { type: Boolean, default: false },
    starTotal: { type: Number, default: 0 },
    starCount: { type: Number, default: 0 },
    isTestData: { type: Boolean, default: false },
  },
  { strict: 'throw', timestamps: true },
);

export const Vendor = mongoose.model('Vendor', schema);
