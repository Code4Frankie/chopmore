import { Photo } from '../models/Photo.js';
import { AppError } from '../utils/AppError.js';
import { missing } from '../utils/common.js';

const notJpeg = () => new AppError(400, 'PHOTO_NOT_ACCEPTED', 'Use a JPEG photo smaller than 1 MB.');

// Reads the file's real structure instead of trusting its name, and copies only the parts needed
// to draw the picture. Location, phone model and other hidden details are left behind.
export function cleanJpeg(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 4 || bytes.readUInt16BE(0) !== 0xffd8) throw notJpeg();
  const kept = [bytes.subarray(0, 2)];
  let at = 2;
  let hasFrame = false;
  while (at + 4 <= bytes.length) {
    if (bytes[at] !== 0xff) throw notJpeg();
    const marker = bytes[at + 1];
    const length = bytes.readUInt16BE(at + 2);
    const end = at + 2 + length;
    if (length < 2 || end > bytes.length) throw notJpeg();
    if (marker === 0xda) {
      // The first end mark is the real one. Some phones hide a second picture after it.
      const close = bytes.indexOf(Buffer.from([0xff, 0xd9]), end);
      if (!hasFrame || close < end) throw notJpeg();
      kept.push(bytes.subarray(at, close + 2));
      return Buffer.concat(kept);
    }
    if (marker >= 0xc0 && marker <= 0xc2) hasFrame = true;
    const isHiddenDetail = (marker >= 0xe0 && marker <= 0xef) || marker === 0xfe;
    if (!isHiddenDetail) kept.push(bytes.subarray(at, end));
    at = end;
  }
  throw notJpeg();
}

export const photoService = {
  async save(vendorId, bytes) {
    const photo = await Photo.create({ vendorId, data: cleanJpeg(bytes).toString('base64') });
    return photo._id;
  },
  async read(id) {
    const photo = await Photo.findOne({ _id: id }).lean();
    if (!photo) throw missing();
    return Buffer.from(photo.data, 'base64');
  },
  async remove(id) {
    if (id) await Photo.deleteMany({ _id: id });
  },
};
