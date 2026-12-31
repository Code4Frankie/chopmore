import { City } from '../models/City.js';
import { MenuItem } from '../models/MenuItem.js';
import { Review } from '../models/Review.js';
import { TeamInvite } from '../models/TeamInvite.js';
import { User } from '../models/User.js';
import { Vendor } from '../models/Vendor.js';
import { AppError } from '../utils/AppError.js';
import {
  DUPLICATE_KEY,
  conflict,
  digits,
  escapeRegex,
  lagosNow,
  missing,
  slugify,
  toPhone,
} from '../utils/common.js';
import { photoService } from './photoService.js';

const PAGE_SIZE = 24;

// Customers only ever see vendors whose hygiene check is approved and still in date.
export const visibleVendors = () => ({ status: 'approved', hygieneExpiresOn: { $gt: new Date() } });

export function isOpenNow(vendor, date = new Date()) {
  const { day, time } = lagosNow(date);
  const today = vendor.hours[day];
  return Boolean(vendor.isAcceptingOrders && today?.open && time >= today.open && time < today.close);
}

const publicVendor = (vendor) => ({
  id: vendor._id,
  slug: vendor.slug,
  name: vendor.name,
  kind: vendor.kind,
  about: vendor.about,
  address: vendor.address,
  photoId: vendor.photoId,
  hours: vendor.hours,
  offersPickup: vendor.offersPickup,
  deliveryAreas: vendor.deliveryAreas,
  isOpen: isOpenNow(vendor),
  hygieneCheckedOn: vendor.hygieneCheckedOn,
  stars: vendor.starCount ? Math.round((vendor.starTotal / vendor.starCount) * 10) / 10 : null,
  starCount: vendor.starCount,
});

const publicItem = (item) => ({
  id: item._id,
  name: item.name,
  description: item.description,
  category: item.category,
  price: item.price,
  isAvailable: item.isAvailable,
  photoId: item.photoId,
});

const ownVendor = (vendor) => ({
  ...publicVendor(vendor),
  phone: vendor.phone,
  status: vendor.status,
  statusReason: vendor.statusReason,
  requestedName: vendor.requestedName,
  isAcceptingOrders: vendor.isAcceptingOrders,
  hygieneExpiresOn: vendor.hygieneExpiresOn,
  commissionPercent: vendor.commissionPercent,
});

