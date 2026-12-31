import { City } from '../src/models/City.js';
import { MenuItem } from '../src/models/MenuItem.js';
import { Order } from '../src/models/Order.js';
import { Photo } from '../src/models/Photo.js';
import { User } from '../src/models/User.js';
import { Vendor } from '../src/models/Vendor.js';
import { addTestData, clearTestData } from '../src/services/seedService.js';
import { runScript } from './runScript.js';

const clearing = process.argv.includes('--clear');
const models = { City, MenuItem, Order, Photo, User, Vendor };

await runScript(
  async ({ config, audit, logger }) => {
    if (clearing) {
      logger.info('test data removed', { count: await clearTestData({ config, models, audit }) });
      return;
    }
    const added = await addTestData({ config, models, audit });
    if (!added) {
      process.stdout.write(
        'Nothing added. Either practice data is already there (npm run seed:clear starts again), or Ahmars Food is in real use.\n',
      );
      return;
    }
    process.stdout.write(`\nPractice accounts. They all use the password ${added.password}\n`);
    for (const { phone, name } of added.people) process.stdout.write(`  ${phone}  ${name}\n`);
  },
  (config) => {
    if (!config.demoMode) {
      process.stderr.write('Practice data needs DEMO_MODE=true. Nothing was changed.\n');
      throw new Error('demo mode is off');
    }
  },
);
