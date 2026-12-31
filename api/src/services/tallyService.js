import { Tally } from '../models/Tally.js';
import { DUPLICATE_KEY, hmac } from '../utils/common.js';

// Counts things per fixed window, such as wrong passwords for one phone from one address.
export function createTally(secret) {
  const slot = (window) => Math.floor(Date.now() / window);
  const keyFor = (name, window, parts) => hmac('sha256', secret, [name, slot(window), ...parts].join('|'));

  async function add(name, window, parts) {
    const change = () =>
      Tally.findOneAndUpdate(
        { key: keyFor(name, window, parts) },
        { $inc: { count: 1 }, $setOnInsert: { deleteAt: new Date(Date.now() + 2 * window) } },
        { upsert: true, returnDocument: 'after' },
      ).lean();
    try {
      return (await change()).count;
    } catch (error) {
      if (error.code !== DUPLICATE_KEY) throw error;
      return (await change()).count;
    }
  }
  async function read(name, window, parts) {
    return (await Tally.findOne({ key: keyFor(name, window, parts) }).lean())?.count || 0;
  }
  return { add, read };
}
