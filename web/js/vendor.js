import {
  action,
  api,
  day,
  field,
  form,
  h,
  isSignedIn,
  naira,
  param,
  picture,
  show,
  start,
  store,
} from './lib.js';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const slug = param('v') || '';
let data;
let cart = store.get(`cart:${slug}`) || {};

const chosen = () => data.items.filter((item) => cart[item.id] && item.isAvailable);
const count = () => chosen().reduce((sum, item) => sum + cart[item.id], 0);
const foodTotal = () => chosen().reduce((sum, item) => sum + item.price * cart[item.id], 0);

function setQuantity(item, quantity) {
  if (quantity > 0) cart[item.id] = Math.min(quantity, 50);
  else delete cart[item.id];
  store.set(`cart:${slug}`, Object.keys(cart).length ? cart : null);
}

function stepper(item, after) {
  const box = h('div', { class: 'stepper' });
  const draw = (focus) => {
    const quantity = cart[item.id] || 0;
    const change = (by) => () => {
      setQuantity(item, quantity + by);
      draw(by > 0 ? 'more' : 'less');
      after();
    };
    box.replaceChildren(
      ...(quantity
        ? [
            h(
              'button',
              {
                type: 'button',
                'data-is': 'less',
                'aria-label': `One less ${item.name}`,
                onclick: change(-1),
              },
              '−',
            ),
            h('output', { 'aria-label': `${quantity} ${item.name}` }, String(quantity)),
          ]
        : []),
      h(
        'button',
        { type: 'button', 'data-is': 'more', 'aria-label': `Add ${item.name}`, onclick: change(1) },
        '+',
      ),
    );
    if (focus) (box.querySelector(`[data-is=${focus}]`) || box.querySelector('button')).focus();
  };
  box.redraw = () => draw();
  draw();
  return box;
}

