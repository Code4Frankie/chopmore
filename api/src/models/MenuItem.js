import mongoose from 'mongoose';

const schema = new mongoose.Schema(
  {
    vendorId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    name: { type: String, required: true, maxlength: 80 },
    description: { type: String, default: '', maxlength: 200 },
    category: { type: String, required: true, maxlength: 40 },
    // Kobo, so money is always a whole number.
    price: { type: Number, required: true, min: 100 },
    isAvailable: { type: Boolean, default: true },
    isDeleted: { type: Boolean, default: false },
    photoId: mongoose.Schema.Types.ObjectId,
    isTestData: { type: Boolean, default: false },
  },
  { strict: 'throw', timestamps: true },
);

export const MenuItem = mongoose.model('MenuItem', schema);
