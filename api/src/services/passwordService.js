import { randomBytes, scrypt } from 'node:crypto';
import { promisify } from 'node:util';
import { sameText } from '../utils/common.js';

const run = promisify(scrypt);
const COST = { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const KEY_LENGTH = 32;

export async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const key = await run(password.normalize('NFKC'), salt, KEY_LENGTH, COST);
  return `scrypt1$${salt}$${key.toString('hex')}`;
}

// With no stored hash the same work is still done, so the time taken does not show
// whether an account exists.
export async function passwordMatches(password, stored) {
  const [, salt, expected] = (stored || `scrypt1$${'0'.repeat(32)}$none`).split('$');
  const key = await run(password.normalize('NFKC'), salt, KEY_LENGTH, COST);
  return sameText(key.toString('hex'), expected);
}
