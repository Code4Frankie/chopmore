import { appStrip } from './install.js';
import { api, h, naira, param, picture, show, start } from './lib.js';

const KINDS = { restaurant: 'Restaurant', home_kitchen: 'Home kitchen', food_vendor: 'Food vendor' };

const card = (vendor) =>
  h(
    'li',
    {},
    h(
      'a',
      { class: 'vendor', href: `/vendor?v=${vendor.slug}` },
      picture(vendor.photoId, vendor.name, 'cover'),
      h(
        'div',
        {},
        h('h2', {}, vendor.name),
        h(
          'p',
          { class: 'hint' },
          [KINDS[vendor.kind], vendor.stars && `${vendor.stars} ★ (${vendor.starCount})`]
            .filter(Boolean)
            .join(' · '),
        ),
        h('p', { class: vendor.isOpen ? 'open' : 'shut' }, vendor.isOpen ? 'Open now' : 'Closed'),
      ),
    ),
  );

const dishCard = (dish) =>
  h(
    'li',
    {},
    h(
      'a',
      { class: 'dish', href: `/vendor?v=${dish.vendorSlug}` },
      picture(dish.photoId, dish.name, 'dish-photo'),
      h('h3', {}, dish.name),
      h('p', { class: 'price' }, naira(dish.price)),
      h('p', { class: 'hint' }, dish.vendorName),
    ),
  );

start(async function draw() {
  const q = param('q') || '';
  const page = Number(param('page')) || 1;
  const data = await api('GET', `/vendors?${new URLSearchParams({ ...(q ? { q } : {}), page })}`);
  const search = h(
    'form',
    { class: 'search', role: 'search', action: '/' },
    h('label', { for: 'q', class: 'sr-only' }, 'Search for food or a vendor'),
    h('input', {
      id: 'q',
      name: 'q',
      type: 'search',
      value: q,
      placeholder: 'Jollof, tuwo, shawarma…',
      maxlength: 60,
    }),
    h('button', { class: 'button' }, 'Search'),
  );
  const older = (number, text) =>
    h(
      'a',
      { class: 'button quiet', href: `/?${new URLSearchParams({ ...(q ? { q } : {}), page: number })}` },
      text,
    );
  show(
    !q &&
      h(
        'section',
        { class: 'hero' },
        h(
          'div',
          {},
          h('h1', {}, 'Hygienic Food. More Choices.'),
          h('p', { class: 'hausa', lang: 'ha' }, 'Ci Ka Ƙoshi!'),
          search,
        ),
        h('img', {
          class: 'hero-mark',
          src: '/hero-food.jpg',
          alt: 'Fried plantain, chicken and jollof rice on a black plate',
          width: 1000,
          height: 750,
          loading: 'lazy',
        }),
      ),
    !q && appStrip(),
    q && [h('h1', {}, `Results for “${q}”`), search],
    !data.cityIsOpen &&
      h(
        'p',
        { class: 'notice' },
        'We are getting ready in Lafia. You can look around, and ordering opens soon.',
      ),
    data.dishes.length > 0 &&
      h(
        'section',
        {},
        h('h2', {}, 'Hungry? Start here'),
        h('ul', { class: 'dishes' }, data.dishes.map(dishCard)),
      ),
    !q && data.vendors.length > 0 && h('h2', {}, 'Kitchens'),
    data.vendors.length > 0
      ? h('ul', { class: 'vendors' }, data.vendors.map(card))
      : h(
          'p',
          { class: 'empty' },
          q
            ? 'Nothing matched. Try one word, like “rice”.'
            : 'Our first kitchens are being checked. Please come back soon.',
        ),
    h(
      'div',
      { class: 'row' },
      page > 1 && older(page - 1, 'Previous'),
      data.hasMore && older(page + 1, 'More'),
    ),
  );
});
