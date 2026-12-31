import mongoose from 'mongoose';

// Cities ChopMore can serve. Lafia is first; others are added without code changes.
const schema = new mongoose.Schema(
  {
    slug: { type: String, required: true, unique: true, match: /^[a-z0-9-]{2,60}$/ },
    name: { type: String, required: true, maxlength: 60 },
    state: { type: String, required: true, maxlength: 60 },
    isOpen: { type: Boolean, default: false },
    isTestData: { type: Boolean, default: false },
  },
  { strict: 'throw', timestamps: true },
);

export const City = mongoose.model('City', schema);