function menuPage() {
  const { vendor, items, reviews } = data;
  const bar = h('div', { class: 'cartbar' });
  const panel = h('aside', { class: 'cartpanel', 'aria-label': 'Your cart' });
  const steppers = new Map();
  const canOrder = vendor.isOpen && data.cityIsOpen;
  const toCheckout = () => {
    location.hash = 'checkout';
  };
  // Phones get a bar at the bottom. Computers get the whole cart beside the menu.
  const drawCart = () => {
    bar.hidden = !count();
    bar.replaceChildren(action(`View cart (${count()}) · ${naira(foodTotal())}`, toCheckout));
    panel.replaceChildren(
      h('h2', {}, 'Your cart'),
      ...(count()
        ? [
            h(
              'ul',
              { class: 'lines' },
              chosen().map((item) =>
                h(
                  'li',
                  {},
                  h(
                    'span',
                    {},
                    item.name,
                    h('br'),
                    h('span', { class: 'hint' }, naira(item.price * cart[item.id])),
                  ),
                  panelStepper(item),
                ),
              ),
            ),
            h(
              'ul',
              { class: 'lines totals' },
              h('li', { class: 'sum' }, h('span', {}, 'Food total'), h('span', {}, naira(foodTotal()))),
            ),
            action('Go to checkout', toCheckout),
          ]
        : [
            h(
              'p',
              { class: 'hint' },
              canOrder ? 'Press + beside a dish to add it.' : 'You can order when the kitchen is open.',
            ),
          ]),
    );
  };
  // Changing the cart beside the menu also updates the dish in the menu.
  const panelStepper = (item) => {
    const box = stepper(item, () => {
      const pressed = document.activeElement?.dataset.is;
      steppers.get(item.id)?.redraw();
      drawCart();
      const same = panel.querySelector(`[data-item="${item.id}"] [data-is="${pressed}"]`);
      (same || panel.querySelector('button') || steppers.get(item.id)?.querySelector('button'))?.focus();
    });
    box.dataset.item = item.id;
    return box;
  };
  const menuStepper = (item) => {
    const box = stepper(item, drawCart);
    steppers.set(item.id, box);
    return box;
  };
  // Main meals first: sections follow their dearest dish, which leaves drinks near the end.
  const sections = [
    ...new Set([...items].sort((one, two) => two.price - one.price).map((item) => item.category)),
  ];
  drawCart();
  const page = [
    picture(vendor.photoId, vendor.name, 'banner'),
    h('h1', {}, vendor.name),
    vendor.about && h('p', {}, vendor.about),
    h(
      'p',
      { class: 'facts' },
      h('span', { class: vendor.isOpen ? 'open' : 'shut' }, vendor.isOpen ? 'Open now' : 'Closed'),
      vendor.stars && h('span', {}, `${vendor.stars} ★ (${vendor.starCount})`),
      h('span', {}, `Hygiene check passed ${day(vendor.hygieneCheckedOn)}`),
    ),
    !data.cityIsOpen && h('p', { class: 'notice' }, 'ChopMore is not taking orders in this city yet.'),
    !items.length && h('p', { class: 'empty' }, 'The menu is not ready yet.'),
    sections.map((section) =>
      h(
        'section',
        {},
        h('h2', {}, section),
        h(
          'ul',
          { class: 'menu' },
          items
            .filter((item) => item.category === section)
            .map((item) =>
              h(
                'li',
                { class: item.isAvailable ? '' : 'gone' },
                item.photoId && picture(item.photoId, item.name, 'thumb'),
                h(
                  'div',
                  { class: 'grow' },
                  h('h3', {}, item.name),
                  item.description && h('p', { class: 'hint' }, item.description),
                  h('p', { class: 'price' }, naira(item.price)),
                ),
                item.isAvailable ? canOrder && menuStepper(item) : h('span', { class: 'hint' }, 'Sold out'),
              ),
            ),
        ),
      ),
    ),
    h(
      'details',
      {},
      h('summary', {}, 'Opening hours and address'),
      h('p', {}, vendor.address),
      h(
        'ul',
        { class: 'lines' },
        DAYS.map((name, index) => {
          const hours = vendor.hours[index];
          return h(
            'li',
            {},
            h('span', {}, name),
            h('span', {}, hours?.open ? `${hours.open} to ${hours.close}` : 'Closed'),
          );
        }),
      ),
    ),
    reviews.length > 0 &&
      h(
        'section',
        {},
        h('h2', {}, 'Reviews'),
        h(
          'ul',
          { class: 'reviews' },
          reviews.map((review) =>
            h(
              'li',
              {},
              h('p', {}, h('b', {}, `${review.stars} ★ `), review.comment),
              h('p', { class: 'hint' }, day(review.createdAt)),
              review.reply && h('p', { class: 'notice' }, h('b', {}, `${vendor.name}: `), review.reply),
            ),
          ),
        ),
      ),
    bar,
  ];
  show(h('div', { class: 'split' }, h('div', {}, page), panel));
}

