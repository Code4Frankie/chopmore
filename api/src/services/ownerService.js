import { conflict } from '../utils/common.js';

// Gives a kitchen that has no owner yet to someone who has already signed up.
export async function setOwner({ models, audit, slug, phone }) {
  const { User, Vendor } = models;
  const vendor = await Vendor.findOne({ slug }).lean();
  if (!vendor) throw conflict('There is no kitchen with that name.');
  if (await User.exists({ vendorId: vendor._id, vendorRole: 'owner' })) {
    throw conflict('That kitchen already has an owner.');
  }
  await audit.record({
    actorType: 'system',
    action: 'role.owneradding',
    targetType: 'Vendor',
    targetRef: String(vendor._id),
    source: 'script',
  });
  const result = await User.updateOne(
    { phone, role: 'customer', vendorId: { $exists: false } },
    { $set: { vendorId: vendor._id, vendorRole: 'owner' } },
  );
  if (result.modifiedCount !== 1) {
    throw conflict(
      'No matching account. They must sign up first, and not be an admin or in another kitchen.',
    );
  }
}
