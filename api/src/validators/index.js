import Joi from 'joi';
import { HYGIENE_POINTS } from '../models/Vendor.js';

// Every input check lives here. Unknown fields are always refused.
const text = (max) => Joi.string().trim().min(1).max(max);
const optionalText = (max) => Joi.string().trim().allow('').max(max);
const phone = Joi.string().pattern(/^(\+?234|0)[789][01]\d{8}$/);
const code = Joi.string().pattern(/^\d{6}$/);
const password = Joi.string().min(8).max(100);
const id = Joi.string().pattern(/^[a-f0-9]{24}$/);
const kobo = Joi.number().integer().min(100).max(100000000);
const time = Joi.string().pattern(/^([01]\d|2[0-3]):[0-5]\d$/);
const object = (fields) => Joi.object(fields);

export const idParams = object({ id: id.required() });
export const slugParams = object({
  slug: Joi.string()
    .pattern(/^[a-z0-9-]{2,80}$/)
    .required(),
});
export const referenceParams = object({
  reference: Joi.string()
    .pattern(/^[A-Z0-9-]{6,40}$/)
    .required(),
});

export const requestCode = object({
  phone: phone.required(),
  purpose: Joi.string().valid('signup', 'reset').required(),
});
export const signUp = object({
  phone: phone.required(),
  code: code.required(),
  name: text(60).required(),
  password: password.required(),
});
export const resetPassword = object({
  phone: phone.required(),
  code: code.required(),
  password: password.required(),
});
export const signIn = object({ phone: phone.required(), password: Joi.string().min(1).max(100).required() });
export const refresh = object({
  refreshToken: Joi.string()
    .pattern(/^[A-Za-z0-9_-]{43}$/)
    .required(),
});
export const updateMe = object({ name: text(60).required() });
export const changePassword = object({
  currentPassword: Joi.string().min(1).max(100).required(),
  newPassword: password.required(),
});
export const confirmPassword = object({ password: Joi.string().min(1).max(100).required() });

const declared = Joi.array()
  .items(Joi.string().valid(...HYGIENE_POINTS))
  .unique()
  .max(HYGIENE_POINTS.length);
export const applyVendor = object({
  name: text(80).required(),
  kind: Joi.string().valid('restaurant', 'home_kitchen', 'food_vendor').required(),
  about: optionalText(300),
  address: text(160).required(),
  phone: phone.required(),
  declared: declared.required(),
});
export const updateVendor = object({
  name: text(80),
  about: optionalText(300),
  address: text(160),
  phone,
  isAcceptingOrders: Joi.boolean(),
  offersPickup: Joi.boolean(),
  hours: Joi.array()
    .length(7)
    .items(object({ open: time, close: time })),
  deliveryAreas: Joi.array()
    .max(40)
    .items(object({ name: text(60).required(), fee: Joi.number().integer().min(0).max(5000000).required() })),
});
export const invite = object({
  phone: phone.required(),
  vendorRole: Joi.string().valid('staff', 'rider').required(),
});

export const addItem = object({
  name: text(80).required(),
  description: optionalText(200),
  category: text(40).required(),
  price: kobo.required(),
});
export const updateItem = object({
  name: text(80),
  description: optionalText(200),
  category: text(40),
  price: kobo,
  isAvailable: Joi.boolean(),
});

export const listVendors = object({ q: optionalText(60), page: Joi.number().integer().min(1).max(500) });
export const createOrder = object({
  requestKey: Joi.string()
    .pattern(/^[a-zA-Z0-9-]{16,64}$/)
    .required(),
  vendorId: id.required(),
  items: Joi.array()
    .min(1)
    .max(40)
    .unique('itemId')
    .items(object({ itemId: id.required(), quantity: Joi.number().integer().min(1).max(50).required() }))
    .required(),
  // The total the customer saw. If a price has changed since, they are asked to look again.
  expectedTotal: Joi.number().integer().min(100).required(),
  method: Joi.string().valid('delivery', 'pickup').required(),
  area: optionalText(60),
  address: optionalText(200),
  note: optionalText(200),
});
export const reviewReply = object({ reply: text(400).required() });
export const decideName = object({ name: text(80).required(), accept: Joi.boolean().required() });
export const vendorOrders = object({ view: Joi.string().valid('active', 'past') });
export const sendOrder = object({ riderId: id });
export const completeOrder = object({
  code: Joi.string()
    .pattern(/^\d{4}$/)
    .required(),
});
export const review = object({
  stars: Joi.number().integer().min(1).max(5).required(),
  comment: optionalText(400),
});
export const complain = object({
  orderId: id.required(),
  kind: Joi.string().valid('hygiene', 'missing_or_wrong', 'late', 'payment', 'other').required(),
  text: text(800).required(),
});

export const adminVendors = object({
  status: Joi.string().valid('submitted', 'approved', 'rejected', 'suspended', 'renaming'),
});
export const approveVendor = object({
  checked: declared.length(HYGIENE_POINTS.length).required(),
  commissionPercent: Joi.number().min(0).max(50).required(),
  paystackSubaccount: Joi.string().pattern(/^ACCT_[a-zA-Z0-9]+$/),
});
export const reason = object({ reason: text(300).required() });
export const reply = object({ reply: text(800).required() });
export const cityUpdate = object({ isOpen: Joi.boolean().required() });
export const findOrder = object({
  ref: Joi.string()
    .pattern(/^CM-[A-Z0-9]{8}$/)
    .required(),
});
export const auditPage = object({ before: Joi.string().isoDate() });
export const dateRange = object({
  from: Joi.string().isoDate().required(),
  to: Joi.string().isoDate().required(),
});