function checkoutPage() {
  const { vendor } = data;
  if (!count()) {
    location.hash = '';
    return;
  }
  const details = store.get(`checkout:${slug}`) || {};
  const canDeliver = vendor.deliveryAreas.length > 0;
  let method = details.method || (canDeliver ? 'delivery' : 'pickup');
  if (method === 'delivery' && !canDeliver) method = 'pickup';
  if (method === 'pickup' && !vendor.offersPickup) method = 'delivery';

  const summary = h('div', { class: 'summary' });
  const place = h('div');
  const feeFor = (name) => vendor.deliveryAreas.find((area) => area.name === name)?.fee || 0;
  const areaOf = () => place.querySelector('[name=area]')?.value;
  const total = () => foodTotal() + (method === 'delivery' ? feeFor(areaOf()) : 0);

  const drawSummary = () => {
    summary.replaceChildren(
      h(
        'ul',
        { class: 'lines' },
        chosen().map((item) =>
          h(
            'li',
            {},
            h(
              'span',
              {},
              item.name,
              h('br'),
              h('span', { class: 'hint' }, naira(item.price * cart[item.id])),
            ),
            stepper(item, () => (count() ? drawSummary() : checkoutPage())),
          ),
        ),
      ),
      h(
        'ul',
        { class: 'lines totals' },
        method === 'delivery' &&
          h(
            'li',
            {},
            h('span', {}, 'Delivery'),
            h('span', {}, areaOf() ? naira(feeFor(areaOf())) : 'Choose an area'),
          ),
        h('li', { class: 'sum' }, h('span', {}, 'Total'), h('span', {}, naira(total()))),
      ),
    );
  };
  const drawPlace = () => {
    place.replaceChildren(
      ...(method === 'delivery'
        ? [
            field('Delivery area', 'area', {
              required: true,
              value: details.area || '',
              onchange: drawSummary,
              options: [
                ['', 'Choose an area'],
                ...vendor.deliveryAreas.map((area) => [
                  area.name,
                  `${area.name} (${area.fee ? naira(area.fee) : 'free'})`,
                ]),
              ],
            }),
            field('Address', 'address', {
              required: true,
              maxlength: 200,
              value: details.address || '',
              autocomplete: 'street-address',
              hint: 'House number, street and a landmark',
            }),
          ]
        : [h('p', { class: 'notice' }, `Collect from ${vendor.address}`)]),
    );
    drawSummary();
  };
  const choice = (value, text) =>
    h(
      'label',
      { class: 'choice' },
      h('input', {
        type: 'radio',
        name: 'method',
        value,
        checked: method === value,
        onchange: () => {
          method = value;
          drawPlace();
        },
      }),
      text,
    );

  // Kept until the order is placed, so pressing the button twice cannot order twice.
  let requestKey = details.requestKey || crypto.randomUUID();
  drawPlace();
  show(
    h('p', {}, h('a', { href: '#' }, `← Back to ${vendor.name}`)),
    h('h1', {}, 'Your order'),
    h(
      'div',
      { class: 'split checkout' },
      summary,
      form(
        [
          canDeliver &&
            vendor.offersPickup &&
            h(
              'fieldset',
              {},
              h('legend', {}, 'How would you like it?'),
              choice('delivery', 'Delivery'),
              choice('pickup', 'Pickup'),
            ),
          place,
          field('Note for the kitchen (optional)', 'note', {
            maxlength: 200,
            value: details.note || '',
            hint: 'For example: no pepper',
          }),
        ],
        isSignedIn() ? 'Continue to payment' : 'Sign in to continue',
        async (values) => {
          store.set(`checkout:${slug}`, { ...values, method, requestKey });
          if (!isSignedIn()) {
            location.href = `/signin?next=${encodeURIComponent(`/vendor?v=${slug}#checkout`)}`;
            return;
          }
          let order;
          try {
            order = await api('POST', '/orders', {
              requestKey,
              vendorId: vendor.id,
              items: chosen().map((item) => ({ itemId: item.id, quantity: cart[item.id] })),
              expectedTotal: total(),
              method,
              ...(method === 'delivery' ? { area: values.area, address: values.address } : {}),
              note: values.note,
            });
          } catch (error) {
            if (error.code === 'ALREADY_ORDERED') requestKey = crypto.randomUUID();
            if (error.status === 409) {
              data = await api('GET', `/vendors/${slug}`);
              drawSummary();
            }
            throw error;
          }
          store.set(`cart:${slug}`, null);
          store.set(`checkout:${slug}`, null);
          // If the payment page does not open, the order page has a Pay button.
          const { payUrl } = await api('POST', `/orders/${order.id}/pay`).catch(() => ({
            payUrl: `/order?id=${order.id}`,
          }));
          location.href = payUrl;
        },
      ),
    ),
  );
}

const draw = () => {
  document.title = `${data.vendor.name} | ChopMore`;
  if (location.hash === '#checkout') checkoutPage();
  else menuPage();
  window.scrollTo(0, 0);
};
start(async () => {
  data = await api('GET', `/vendors/${encodeURIComponent(slug || 'none')}`);
  cart = Object.fromEntries(Object.entries(cart).filter(([id]) => data.items.some((item) => item.id === id)));
  draw();
  window.addEventListener('hashchange', draw);
});