export function createVendorService({ audit, alerts }) {
  const itemsOf = (vendorId) =>
    MenuItem.find({ vendorId, isDeleted: false }).sort({ category: 1, name: 1 }).limit(300).lean();

  // A few dishes with photos for the home page, main meals first.
  async function dishesFrom(vendors) {
    const names = new Map(vendors.map((vendor) => [String(vendor._id), vendor]));
    const dishes = await MenuItem.find({
      vendorId: { $in: vendors.map((vendor) => vendor._id) },
      isDeleted: false,
      isAvailable: true,
      photoId: { $exists: true },
    })
      .sort({ price: -1, name: 1 })
      .limit(8)
      .lean();
    return dishes.map((dish) => {
      const vendor = names.get(String(dish.vendorId));
      return { ...publicItem(dish), vendorName: vendor.name, vendorSlug: vendor.slug };
    });
  }

  async function changeOwn(ctx, set, action = 'vendor.updated') {
    await audit(ctx, action, 'Vendor', ctx.user.vendorId, Object.keys(set));
    const vendor = await Vendor.findOneAndUpdate(
      { _id: ctx.user.vendorId },
      { $set: set },
      { returnDocument: 'after' },
    ).lean();
    return ownVendor(vendor);
  }

  return {
    async list({ q, page = 1 }) {
      const filter = visibleVendors();
      if (q) {
        const match = { $regex: escapeRegex(q), $options: 'i' };
        const dishes = await MenuItem.find({ name: match, isDeleted: false, isAvailable: true })
          .limit(500)
          .lean();
        filter.$or = [{ name: match }, { _id: { $in: dishes.map((dish) => dish.vendorId) } }];
      }
      const [vendors, city] = await Promise.all([
        Vendor.find(filter)
          .sort({ isFeatured: -1, isAcceptingOrders: -1, name: 1 })
          .skip((page - 1) * PAGE_SIZE)
          .limit(PAGE_SIZE + 1)
          .lean(),
        City.findOne({ slug: 'lafia' }).lean(),
      ]);
      const shown = vendors.slice(0, PAGE_SIZE);
      return {
        cityIsOpen: Boolean(city?.isOpen),
        vendors: shown.map(publicVendor),
        dishes: q || page > 1 ? [] : await dishesFrom(shown),
        hasMore: vendors.length > PAGE_SIZE,
      };
    },

    async show({ slug }) {
      const vendor = await Vendor.findOne({ ...visibleVendors(), slug }).lean();
      if (!vendor) throw missing();
      const [items, reviews, city] = await Promise.all([
        itemsOf(vendor._id),
        Review.find({ vendorId: vendor._id, isHidden: false }).sort({ createdAt: -1 }).limit(20).lean(),
        City.findOne({ slug: vendor.citySlug }).lean(),
      ]);
      return {
        cityIsOpen: Boolean(city?.isOpen),
        vendor: publicVendor(vendor),
        items: items.map(publicItem),
        reviews: reviews.map(({ stars, comment, reply, createdAt }) => ({
          stars,
          comment,
          reply,
          createdAt,
        })),
      };
    },

    async apply(ctx, input) {
      if (ctx.user.role === 'admin') throw conflict('Use a separate account for a food business.');
      if (ctx.user.vendorId) throw conflict('Your account already belongs to a food business.');
      const fields = { ...input, phone: toPhone(input.phone), isTestData: ctx.isDemo };
      const slug = slugify(input.name);
      let vendor;
      try {
        vendor = await Vendor.create({ ...fields, slug });
      } catch (error) {
        if (error.code !== DUPLICATE_KEY) throw error;
        vendor = await Vendor.create({ ...fields, slug: `${slug}-${digits(5)}` });
      }
      const joined = await User.updateOne(
        { _id: ctx.user._id, vendorId: { $exists: false } },
        { $set: { vendorId: vendor._id, vendorRole: 'owner' } },
      );
      if (joined.modifiedCount !== 1) {
        await Vendor.deleteOne({ _id: vendor._id });
        throw conflict('Your account already belongs to a food business.');
      }
      await audit(ctx, 'vendor.applied', 'Vendor', vendor._id);
      return ownVendor(vendor);
    },

    async own(ctx) {
      const vendor = await Vendor.findOne({ _id: ctx.user.vendorId }).lean();
      return { vendor: ownVendor(vendor), items: (await itemsOf(vendor._id)).map(publicItem) };
    },

    async update(ctx, input) {
      const set = { ...input };
      if (set.phone) set.phone = toPhone(set.phone);
      if (set.name) {
        const vendor = await Vendor.findOne({ _id: ctx.user.vendorId }).lean();
        const isChecked = ['approved', 'suspended'].includes(vendor.status);
        // The hygiene check was for the name customers see now, so an admin agrees to a new one.
        // Typing the current name again withdraws the request.
        set.requestedName = isChecked && set.name !== vendor.name ? set.name : '';
        if (isChecked) delete set.name;
        if (set.requestedName) alerts.now('a kitchen asked to change its name');
      }
      for (const day of set.hours || []) {
        if (Boolean(day.open) !== Boolean(day.close) || (day.open && day.open >= day.close)) {
          throw new AppError(400, 'CHECK_INPUT', 'Closing time must be later than opening time.');
        }
      }
      return changeOwn(ctx, set);
    },

    // ----- reviews -----
    async reviews(ctx) {
      const reviews = await Review.find({ vendorId: ctx.user.vendorId, isHidden: false })
        .sort({ createdAt: -1 })
        .limit(100)
        .lean();
      return {
        reviews: reviews.map(({ _id, stars, comment, reply, createdAt }) => ({
          id: _id,
          stars,
          comment,
          reply,
          createdAt,
        })),
      };
    },

    async replyToReview(ctx, id, { reply }) {
      const review = await Review.findOneAndUpdate(
        { _id: id, vendorId: ctx.user.vendorId, isHidden: false },
        { $set: { reply, repliedAt: new Date() } },
        { returnDocument: 'after' },
      ).lean();
      if (!review) throw missing();
      await audit(ctx, 'review.replied', 'Review', review._id, ['reply']);
      return { message: 'Your reply is on your page.' };
    },

    async resubmit(ctx) {
      const vendor = await Vendor.findOneAndUpdate(
        { _id: ctx.user.vendorId, status: 'rejected' },
        { $set: { status: 'submitted', statusReason: '' } },
        { returnDocument: 'after' },
      ).lean();
      if (!vendor) throw conflict('This application cannot be sent again right now.');
      await audit(ctx, 'vendor.resubmitted', 'Vendor', vendor._id);
      return ownVendor(vendor);
    },

    async setPhoto(ctx, bytes) {
      const before = await Vendor.findOne({ _id: ctx.user.vendorId }).lean();
      const photoId = await photoService.save(ctx.user.vendorId, bytes);
      const vendor = await changeOwn(ctx, { photoId });
      await photoService.remove(before.photoId);
      return vendor;
    },

    async addItem(ctx, input) {
      const { vendorId } = ctx.user;
      if ((await MenuItem.countDocuments({ vendorId, isDeleted: false })) >= 300) {
        throw conflict('A menu can hold up to 300 items.');
      }
      const item = await MenuItem.create({ ...input, vendorId, isTestData: ctx.isDemo });
      await audit(ctx, 'menu.added', 'MenuItem', item._id);
      return publicItem(item);
    },

    async updateItem(ctx, id, set) {
      const item = await MenuItem.findOneAndUpdate(
        { _id: id, vendorId: ctx.user.vendorId, isDeleted: false },
        { $set: set },
        { returnDocument: 'after' },
      ).lean();
      if (!item) throw missing();
      await audit(ctx, 'menu.updated', 'MenuItem', item._id, Object.keys(set));
      return publicItem(item);
    },

    async setItemPhoto(ctx, id, bytes) {
      const before = await MenuItem.findOne({
        _id: id,
        vendorId: ctx.user.vendorId,
        isDeleted: false,
      }).lean();
      if (!before) throw missing();
      const photoId = await photoService.save(ctx.user.vendorId, bytes);
      const item = await this.updateItem(ctx, id, { photoId });
      await photoService.remove(before.photoId);
      return item;
    },

    async removeItem(ctx, id) {
      await this.updateItem(ctx, id, { isDeleted: true, isAvailable: false });
      return { message: 'Removed from your menu.' };
    },

    // ----- team -----
    async team(ctx) {
      const { vendorId } = ctx.user;
      const [people, invites] = await Promise.all([
        User.find({ vendorId }).sort({ name: 1 }).limit(100).lean(),
        TeamInvite.find({ vendorId }).limit(100).lean(),
      ]);
      return {
        people: people.map((person) => ({
          id: person._id,
          name: person.name,
          vendorRole: person.vendorRole,
        })),
        invites: invites.map((item) => ({ id: item._id, phone: item.phone, vendorRole: item.vendorRole })),
      };
    },

    // The answer never says whether that phone has an account.
    async invite(ctx, { phone, vendorRole }) {
      const { vendorId } = ctx.user;
      if ((await TeamInvite.countDocuments({ vendorId })) >= 50)
        throw conflict('Remove an old invitation first.');
      await TeamInvite.updateOne(
        { vendorId, phone: toPhone(phone) },
        { $set: { vendorRole } },
        { upsert: true },
      );
      await audit(ctx, 'team.invited', 'Vendor', vendorId);
      return { message: 'Invitation saved. They will see it when they sign in with that number.' };
    },

    async cancelInvite(ctx, id) {
      const result = await TeamInvite.deleteOne({ _id: id, vendorId: ctx.user.vendorId });
      if (result.deletedCount !== 1) throw missing();
      await audit(ctx, 'team.invitecancelled', 'Vendor', ctx.user.vendorId);
      return { message: 'Invitation removed.' };
    },

    async myInvites(user) {
      const invites = await TeamInvite.find({ phone: user.phone }).limit(20).lean();
      const vendors = await Vendor.find({ _id: { $in: invites.map((item) => item.vendorId) } }).lean();
      const names = new Map(vendors.map((vendor) => [String(vendor._id), vendor.name]));
      return invites.map((item) => ({
        id: item._id,
        vendorName: names.get(String(item.vendorId)),
        vendorRole: item.vendorRole,
      }));
    },

    async acceptInvite(ctx, id) {
      if (ctx.user.role === 'admin') throw conflict('Use a separate account for a food business.');
      if (ctx.user.vendorId) throw conflict('Your account already belongs to a food business.');
      const found = await TeamInvite.findOne({ _id: id, phone: ctx.user.phone }).lean();
      if (!found) throw missing();
      const joined = await User.updateOne(
        { _id: ctx.user._id, vendorId: { $exists: false } },
        { $set: { vendorId: found.vendorId, vendorRole: found.vendorRole } },
      );
      if (joined.modifiedCount !== 1) throw conflict('Your account already belongs to a food business.');
      await TeamInvite.deleteOne({ _id: id });
      await audit(ctx, 'team.joined', 'Vendor', found.vendorId);
      alerts.now('a role was given');
      return { message: 'You have joined the team.' };
    },

    async removePerson(ctx, id) {
      const result = await User.updateOne(
        { _id: id, vendorId: ctx.user.vendorId, vendorRole: { $in: ['staff', 'rider'] } },
        { $unset: { vendorId: '', vendorRole: '' } },
      );
      if (result.modifiedCount !== 1) throw missing();
      await audit(ctx, 'team.removed', 'User', id);
      alerts.now('a role was removed');
      return { message: 'Removed from your team.' };
    },
  };
}
