import {
  action,
  api,
  badge,
  desk,
  field,
  form,
  h,
  itemLines,
  load,
  naira,
  needSignIn,
  photoPicker,
  picture,
  say,
  show,
  start,
  totals,
  when,
} from './lib.js';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const STATE = {
  submitted:
    'We have your application and will contact you to arrange a hygiene visit. You can prepare your menu now.',
  rejected: 'Your application was not accepted yet.',
  suspended: 'Your page is hidden and you cannot take new orders.',
};
const LANES = [
  ['paid', 'New'],
  ['preparing', 'Preparing'],
  ['ready', 'Ready'],
  ['on_the_way', 'On the way'],
];
let me;
let known;
let sound;

const tabs = () => [
  ['orders', 'Orders'],
  ['menu', 'Menu'],
  ...(me.vendorRole === 'owner' ? [['sales', 'Sales']] : []),
  ['reviews', 'Reviews'],
  ...(me.vendorRole === 'owner' ? [['settings', 'Settings']] : []),
  ['team', 'Team'],
];
const tab = () => tabs().find(([name]) => name === location.hash.slice(1))?.[0] || 'orders';
const nav = () =>
  h(
    'nav',
    { class: 'tabs', 'aria-label': 'Kitchen' },
    tabs().map(([name, text]) =>
      h('a', { href: `#${name}`, 'aria-current': tab() === name ? 'page' : undefined }, text),
    ),
  );
const naira2kobo = (value) => Math.round(Number(value) * 100);

function beep() {
  if (!sound || sound.state !== 'running') return;
  const tone = sound.createOscillator();
  const volume = sound.createGain();
  volume.gain.value = 0.2;
  tone.connect(volume).connect(sound.destination);
  tone.frequency.value = 880;
  tone.start();
  tone.stop(sound.currentTime + 0.5);
}

function orderCard(order, riders) {
  const act = (name, body) => async () => {
    await api('POST', `/vendor/orders/${order.id}/${name}`, body?.());
    await load(draw);
  };
  const askCode = () => {
    const code = window.prompt('Ask the customer for their 4-digit code');
    if (!/^\d{4}$/.test(code || '')) throw new Error('Enter the 4 digits.');
    return { code };
  };
  const rider = h(
    'select',
    { 'aria-label': 'Rider' },
    h('option', { value: '' }, 'No rider account'),
    riders.map((person) => h('option', { value: person.id }, person.name)),
  );
  return h(
    'li',
    { class: 'ticket' },
    h(
      'div',
      { class: 'between' },
      h('h3', {}, order.ref),
      badge(order.status, order.status === 'paid' ? 'New order' : undefined),
    ),
    h(
      'p',
      { class: 'hint' },
      `${when(order.createdAt)} · ${order.method === 'delivery' ? 'Delivery' : 'Pickup'}`,
    ),
    itemLines(order),
    totals(order),
    order.note && h('p', { class: 'notice' }, h('b', {}, 'Note: '), order.note),
    order.customerName &&
      h(
        'p',
        {},
        order.customerName,
        ' · ',
        h('a', { href: `tel:+${order.customerPhone}` }, `0${order.customerPhone.slice(3)}`),
      ),
    order.address && h('p', {}, `${order.address}, ${order.area}`),
    h(
      'div',
      { class: 'row' },
      order.status === 'paid' && action('Accept and start', act('accept')),
      order.status === 'preparing' && action('Food is ready', act('ready')),
      order.status === 'ready' &&
        order.method === 'delivery' && [
          riders.length > 0 && rider,
          action(
            'Send out',
            act('send', () => (rider.value ? { riderId: rider.value } : {})),
          ),
        ],
      ((order.status === 'ready' && order.method === 'pickup') || order.status === 'on_the_way') &&
        action('Enter handover code', act('complete', askCode)),
      ['paid', 'preparing', 'ready'].includes(order.status) &&
        action('Cancel and refund', act('cancel'), {
          kind: 'quiet',
          confirm: `Cancel ${order.ref} and refund the customer?`,
        }),
    ),
  );
}

