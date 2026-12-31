import mongoose from 'mongoose';

const CONNECTED = 1;
const PING_TIMEOUT_MS = 2000;

export async function connectDb(uri) {
  mongoose.set('strictQuery', true);
  // sanitizeFilter stays off: it would also disable our own $in and $lt filters. Every value
  // from outside is checked by a Joi schema first, so an operator can never arrive in one.
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000, autoIndex: false });
}

export async function closeDb() {
  await mongoose.disconnect();
}

// True only when the database answers now, not just when a connection once opened.
export async function isDbReady() {
  if (mongoose.connection.readyState !== CONNECTED) return false;
  let timer;
  try {
    await Promise.race([
      mongoose.connection.db.admin().ping(),
      new Promise((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error('ping timed out')), PING_TIMEOUT_MS);
      }),
    ]);
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
