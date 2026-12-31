import { AppError } from '../utils/AppError.js';

const HELP = {
  phone: 'Enter a Nigerian mobile number, like 0803 000 0000.',
  code: 'Check the code and try again.',
  password: 'Use a password of at least 8 characters.',
  newPassword: 'Use a new password of at least 8 characters.',
  name: 'Enter a name.',
  address: 'Enter an address.',
  price: 'Enter a price of at least ₦1.',
  category: 'Choose or type a menu section.',
  items: 'Add at least one item.',
  text: 'Tell us what happened.',
  stars: 'Choose from 1 to 5 stars.',
  reason: 'Give a reason.',
  reply: 'Write a reply.',
  hours: 'Check the opening hours.',
  deliveryAreas: 'Check the delivery areas and fees.',
  checked: 'Every hygiene point must be checked before approval.',
  commissionPercent: 'Enter a commission from 0 to 50 percent.',
  paystackSubaccount: 'Enter the Paystack subaccount code. It starts with ACCT_.',
};

export function check(schema, value) {
  const result = schema.validate(value ?? {}, { abortEarly: true, allowUnknown: false });
  if (!result.error) return result.value;
  const { type, path } = result.error.details[0];
  // The caller's own text is never repeated back.
  if (type === 'object.unknown') {
    throw new AppError(400, 'FIELD_NOT_ACCEPTED', 'Something was sent that we do not accept.');
  }
  throw new AppError(400, 'CHECK_INPUT', HELP[path[0]] || 'Please check what you entered and try again.');
}
