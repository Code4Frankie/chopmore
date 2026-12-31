import mongoose from 'mongoose';

// Short-lived counters for wrong passwords and codes. The key is scrambled, so no phone
// number or internet address is stored.
const schema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true },
    count: { type: Number, default: 0 },
    deleteAt: { type: Date, required: true },
  },
  { strict: 'throw' },
);
schema.index({ deleteAt: 1 }, { expireAfterSeconds: 0 });

export const Tally = mongoose.model('Tally', schema);
