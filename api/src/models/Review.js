import mongoose from 'mongoose';

const Id = mongoose.Schema.Types.ObjectId;
const schema = new mongoose.Schema(
  {
    orderId: { type: Id, required: true, unique: true },
    vendorId: { type: Id, required: true, index: true },
    customerId: { type: Id, required: true, index: true },
    stars: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, default: '', maxlength: 400 },
    reply: { type: String, default: '', maxlength: 400 },
    repliedAt: Date,
    isHidden: { type: Boolean, default: false },
  },
  { strict: 'throw', timestamps: true },
);

export const Review = mongoose.model('Review', schema);
