import { MenuItem } from '../models/MenuItem.js';
import { Photo } from '../models/Photo.js';
import { Vendor } from '../models/Vendor.js';
import { addAhmarsFood } from '../tenants/ahmars-food/index.js';

export const name = '003-ahmars-food';

export async function up() {
  await addAhmarsFood({ Vendor, MenuItem, Photo });
}
