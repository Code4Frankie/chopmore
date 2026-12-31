import { Complaint } from '../models/Complaint.js';
import { MenuItem } from '../models/MenuItem.js';
import { Order } from '../models/Order.js';
import { PhoneCode } from '../models/PhoneCode.js';
import { Photo } from '../models/Photo.js';
import { Refund } from '../models/Refund.js';
import { Review } from '../models/Review.js';
import { Session } from '../models/Session.js';
import { Tally } from '../models/Tally.js';
import { TeamInvite } from '../models/TeamInvite.js';
import { User } from '../models/User.js';
import { Vendor } from '../models/Vendor.js';

export const name = '002-marketplace-indexes';

export async function up() {
  const models = [
    Complaint,
    MenuItem,
    Order,
    PhoneCode,
    Photo,
    Refund,
    Review,
    Session,
    Tally,
    TeamInvite,
    User,
    Vendor,
  ];
  for (const model of models) await model.createIndexes();
}
