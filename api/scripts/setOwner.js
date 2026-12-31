import { User } from '../src/models/User.js';
import { Vendor } from '../src/models/Vendor.js';
import { setOwner } from '../src/services/ownerService.js';
import { AppError } from '../src/utils/AppError.js';
import { toPhone } from '../src/utils/common.js';
import { runScript } from './runScript.js';

// Run it yourself, for someone who has already signed up:
//   npm run set-owner -- ahmars-food 08030000000
const [slug = '', phone = ''] = process.argv.slice(2);

await runScript(
  async ({ audit, logger }) => {
    try {
      await setOwner({ models: { User, Vendor }, audit, slug, phone: toPhone(phone) });
      logger.warn('alert: a kitchen owner was added');
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      process.stderr.write(`${error.message}\n`);
      process.exitCode = 1;
    }
  },
  () => {
    if (!/^[a-z0-9-]{2,80}$/.test(slug) || !/^(\+?234|0)[789][01]\d{8}$/.test(phone)) {
      process.stderr.write('Usage: npm run set-owner -- ahmars-food 08030000000\n');
      throw new Error('missing details');
    }
  },
);
