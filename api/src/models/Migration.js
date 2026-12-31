import mongoose from 'mongoose';

const schema = new mongoose.Schema(
  { name: { type: String, required: true, unique: true } },
  { strict: 'throw', timestamps: { createdAt: 'appliedAt', updatedAt: false } },
);

export const Migration = mongoose.model('Migration', schema);
