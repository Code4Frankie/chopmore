import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { AppError } from './AppError.js';

export const DUPLICATE_KEY = 11000;
export const MINUTE = 60 * 1000;
export const DAY = 24 * 60 * MINUTE;

export const missing = () => new AppError(404, 'NOT_FOUND', 'We could not find that.');
export const conflict = (message) => new AppError(409, 'NOT_POSSIBLE_NOW', message);

export const sha256 = (value) => createHash('sha256').update(value).digest('hex');
export const hmac = (algorithm, secret, value) => createHmac(algorithm, secret).update(value).digest('hex');
export const secretText = () => randomBytes(32).toString('base64url');
export const digits = (count) => String(randomInt(10 ** count)).padStart(count, '0');

export function sameText(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  return left.length === right.length && timingSafeEqual(left, right);
}

// No letters or numbers that are easy to mix up when read aloud.
const REF_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const orderRef = () =>
  `CM-${Array.from({ length: 8 }, () => REF_LETTERS[randomInt(REF_LETTERS.length)]).join('')}`;

// 0803..., 234803... and +234803... are all the same phone.
export const toPhone = (value) => `234${value.replace(/^\+?234|^0/, '')}`;

export const slugify = (value) =>
  value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'vendor';

export const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// When today began in Lafia, which is one hour ahead of UTC all year.
export function lagosMidnight(now = Date.now()) {
  const hour = 60 * MINUTE;
  return new Date(Math.floor((now + hour) / DAY) * DAY - hour);
}

// The day and time in Lafia, whatever clock the server keeps.
export function lagosNow(date = new Date()) {
  const local = new Date(date.getTime() + 60 * MINUTE);
  return { day: local.getUTCDay(), time: local.toISOString().slice(11, 16) };
}
