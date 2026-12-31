import mongoose from 'mongoose';

const schema = new mongoose.Schema(
  {
    vendorId: { type: mongoose.Schema.Types.ObjectId, required: true },
    phone: { type: String, required: true },
    vendorRole: { type: String, required: true, enum: ['staff', 'rider'] },
  },
  { strict: 'throw', timestamps: true },
);
schema.index({ vendorId: 1, phone: 1 }, { unique: true });
schema.index({ phone: 1 });

export const TeamInvite = mongoose.model('TeamInvite', schema);
