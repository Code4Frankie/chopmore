import mongoose from 'mongoose';

const Id = mongoose.Schema.Types.ObjectId;
const schema = new mongoose.Schema(
  {
    customerId: { type: Id, required: true, index: true },
    orderId: { type: Id, required: true },
    vendorId: { type: Id, required: true },
    kind: { type: String, required: true, enum: ['hygiene', 'missing_or_wrong', 'late', 'payment', 'other'] },
    text: { type: String, required: true, maxlength: 800 },
    status: { type: String, enum: ['open', 'closed'], default: 'open', index: true },
    reply: { type: String, default: '', maxlength: 800 },
  },
  { strict: 'throw', timestamps: true },
);

export const Complaint = mongoose.model('Complaint', schema);
