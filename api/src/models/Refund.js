import mongoose from 'mongoose';

const schema = new mongoose.Schema(
  {
    orderId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    paymentReference: { type: String, required: true, unique: true },
    amount: { type: Number, required: true },
    status: { type: String, enum: ['due', 'sending', 'sent', 'done', 'failed'], default: 'due', index: true },
    tries: { type: Number, default: 0 },
  },
  { strict: 'throw', timestamps: true },
);

export const Refund = mongoose.model('Refund', schema);
