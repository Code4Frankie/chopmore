import { SignJWT, jwtVerify } from 'jose';
import { PhoneCode } from '../models/PhoneCode.js';
import { Session } from '../models/Session.js';
import { User } from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import {
  DAY,
  DUPLICATE_KEY,
  MINUTE,
  digits,
  hmac,
  sameText,
  secretText,
  sha256,
  toPhone,
} from '../utils/common.js';
import { describeError } from '../utils/logger.js';
import { createTally } from './tallyService.js';
import { hashPassword, passwordMatches } from './passwordService.js';

const ACCESS_MINUTES = 15;
const SESSION_DAYS = 30;
const CODE_MINUTES = 10;
const CODE_WAIT = MINUTE;
const CODES_PER_DAY = 15;
const CODES_PER_DAY_FROM_ONE_PLACE = 5;
// Limits count per phone from one address first, so a stranger cannot lock someone else out.
// The higher limits per phone stop guessing spread over many addresses.
const CODE_TRIES = 5;
const CODE_TRIES_ANYWHERE = 20;
// Generous, because many phones on one mobile network can share an address.
const CODES_FROM_ONE_PLACE = 200;
const SIGN_IN_WINDOW = 15 * MINUTE;
const SIGN_IN_TRIES = 5;
const SIGN_IN_TRIES_ANYWHERE = 100;

const badCode = () =>
  new AppError(400, 'CODE_NOT_ACCEPTED', 'That code is wrong or has expired. Ask for a new one.');
const badSignIn = () =>
  new AppError(
    401,
    'SIGN_IN_FAILED',
    'Phone number or password is wrong. After 5 wrong tries, wait 15 minutes.',
  );
const signInAgain = () => new AppError(401, 'SIGN_IN_REQUIRED', 'Please sign in again.');

