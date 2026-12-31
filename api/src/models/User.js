import mongoose from 'mongoose';

const schema = new mongoose.Schema(
  {
    phone: { type: String, required: true, unique: true },
    name: { type: String, required: true, maxlength: 60 },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['customer', 'admin'], default: 'customer' },
    vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor', index: true },
    vendorRole: { type: String, enum: ['owner', 'staff', 'rider'] },
    // Raised whenever the password or access changes, which ends every open sign-in.
    tokenVersion: { type: Number, default: 0 },
    isTestData: { type: Boolean, default: false },
  },
  { strict: 'throw', timestamps: true },
);

export const User = mongoose.model('User', schema);
