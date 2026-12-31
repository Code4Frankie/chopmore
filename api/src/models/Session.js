import mongoose from 'mongoose';

// One per signed-in device. Holds a hash, so a copy of the database cannot be used to sign in.
const schema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    // Must match the person's, so a password change ends this sign-in too.
    tokenVersion: { type: Number, required: true },
    tokenHash: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true },
  },
  { strict: 'throw', timestamps: true },
);
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const Session = mongoose.model('Session', schema);