async function ordersTab(vendor) {
  const [active, team] = await Promise.all([api('GET', '/vendor/orders'), api('GET', '/vendor/team')]);
  const riders = team.people.filter((person) => person.vendorRole === 'rider');
  known = JSON.stringify(active.orders.map((order) => [order.id, order.status]));
  return [
    h(
      'div',
      { class: 'between' },
      h(
        'p',
        { class: vendor.isAcceptingOrders ? 'open' : 'shut' },
        vendor.isOpen
          ? 'Open for orders'
          : vendor.isAcceptingOrders
            ? 'Closed at this hour'
            : 'Not taking orders',
      ),
      me.vendorRole === 'owner' &&
        vendor.status === 'approved' &&
        action(
          vendor.isAcceptingOrders ? 'Stop taking orders' : 'Start taking orders',
          async () => {
            await api('PATCH', '/vendor', { isAcceptingOrders: !vendor.isAcceptingOrders });
            await load(draw);
          },
          { kind: 'quiet' },
        ),
    ),
    !sound &&
      action(
        'Turn on order sound',
        async () => {
          sound = new AudioContext();
          await sound.resume();
          beep();
          await load(draw);
        },
        { kind: 'quiet' },
      ),
    active.orders.length
      ? h(
          'div',
          { class: 'board' },
          LANES.map(([status, title]) => {
            const orders = active.orders.filter((order) => order.status === status);
            return h(
              'section',
              { class: orders.length ? 'lane' : 'lane none' },
              h('h2', {}, title, ' ', h('span', { class: 'count' }, String(orders.length))),
              h(
                'ul',
                { class: 'tickets' },
                orders.map((order) => orderCard(order, riders)),
              ),
            );
          }),
        )
      : h('p', { class: 'empty' }, 'No orders right now. Keep this page open and new ones will appear.'),
    h(
      'p',
      {},
      action(
        'Show past orders',
        async () => {
          const { orders } = await api('GET', '/vendor/orders?view=past');
          show(
            desk(
              nav(),
              h('h1', {}, 'Past orders'),
              orders.length
                ? h(
                    'ul',
                    { class: 'cards' },
                    orders.map((order) =>
                      h(
                        'li',
                        {},
                        h('div', { class: 'between' }, h('h2', {}, order.ref), badge(order.status)),
                        h(
                          'p',
                          { class: 'hint' },
                          `${when(order.createdAt)} · ${naira(order.total)} · ChopMore commission ${naira(order.commission)}`,
                        ),
                      ),
                    ),
                  )
                : h('p', { class: 'empty' }, 'Nothing yet.'),
            ),
          );
          known = 'past';
        },
        { kind: 'quiet' },
      ),
    ),
  ];
}

function menuTab(items) {
  const fields = (item = {}) => [
    field('Name', 'name', { required: true, maxlength: 80, value: item.name || '' }),
    field('Menu section', 'category', {
      required: true,
      maxlength: 40,
      value: item.category || '',
      list: 'sections',
      hint: 'For example: Rice, Swallow, Drinks',
    }),
    field('Price in naira', 'price', {
      required: true,
      type: 'number',
      min: 1,
      step: '0.01',
      inputmode: 'decimal',
      value: item.price ? item.price / 100 : '',
    }),
    field('Description (optional)', 'description', { maxlength: 200, value: item.description || '' }),
  ];
  return [
    h(
      'datalist',
      { id: 'sections' },
      [...new Set(items.map((item) => item.category))].map((value) => h('option', { value })),
    ),
    h(
      'details',
      { open: !items.length },
      h('summary', {}, 'Add an item'),
      form(fields(), 'Add to menu', async (values) => {
        await api('POST', '/vendor/items', { ...values, price: naira2kobo(values.price) });
        say('Added.');
        await load(draw);
      }),
    ),
    h(
      'ul',
      { class: 'cards items' },
      items.map((item) =>
        h(
          'li',
          { class: item.isAvailable ? '' : 'gone' },
          h(
            'div',
            { class: 'between' },
            h(
              'div',
              {},
              h('h2', {}, item.name),
              h('p', { class: 'hint' }, `${item.category} · ${naira(item.price)}`),
            ),
            item.photoId && picture(item.photoId, item.name, 'thumb'),
          ),
          h(
            'div',
            { class: 'row' },
            action(
              item.isAvailable ? 'Mark sold out' : 'Back in stock',
              async () => {
                await api('PATCH', `/vendor/items/${item.id}`, { isAvailable: !item.isAvailable });
                await load(draw);
              },
              { kind: 'quiet' },
            ),
            photoPicker(item.photoId ? 'Change photo' : 'Add photo', `/vendor/items/${item.id}/photo`, () =>
              load(draw),
            ),
          ),
          h(
            'details',
            {},
            h('summary', {}, 'Edit'),
            form(fields(item), 'Save', async (values) => {
              await api('PATCH', `/vendor/items/${item.id}`, { ...values, price: naira2kobo(values.price) });
              say('Saved.');
              await load(draw);
            }),
            action(
              'Remove from menu',
              async () => {
                await api('DELETE', `/vendor/items/${item.id}`);
                await load(draw);
              },
              { kind: 'quiet', confirm: `Remove ${item.name}?` },
            ),
          ),
        ),
      ),
    ),
  ];
}

