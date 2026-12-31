import mongoose from 'mongoose';

// One-time codes. Deleted by the database a day after the last one was sent.
const schema = new mongoose.Schema(
  {
    phone: { type: String, required: true },
    purpose: { type: String, required: true, enum: ['signup', 'reset'] },
    codeHash: { type: String, default: '' },
    validUntil: Date,
    tries: { type: Number, default: 0 },
    sentCount: { type: Number, default: 0 },
    lastSentAt: Date,
    deleteAt: Date,
  },
  { strict: 'throw' },
);
schema.index({ phone: 1, purpose: 1 }, { unique: true });
schema.index({ deleteAt: 1 }, { expireAfterSeconds: 0 });

export const PhoneCode = mongoose.model('PhoneCode', schema);