export function createAuthService({ config, logger, sms, audit, alerts }) {
  const key = new TextEncoder().encode(config.jwtSecret);
  const tally = createTally(config.jwtSecret);
  const hashCode = (phone, purpose, code) => hmac('sha256', config.jwtSecret, `${phone}:${purpose}:${code}`);

  async function openSession(user) {
    const refreshToken = secretText();
    await Session.create({
      userId: user._id,
      tokenVersion: user.tokenVersion,
      tokenHash: sha256(refreshToken),
      expiresAt: new Date(Date.now() + SESSION_DAYS * DAY),
    });
    const accessToken = await new SignJWT({ v: user.tokenVersion })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(String(user._id))
      .setIssuer('chopmore')
      .setIssuedAt()
      .setExpirationTime(`${ACCESS_MINUTES}m`)
      .sign(key);
    return { accessToken, refreshToken, expiresInSeconds: ACCESS_MINUTES * 60 };
  }

  // Looks the person up every time, so losing a role or being signed out takes effect at once.
  async function userFromToken(token) {
    let payload;
    try {
      ({ payload } = await jwtVerify(token, key, { issuer: 'chopmore', algorithms: ['HS256'] }));
    } catch {
      return null;
    }
    const user = await User.findOne({ _id: payload.sub }).lean();
    return user && user.tokenVersion === payload.v ? user : null;
  }

  async function endAllSessions(userId) {
    await Session.deleteMany({ userId });
  }

  // The answer is the same whether or not the phone has an account.
  async function requestCode({ ip }, { phone: typed, purpose }) {
    if (!sms.isOn) throw new AppError(503, 'NOT_READY', 'Sign-up is not open yet. Please check back soon.');
    const phone = toPhone(typed);
    const answer = { message: 'If that number can receive a code, it is on its way.' };

    const existing = await PhoneCode.findOne({ phone, purpose }).lean();
    const now = Date.now();
    const sentToday = existing?.deleteAt > new Date(now) ? existing.sentCount : 0;
    if (existing?.lastSentAt && now - existing.lastSentAt.getTime() < CODE_WAIT) return answer;
    if (sentToday >= CODES_PER_DAY) return answer;
    if ((await tally.add('codes', DAY, [phone, purpose, ip])) > CODES_PER_DAY_FROM_ONE_PLACE) return answer;
    if ((await tally.add('codes', DAY, [ip])) > CODES_FROM_ONE_PLACE) return answer;
    if ((await tally.add('codes', DAY, ['all'])) > config.smsPerDay) {
      alerts.now('the daily limit for texts was reached');
      throw new AppError(503, 'NOT_READY', 'We cannot send codes right now. Please try again later.');
    }

    const code = digits(6);
    try {
      const saved = await PhoneCode.updateOne(
        {
          phone,
          purpose,
          ...(existing ? { sentCount: existing.sentCount, lastSentAt: existing.lastSentAt } : {}),
        },
        {
          $set: {
            codeHash: hashCode(phone, purpose, code),
            validUntil: new Date(now + CODE_MINUTES * MINUTE),
            tries: 0,
            lastSentAt: new Date(now),
            sentCount: sentToday + 1,
            deleteAt: sentToday > 0 ? existing.deleteAt : new Date(now + DAY),
          },
        },
        { upsert: !existing },
      );
      if (existing && saved.modifiedCount !== 1) return answer;
    } catch (error) {
      // Two requests at the same moment: the other one sends the code.
      if (error.code === DUPLICATE_KEY) return answer;
      throw error;
    }
    alerts.note('code.requested');

    const hasAccount = Boolean(await User.exists({ phone }));
    let text = `Your ChopMore code is ${code}. It works for ${CODE_MINUTES} minutes. Never share it.`;
    if (purpose === 'signup' && hasAccount) {
      text = 'You already have a ChopMore account. Sign in, or choose Forgot password.';
    }
    if (purpose === 'signup' || hasAccount) {
      // Not waited for, so the time taken gives nothing away.
      sms.send(phone, text).catch((error) => logger.error('sms not sent', describeError(error)));
    }
    return config.demoMode && config.smsProvider === 'demo' ? { ...answer, demoCode: code } : answer;
  }

  async function useCode({ ip }, phone, purpose, code) {
    if ((await tally.add('guess', CODE_MINUTES * MINUTE, [phone, purpose, ip])) > CODE_TRIES) throw badCode();
    const record = await PhoneCode.findOneAndUpdate(
      { phone, purpose, validUntil: { $gt: new Date() }, tries: { $lt: CODE_TRIES_ANYWHERE } },
      { $inc: { tries: 1 } },
      { returnDocument: 'after' },
    ).lean();
    if (!record || !sameText(record.codeHash, hashCode(phone, purpose, code))) throw badCode();
    // Only one request can spend the code.
    const spent = await PhoneCode.updateOne(
      { _id: record._id, codeHash: record.codeHash, validUntil: { $gt: new Date() } },
      { $set: { validUntil: new Date(0) } },
    );
    if (spent.modifiedCount !== 1) throw badCode();
  }

  return {
    openSession,
    userFromToken,
    endAllSessions,
    requestCode,

    async signUp(ctx, { phone: typed, code, name, password }) {
      const phone = toPhone(typed);
      const passwordHash = await hashPassword(password);
      await useCode(ctx, phone, 'signup', code);
      try {
        const user = await User.create({ phone, name, passwordHash, isTestData: config.demoMode });
        await audit(ctx, 'account.created', 'User', user._id);
        return await openSession(user);
      } catch (error) {
        if (error.code === DUPLICATE_KEY) throw badCode();
        throw error;
      }
    },

    async signIn(ctx, { phone: typed, password }) {
      const phone = toPhone(typed);
      const [here, anywhere, user] = await Promise.all([
        tally.read('signin', SIGN_IN_WINDOW, [phone, ctx.ip]),
        tally.read('signin', SIGN_IN_WINDOW, [phone]),
        User.findOne({ phone }).lean(),
      ]);
      const isLocked = here >= SIGN_IN_TRIES || anywhere >= SIGN_IN_TRIES_ANYWHERE;
      const matches = await passwordMatches(password, user?.passwordHash);
      if (!user || isLocked || !matches) {
        alerts.note('signin.failed');
        if (!isLocked) {
          await tally.add('signin', SIGN_IN_WINDOW, [phone, ctx.ip]);
          const total = await tally.add('signin', SIGN_IN_WINDOW, [phone]);
          if (total === SIGN_IN_TRIES_ANYWHERE) {
            alerts.now('one account is under attack');
            if (user) await audit(ctx, 'account.locked', 'User', user._id);
          }
        }
        throw badSignIn();
      }
      await audit({ ...ctx, user }, 'account.signedin', 'User', user._id);
      return openSession(user);
    },

    // Each refresh token works once.
    async refresh({ refreshToken }) {
      const session = await Session.findOneAndDelete({
        tokenHash: sha256(refreshToken),
        expiresAt: { $gt: new Date() },
      }).lean();
      const user = session && (await User.findOne({ _id: session.userId }).lean());
      if (!user || user.tokenVersion !== session.tokenVersion) throw signInAgain();
      return openSession(user);
    },

    async signOut({ refreshToken }) {
      await Session.deleteMany({ tokenHash: sha256(refreshToken) });
      return { message: 'You are signed out.' };
    },

    async resetPassword(ctx, { phone: typed, code, password }) {
      const phone = toPhone(typed);
      const passwordHash = await hashPassword(password);
      await useCode(ctx, phone, 'reset', code);
      const user = await User.findOneAndUpdate(
        { phone },
        { $set: { passwordHash }, $inc: { tokenVersion: 1 } },
        { returnDocument: 'after' },
      ).lean();
      if (!user) throw badCode();
      await endAllSessions(user._id);
      await audit(ctx, 'account.passwordreset', 'User', user._id);
      return openSession(user);
    },

    async changePassword(ctx, { currentPassword, newPassword }) {
      if (!(await passwordMatches(currentPassword, ctx.user.passwordHash))) {
        throw new AppError(400, 'PASSWORD_WRONG', 'Your current password is wrong.');
      }
      const passwordHash = await hashPassword(newPassword);
      const user = await User.findOneAndUpdate(
        { _id: ctx.user._id },
        { $set: { passwordHash }, $inc: { tokenVersion: 1 } },
        { returnDocument: 'after' },
      ).lean();
      await endAllSessions(user._id);
      await audit(ctx, 'account.passwordchanged', 'User', user._id);
      return openSession(user);
    },
  };
}
