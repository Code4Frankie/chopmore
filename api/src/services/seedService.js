import { randomBytes } from 'node:crypto';
import { HYGIENE_POINTS } from '../models/Vendor.js';
import { SLUG, addAhmarsFood } from '../tenants/ahmars-food/index.js';
import { DAY } from '../utils/common.js';
import { hashPassword } from './passwordService.js';

// Practice mode opens Ahmars Food with practice staff, so the whole journey can be tried.
// The approval, commission and delivery fees below are examples, not the real ones.
const PEOPLE = [
  { phone: '2349010000001', name: 'Practice Admin', role: 'admin' },
  { phone: '2349010000002', name: 'Practice Owner', vendorRole: 'owner' },
  { phone: '2349010000003', name: 'Practice Rider', vendorRole: 'rider' },
  { phone: '2349010000004', name: 'Practice Customer' },
];
const EXAMPLE_FEES = [
  ['Akunza', 600],
  ['Fulafia', 600],
  ['Gandu', 1200],
  ['Lafia', 1800],
];

export function assertDemoMode(config) {
  if (!config.demoMode) throw new Error('Practice data needs DEMO_MODE=true. Nothing was changed');
}

const note = (audit, action) =>
  audit.record({ actorType: 'system', action, targetType: 'City', source: 'script' });

// Returns null when there is nothing safe to do: the practice data is already there, or
// Ahmars Food is in real use.
export async function addTestData({ config, models, audit, now = Date.now() }) {
  assertDemoMode(config);
  const { City, User, Vendor } = models;
  // Written first: a repeated audit entry is better than a missing one.
  await note(audit, 'testdata.adding');
  await addAhmarsFood(models);
  const vendor = await Vendor.findOneAndUpdate(
    { slug: SLUG, status: 'submitted', isTestData: false },
    {
      $set: {
        status: 'approved',
        declared: HYGIENE_POINTS,
        hygieneCheckedOn: new Date(now),
        hygieneExpiresOn: new Date(now + 180 * DAY),
        isAcceptingOrders: true,
        hours: Array.from({ length: 7 }, () => ({ open: '00:00', close: '23:59' })),
        deliveryAreas: EXAMPLE_FEES.map(([name, naira]) => ({ name, fee: naira * 100 })),
        commissionPercent: 10,
        isTestData: true,
      },
    },
    { returnDocument: 'after' },
  ).lean();
  if (!vendor) return null;

  // A new password every time, shown once on your screen.
  const password = randomBytes(6).toString('hex');
  const passwordHash = await hashPassword(password);
  for (const person of PEOPLE) {
    await User.create({
      ...person,
      ...(person.vendorRole ? { vendorId: vendor._id } : {}),
      passwordHash,
      isTestData: true,
    });
  }
  await City.updateOne({ slug: 'lafia' }, { $set: { isOpen: true } });
  return { password, people: PEOPLE.map(({ phone, name }) => ({ phone: phone.replace(/^234/, '0'), name })) };
}

// Puts Ahmars Food back to how it first arrived, and removes everything else marked as test data.
export async function clearTestData({ config, models, audit }) {
  assertDemoMode(config);
  const { City, MenuItem, Photo, Vendor } = models;
  await note(audit, 'testdata.clearing');
  const vendors = await Vendor.find({ isTestData: true }).limit(1000).lean();
  const vendorId = { $in: vendors.map((vendor) => vendor._id) };
  let count = 0;
  for (const [model, filter] of [
    [models.Order, { isTestData: true }],
    [Photo, { vendorId }],
    [MenuItem, { vendorId }],
    [Vendor, { isTestData: true }],
    [models.User, { isTestData: true }],
  ]) {
    count += (await model.deleteMany(filter)).deletedCount;
  }
  await addAhmarsFood(models);
  await City.updateOne({ slug: 'lafia' }, { $set: { isOpen: false } });
  return count;
}
