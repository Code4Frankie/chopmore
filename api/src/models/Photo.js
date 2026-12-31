import mongoose from 'mongoose';

// Small JPEGs kept as text. Swap photoService for a storage provider when these grow.
const schema = new mongoose.Schema(
  {
    vendorId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    data: { type: String, required: true },
  },
  { strict: 'throw', timestamps: true },
);

export const Photo = mongoose.model('Photo', schema);