function settingsTab(vendor) {
  const areas = h('div');
  const addArea = (area = {}) =>
    areas.append(
      h(
        'div',
        { class: 'pair' },
        field('Area', 'areaName', { maxlength: 60, value: area.name || '' }),
        field('Fee in naira', 'areaFee', {
          type: 'number',
          min: 0,
          step: '0.01',
          value: area.fee === undefined ? '' : area.fee / 100,
        }),
      ),
    );
  vendor.deliveryAreas.forEach(addArea);
  if (!vendor.deliveryAreas.length) addArea();
  return [
    vendor.commissionPercent !== undefined &&
      h(
        'p',
        {},
        `ChopMore keeps ${vendor.commissionPercent}% of the food price and pays the payment fees from it. On small orders it keeps at least the payment fee. The rest is yours, delivery included.`,
      ),
    h(
      'div',
      { class: 'row' },
      picture(vendor.photoId, vendor.name, 'thumb'),
      photoPicker('Change business photo', '/vendor/photo', () => load(draw)),
    ),
    form(
      [
        h(
          'div',
          {},
          field('Business name', 'name', {
            required: true,
            maxlength: 80,
            value: vendor.requestedName || vendor.name,
            hint: ['approved', 'suspended'].includes(vendor.status)
              ? 'ChopMore checks a new name before customers see it.'
              : undefined,
          }),
          vendor.requestedName &&
            h(
              'p',
              { class: 'notice' },
              `Waiting for ChopMore to accept “${vendor.requestedName}”. Customers still see “${vendor.name}”.`,
            ),
          field('About', 'about', { as: 'textarea', maxlength: 300, value: vendor.about }),
          field('Address', 'address', { required: true, maxlength: 160, value: vendor.address }),
          field('Business phone', 'phone', {
            type: 'tel',
            required: true,
            value: `0${vendor.phone.slice(3)}`,
          }),
          h(
            'label',
            { class: 'choice' },
            h('input', { type: 'checkbox', name: 'offersPickup', checked: vendor.offersPickup }),
            'Customers can collect their food',
          ),
        ),
        h(
          'div',
          {},
          h(
            'fieldset',
            {},
            h('legend', {}, 'Opening hours. Leave both empty for a closed day.'),
            DAYS.map((name, index) =>
              h(
                'div',
                { class: 'hours' },
                h('span', {}, name),
                h('input', {
                  type: 'time',
                  name: `open${index}`,
                  'aria-label': `${name} opens`,
                  value: vendor.hours[index]?.open || '',
                }),
                h('input', {
                  type: 'time',
                  name: `close${index}`,
                  'aria-label': `${name} closes`,
                  value: vendor.hours[index]?.close || '',
                }),
              ),
            ),
          ),
          h(
            'fieldset',
            {},
            h('legend', {}, 'Where do you deliver?'),
            areas,
            h(
              'button',
              { type: 'button', class: 'button quiet', onclick: () => addArea() },
              'Add another area',
            ),
          ),
        ),
      ],
      'Save settings',
      async (values, element) => {
        const all = new FormData(element);
        const fees = all.getAll('areaFee');
        await api('PATCH', '/vendor', {
          name: values.name,
          about: values.about,
          address: values.address,
          phone: values.phone,
          offersPickup: Boolean(values.offersPickup),
          hours: DAYS.map((_, index) =>
            values[`open${index}`] || values[`close${index}`]
              ? { open: values[`open${index}`] || undefined, close: values[`close${index}`] || undefined }
              : {},
          ),
          deliveryAreas: all
            .getAll('areaName')
            .map((name, index) => ({ name: name.trim(), fee: naira2kobo(fees[index] || 0) }))
            .filter((area) => area.name),
        });
        say('Settings saved.');
        await load(draw);
      },
    ),
  ];
}

