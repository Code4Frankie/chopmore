import { Complaint } from '../models/Complaint.js';
import { Order } from '../models/Order.js';
import { Review } from '../models/Review.js';
import { TeamInvite } from '../models/TeamInvite.js';
import { User } from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { conflict, secretText } from '../utils/common.js';
import { passwordMatches } from './passwordService.js';

const REMOVED = 'Removed when the account was deleted';
const OPEN_ORDERS = ['paid', 'preparing', 'ready', 'on_the_way'];

export function createAccountService({ auth, vendors, audit }) {
  const show = (user) => ({
    name: user.name,
    phone: user.phone,
    role: user.role,
    vendorRole: user.vendorRole,
  });
  return {
    show: async (ctx) => ({ ...show(ctx.user), invites: await vendors.myInvites(ctx.user) }),

    async update(ctx, { name }) {
      const user = await User.findOneAndUpdate(
        { _id: ctx.user._id },
        { $set: { name } },
        { returnDocument: 'after' },
      ).lean();
      await audit(ctx, 'account.updated', 'User', user._id, ['name']);
      return show(user);
    },

    // Order records stay for the accounts, with the personal details taken out.
    async remove(ctx, { password }) {
      const { _id, phone, role, vendorRole, passwordHash } = ctx.user;
      if (!(await passwordMatches(password, passwordHash))) {
        throw new AppError(400, 'PASSWORD_WRONG', 'That password is wrong.');
      }
      if (role === 'admin' || vendorRole === 'owner') {
        throw conflict('Ask ChopMore support to close this account, because others depend on it.');
      }
      if (await Order.exists({ customerId: _id, status: { $in: OPEN_ORDERS } })) {
        throw conflict('You have an order in progress. Try again when it is finished.');
      }
      await audit(ctx, 'account.deleted', 'User', _id);
      // Checked again here, in case they became an owner a moment ago.
      const closed = await User.updateOne(
        { _id, vendorRole: { $ne: 'owner' }, role: { $ne: 'admin' } },
        {
          $set: { phone: `deleted-${_id}`, name: 'Deleted account', passwordHash: secretText() },
          $unset: { vendorId: '', vendorRole: '' },
          $inc: { tokenVersion: 1 },
        },
      );
      if (closed.modifiedCount !== 1) throw conflict('Your account just changed. Please try again.');
      // If a payment for one of these still arrives, it is sent back.
      await Order.updateMany(
        { customerId: _id, status: 'awaiting_payment' },
        {
          $set: { status: 'cancelled', cancelledBy: 'customer' },
          $push: { history: { status: 'cancelled', at: new Date() } },
        },
      );
      await Order.updateMany(
        { customerId: _id },
        { $set: { customerName: '', customerPhone: '', address: '', note: '', detailsRemoved: true } },
      );
      await Complaint.updateMany({ customerId: _id }, { $set: { text: REMOVED, reply: '' } });
      await Review.updateMany({ customerId: _id }, { $set: { comment: '', reply: '' } });
      await TeamInvite.deleteMany({ phone });
      await auth.endAllSessions(_id);
      return { message: 'Your account and personal details have been deleted.' };
    },
  };
}
