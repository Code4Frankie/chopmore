import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { cleanJpeg } from '../../services/photoService.js';

// ChopMore's first kitchen. Menu, prices and address are from ahmarsfood.frankiecode.org.ng on
// 31 December 2026. After it is added, the kitchen changes its own menu on the Kitchen page.
export const SLUG = 'ahmars-food';

const DETAILS = {
  name: 'Ahmars Food',
  kind: 'restaurant',
  about:
    'Cooked with love, trust in the taste. Jollof and fried rice, shawarma, grilled chicken, and swallow with soup.',
  citySlug: 'lafia',
  address: 'Maraba Akunza, Federal University Lafia',
  phone: '2348114077101',
};

// [photo, menu section, name, description, price in naira]
export const MENU = [
  ['jollof-chicken', 'Rice', 'Jollof Rice + Chicken', 'Party-style jollof with grilled chicken', 4000],
  ['fried-rice-chicken', 'Rice', 'Fried Rice With Chicken', 'Vegetable fried rice with chicken', 4000],
  ['combo', 'Rice', 'Jollof & Fried Rice Combo', 'Half jollof, half fried rice', 1200],
  ['shawarma-sausage', 'Shawarma', 'Chicken Shawarma + Single Sausage', '', 4000],
  [
    'shawarma-plain',
    'Shawarma',
    'Chicken Shawarma, No Sausage',
    'Grilled chicken, vegetables and sauce',
    3000,
  ],
  ['grilled-chicken', 'Grill', 'Grilled Chicken', 'Well-grilled chicken', 2500],
  [
    'vegetable-soup',
    'Swallow and soups',
    'Fufu or Eba + Vegetable Soup',
    'With one portion of goat meat. Say fufu or eba in your note',
    2000,
  ],
  [
    'egusi',
    'Swallow and soups',
    'Eba or Fufu + Egusi Soup',
    'With one portion of goat meat. Say eba or fufu in your note',
    1800,
  ],
  ['poundo', 'Swallow and soups', 'Poundo', 'Smooth poundo yam', 1000],
  ['yoghurt', 'Drinks', 'Yoghurt (Chilled)', 'Plain or fruit-mixed', 1500],
  ['kunu-aya', 'Drinks', 'Kunu Aya', 'Chilled, spiced tigernut and cereal drink', 1000],
  ['table-water', 'Drinks', 'Table Water', '', 300],
];

// The same id every time, so adding the kitchen twice cannot make two of anything.
const idFor = (name) => createHash('sha256').update(`${SLUG}:${name}`).digest('hex').slice(0, 24);
const addOnce = (model, _id, fields) => model.updateOne({ _id }, { $setOnInsert: fields }, { upsert: true });

async function addPhoto(Photo, vendorId, name) {
  const bytes = await readFile(new URL(`./photos/${name}.jpg`, import.meta.url));
  const id = idFor(`photo:${name}`);
  await addOnce(Photo, id, { vendorId, data: cleanJpeg(bytes).toString('base64') });
  return id;
}

// Adds the kitchen and its menu. It stays hidden, like every new kitchen, until an admin records
// a hygiene visit and sets the commission.
export async function addAhmarsFood({ Vendor, MenuItem, Photo }) {
  const vendorId = idFor('vendor');
  const photoId = await addPhoto(Photo, vendorId, 'cover');
  await addOnce(Vendor, vendorId, { ...DETAILS, slug: SLUG, photoId, isFeatured: true });
  for (const [photo, category, name, description, naira] of MENU) {
    await addOnce(MenuItem, idFor(`item:${photo}`), {
      vendorId,
      category,
      name,
      description,
      price: naira * 100,
      photoId: await addPhoto(Photo, vendorId, photo),
    });
  }
  return vendorId;
}