async function salesTab() {
  const { today, week, month, days, dishes, isPartial } = await api('GET', '/vendor/sales');
  const period = (title, data) =>
    h(
      'li',
      { class: 'ticket' },
      h('h2', {}, title),
      h('p', { class: 'big' }, naira(data.earned)),
      h('p', { class: 'hint' }, data.orders === 1 ? '1 order' : `${data.orders} orders`),
      h(
        'ul',
        { class: 'lines' },
        [
          ['Food', naira(data.food)],
          ['Delivery', naira(data.delivery)],
          ['ChopMore commission', `−${naira(data.commission)}`],
          data.cancelled > 0 && ['Cancelled orders, not counted', String(data.cancelled)],
        ]
          .filter(Boolean)
          .map(([label, value]) => h('li', {}, h('span', {}, label), h('span', {}, value))),
      ),
    );
  const most = Math.max(...days.map((item) => item.earned), 1);
  const dayName = (date) =>
    new Date(date).toLocaleDateString('en-NG', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      timeZone: 'Africa/Lagos',
    });
  return [
    h('h2', {}, 'What you earned'),
    h(
      'p',
      { class: 'hint' },
      'Food and delivery, less ChopMore commission. This is the share Paystack is told to send you, usually the next working day. Check it against your bank.',
    ),
    isPartial &&
      h('p', { class: 'notice' }, 'You have so many orders that only the newest are counted here.'),
    h(
      'ul',
      { class: 'periods' },
      period('Today', today),
      period('Last 7 days', week),
      period('Last 30 days', month),
    ),
    h('h2', {}, 'Day by day'),
    h(
      'ul',
      { class: 'days' },
      days.map((item) =>
        h(
          'li',
          {},
          h('span', {}, dayName(item.day)),
          h('progress', { max: most, value: item.earned, 'aria-hidden': 'true' }),
          h('b', {}, naira(item.earned)),
        ),
      ),
    ),
    h('h2', {}, 'Most ordered in 30 days'),
    dishes.length
      ? h(
          'ul',
          { class: 'lines narrow' },
          dishes.map((dish) =>
            h('li', {}, h('span', {}, `${dish.quantity} × ${dish.name}`), h('span', {}, naira(dish.sales))),
          ),
        )
      : h('p', { class: 'empty' }, 'Nothing sold yet.'),
  ];
}

async function reviewsTab() {
  const { reviews } = await api('GET', '/vendor/reviews');
  const isOwner = me.vendorRole === 'owner';
  return reviews.length
    ? h(
        'ul',
        { class: 'tickets' },
        reviews.map((item) =>
          h(
            'li',
            { class: 'ticket' },
            h('p', {}, h('b', {}, `${item.stars} ★ `), item.comment || 'No comment'),
            h('p', { class: 'hint' }, when(item.createdAt)),
            item.reply && h('p', { class: 'notice' }, h('b', {}, 'Your reply: '), item.reply),
            isOwner &&
              h(
                'details',
                {},
                h('summary', {}, item.reply ? 'Change reply' : 'Reply'),
                form(
                  [
                    field('Your reply', 'reply', {
                      as: 'textarea',
                      required: true,
                      maxlength: 400,
                      value: item.reply || '',
                      hint: 'Everyone can read this. Leave out names and phone numbers.',
                    }),
                  ],
                  'Post reply',
                  async (values) => {
                    say((await api('POST', `/vendor/reviews/${item.id}/reply`, values)).message);
                    await load(draw);
                  },
                ),
              ),
          ),
        ),
      )
    : h('p', { class: 'empty' }, 'No reviews yet. Customers can leave one when an order is completed.');
}

