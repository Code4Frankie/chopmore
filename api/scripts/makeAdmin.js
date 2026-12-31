import { User } from '../src/models/User.js';
import { toPhone } from '../src/utils/common.js';
import { runScript } from './runScript.js';

// Run it yourself, for someone who has already signed up:
//   npm run make-admin -- 08030000000
const phone = process.argv[2] || '';

await runScript(
  async ({ audit, logger }) => {
    const user = await User.findOneAndUpdate(
      { phone: toPhone(phone), vendorId: { $exists: false } },
      { $set: { role: 'admin' }, $inc: { tokenVersion: 1 } },
      { returnDocument: 'after' },
    ).lean();
    if (!user) {
      process.stderr.write(
        'No matching account. They must sign up first, and not belong to a food business.\n',
      );
      process.exitCode = 1;
      return;
    }
    await audit.record({
      actorType: 'system',
      action: 'role.adminadded',
      targetType: 'User',
      targetRef: String(user._id),
      changedFields: ['role'],
      source: 'script',
    });
    logger.warn('alert: an admin was added. They must sign in again');
  },
  () => {
    if (!/^(\+?234|0)[789][01]\d{8}$/.test(phone)) {
      process.stderr.write('Usage: npm run make-admin -- 08030000000\n');
      throw new Error('no phone given');
    }
  },
);