async function teamTab() {
  const { people, invites } = await api('GET', '/vendor/team');
  const isOwner = me.vendorRole === 'owner';
  const remove = (path, question) =>
    action(
      'Remove',
      async () => {
        await api('DELETE', path);
        await load(draw);
      },
      { kind: 'quiet', confirm: question },
    );
  return [
    h(
      'ul',
      { class: 'cards' },
      people.map((person) =>
        h(
          'li',
          { class: 'between' },
          h('div', {}, h('h2', {}, person.name), h('p', { class: 'hint' }, person.vendorRole)),
          isOwner &&
            person.vendorRole !== 'owner' &&
            remove(`/vendor/team/${person.id}`, `Remove ${person.name}?`),
        ),
      ),
      invites.map((invite) =>
        h(
          'li',
          { class: 'between' },
          h(
            'div',
            {},
            h('h2', {}, `0${invite.phone.slice(3)}`),
            h('p', { class: 'hint' }, `Invited as ${invite.vendorRole}`),
          ),
          isOwner && remove(`/vendor/invites/${invite.id}`, 'Cancel this invitation?'),
        ),
      ),
    ),
    isOwner &&
      h(
        'section',
        {},
        h('h2', {}, 'Invite someone'),
        form(
          [
            field('Their phone number', 'phone', {
              type: 'tel',
              required: true,
              placeholder: '0803 000 0000',
            }),
            field('What will they do?', 'vendorRole', {
              options: [
                ['staff', 'Staff: orders and menu'],
                ['rider', 'Rider: only their own deliveries'],
              ],
            }),
          ],
          'Send invitation',
          async (values) => {
            say((await api('POST', '/vendor/team', values)).message);
            await load(draw);
          },
        ),
      ),
  ];
}

async function draw() {
  if (needSignIn()) return;
  me ||= await api('GET', '/me');
  if (!['owner', 'staff'].includes(me.vendorRole)) {
    location.replace('/sell');
    return;
  }
  const { vendor, items } = await api('GET', '/vendor');
  const current = tab();
  known = null;
  const body =
    current === 'menu'
      ? menuTab(items)
      : current === 'settings'
        ? settingsTab(vendor)
        : current === 'sales'
          ? await salesTab()
          : current === 'reviews'
            ? await reviewsTab()
            : current === 'team'
              ? await teamTab()
              : await ordersTab(vendor);
  show(
    desk(
      nav(),
      h('h1', {}, vendor.name),
      STATE[vendor.status] &&
        h(
          'div',
          { class: 'notice' },
          h('p', {}, STATE[vendor.status]),
          vendor.statusReason && h('p', {}, h('b', {}, 'Reason: '), vendor.statusReason),
          vendor.status === 'rejected' &&
            me.vendorRole === 'owner' &&
            action('I have fixed this. Send again', async () => {
              await api('POST', '/vendor/resubmit');
              await load(draw);
            }),
        ),
      body,
    ),
  );
}

start(async () => {
  await draw();
  window.addEventListener('hashchange', () => load(draw));
  setInterval(async () => {
    if (tab() !== 'orders' || !known || known === 'past') return;
    try {
      const { orders } = await api('GET', '/vendor/orders');
      const now = JSON.stringify(orders.map((order) => [order.id, order.status]));
      if (now === known) return;
      const before = new Set(JSON.parse(known).map(([id]) => id));
      if (orders.some((order) => !before.has(order.id))) {
        beep();
        say('New order');
      }
      await load(draw);
    } catch {
      say('Connection lost. New orders may not show. Trying again.', true);
    }
  }, 10000);
});
