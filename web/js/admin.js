import {
  action,
  api,
  badge,
  day,
  desk,
  field,
  form,
  h,
  itemLines,
  load,
  naira,
  needSignIn,
  say,
  show,
  start,
  totals,
  when,
} from './lib.js';

const POINTS = {
  cleanWater: 'Clean, safe water',
  handWashing: 'Hand washing with soap',
  cleanSurfaces: 'Clean surfaces and tools',
  coveredStorage: 'Food covered and stored safely',
  pestControl: 'No pests',
  healthyHandlers: 'Healthy food handlers',
};
const TABS = [
  ['home', 'Today'],
  ['vendors', 'Vendors'],
  ['orders', 'Orders'],
  ['reports', 'Reports'],
  ['money', 'Money'],
  ['reviews', 'Reviews'],
  ['audit', 'Activity'],
];
const tab = () => TABS.find(([name]) => name === location.hash.slice(1))?.[0] || 'home';
const nav = () =>
  h(
    'nav',
    { class: 'tabs', 'aria-label': 'Admin' },
    TABS.map(([name, text]) =>
      h('a', { href: `#${name}`, 'aria-current': tab() === name ? 'page' : undefined }, text),
    ),
  );
const redo = (path, body, message) => async () => {
  await api('POST', path, body);
  say(message);
  await load(draw);
};
const table = (heads, rows) =>
  h(
    'div',
    { class: 'scroll', tabindex: 0, role: 'region', 'aria-label': 'Table' },
    h(
      'table',
      {},
      h(
        'thead',
        {},
        h(
          'tr',
          {},
          heads.map((text) => h('th', { scope: 'col' }, text)),
        ),
      ),
      h(
        'tbody',
        {},
        rows.map((cells) =>
          h(
            'tr',
            {},
            cells.map((cell) => h('td', {}, cell ?? '')),
          ),
        ),
      ),
    ),
  );

const pages = {
  async home() {
    const s = await api('GET', '/admin/summary');
    const line = (text, value, href) => h('li', {}, h('a', { href }, text), h('b', {}, String(value)));
    return [
      h('h1', {}, 'Today'),
      h(
        'ul',
        { class: 'lines stats' },
        line('Vendors waiting for approval', s.vendorsWaiting, '#vendors'),
        line('New names to check', s.namesWaiting, '/admin?status=renaming#vendors'),
        line('Approved vendors', s.vendorsApproved, '#vendors'),
        line('Refunds needing help', s.refundsNeedingHelp, '#money'),
        line('Payments of the wrong amount', s.wrongPayments, '#money'),
      ),
      h(
        'div',
        { class: 'notice' },
        h(
          'p',
          {},
          s.cityIsOpen ? 'Lafia is open for orders.' : 'Lafia is closed. Customers can look but not order.',
        ),
        action(
          s.cityIsOpen ? 'Close Lafia' : 'Open Lafia for orders',
          async () => {
            await api('PATCH', '/admin/cities/lafia', { isOpen: !s.cityIsOpen });
            await load(draw);
          },
          {
            confirm: s.cityIsOpen ? 'Stop all new orders in Lafia?' : 'Let customers place orders in Lafia?',
          },
        ),
      ),
    ];
  },
  async vendors() {
    const status = new URLSearchParams(location.search).get('status') || 'submitted';
    const { vendors } = await api('GET', `/admin/vendors?status=${status}`);
    const because = (label, path) =>
      form(
        [field('Reason (the vendor sees this)', 'reason', { required: true, maxlength: 300 })],
        label,
        async (values) => redo(path, values, 'Done.')(),
      );
    return [
      h('h1', {}, 'Vendors'),
      h(
        'nav',
        { class: 'row', 'aria-label': 'Status' },
        [
          ['submitted', 'Waiting'],
          ['approved', 'Approved'],
          ['suspended', 'Suspended'],
          ['rejected', 'Rejected'],
          ['renaming', 'New names'],
        ].map(([value, text]) =>
          h(
            'a',
            {
              class: 'button quiet',
              href: `/admin?status=${value}#vendors`,
              'aria-current': value === status ? 'page' : undefined,
            },
            text,
          ),
        ),
      ),
      vendors.length
        ? h(
            'ul',
            { class: 'tickets' },
            vendors.map((vendor) =>
              h(
                'li',
                { class: 'ticket' },
                h('h2', {}, vendor.name),
                h('p', {}, vendor.address),
                h('p', {}, h('a', { href: `tel:+${vendor.phone}` }, `0${vendor.phone.slice(3)}`)),
                vendor.about && h('p', {}, vendor.about),
                vendor.requestedName &&
                  h(
                    'div',
                    { class: 'notice' },
                    h('p', {}, 'Wants to be called ', h('b', {}, vendor.requestedName), '.'),
                    h(
                      'div',
                      { class: 'row' },
                      action(
                        'Accept name',
                        redo(
                          `/admin/vendors/${vendor.id}/name`,
                          { name: vendor.requestedName, accept: true },
                          'Name changed.',
                        ),
                      ),
                      action(
                        'Refuse',
                        redo(
                          `/admin/vendors/${vendor.id}/name`,
                          { name: vendor.requestedName, accept: false },
                          'Name refused.',
                        ),
                        { kind: 'quiet' },
                      ),
                    ),
                  ),
                vendor.statusReason && h('p', { class: 'hint' }, `Reason given: ${vendor.statusReason}`),
                vendor.hygieneCheckedOn &&
                  h(
                    'p',
                    { class: 'hint' },
                    `Checked ${day(vendor.hygieneCheckedOn)}. Check again by ${day(vendor.hygieneExpiresOn)}.`,
                  ),
                vendor.status !== 'rejected' &&
                  h(
                    'details',
                    {},
                    h(
                      'summary',
                      {},
                      vendor.status === 'approved'
                        ? 'Record a new hygiene visit'
                        : 'Approve after a hygiene visit',
                    ),
                    form(
                      [
                        h(
                          'fieldset',
                          {},
                          h('legend', {}, 'Tick only what you saw yourself'),
                          Object.entries(POINTS).map(([value, text]) =>
                            h(
                              'label',
                              { class: 'choice' },
                              h('input', { type: 'checkbox', name: value }),
                              `${text}${vendor.declared.includes(value) ? '' : ' (vendor did not claim this)'}`,
                            ),
                          ),
                        ),
                        field('Commission on food, percent', 'commissionPercent', {
                          hint: 'ChopMore pays the Paystack fee from this: 1.5%, plus ₦100 on orders of ₦2,500 or more. It never keeps less than that fee.',
                          type: 'number',
                          min: 0,
                          max: 50,
                          step: '0.1',
                          required: true,
                          value: vendor.commissionPercent ?? '',
                        }),
                        field('Paystack subaccount code', 'paystackSubaccount', {
                          value: vendor.paystackSubaccount || '',
                          placeholder: 'ACCT_…',
                          hint: 'Make it in Paystack first. Bank details stay there, never here.',
                        }),
                      ],
                      'Approve',
                      async (values) =>
                        redo(
                          `/admin/vendors/${vendor.id}/approve`,
                          {
                            checked: Object.keys(POINTS).filter((point) => values[point]),
                            commissionPercent: Number(values.commissionPercent),
                            ...(values.paystackSubaccount
                              ? { paystackSubaccount: values.paystackSubaccount }
                              : {}),
                          },
                          'Approved.',
                        )(),
                    ),
                  ),
                vendor.status === 'submitted' &&
                  h(
                    'details',
                    {},
                    h('summary', {}, 'Reject'),
                    because('Reject', `/admin/vendors/${vendor.id}/reject`),
                  ),
                vendor.status === 'approved' &&
                  h(
                    'details',
                    {},
                    h('summary', {}, 'Suspend'),
                    because('Suspend', `/admin/vendors/${vendor.id}/suspend`),
                  ),
              ),
            ),
          )
        : h('p', { class: 'empty' }, 'None here.'),
    ];
  },
  async orders() {
    const result = h('div');
    return [
      h('h1', {}, 'Find an order'),
      form(
        [field('Order number', 'ref', { required: true, placeholder: 'CM-ABCD2345' })],
        'Find',
        async ({ ref }) => {
          const order = await api('GET', `/admin/orders?ref=${encodeURIComponent(ref.toUpperCase())}`);
          result.replaceChildren(
            h(
              'div',
              { class: 'ticket' },
              h('div', { class: 'between' }, h('h2', {}, order.ref), badge(order.status)),
              h('p', {}, `${order.vendorName} · ${when(order.createdAt)}`),
              order.customerPhone &&
                h('p', {}, h('a', { href: `tel:+${order.customerPhone}` }, 'Call customer')),
              itemLines(order),
              totals(order),
              order.refundStatus && h('p', {}, `Refund: ${order.refundStatus}`),
              h(
                'div',
                { class: 'row' },
                ['ready', 'on_the_way'].includes(order.status) &&
                  action(
                    'Mark as completed',
                    redo(`/admin/orders/${order.id}/complete`, undefined, 'Completed.'),
                    { confirm: 'Are you sure the customer has the food?' },
                  ),
                !['completed', 'cancelled'].includes(order.status) &&
                  action(
                    'Cancel and refund',
                    redo(`/admin/orders/${order.id}/cancel`, undefined, 'Cancelled.'),
                    { kind: 'quiet', confirm: `Cancel ${order.ref} and refund it if paid?` },
                  ),
              ),
            ),
          );
        },
      ),
      result,
    ];
  },
  async reports() {
    const { complaints } = await api('GET', '/admin/complaints');
    return [
      h('h1', {}, 'Customer reports'),
      complaints.length
        ? h(
            'ul',
            { class: 'tickets' },
            complaints.map((item) =>
              h(
                'li',
                { class: 'ticket' },
                h(
                  'div',
                  { class: 'between' },
                  h('h2', {}, item.vendorName),
                  badge(item.kind, item.kind.replaceAll('_', ' ')),
                ),
                h('p', { class: 'hint' }, `${item.orderRef} · ${when(item.createdAt)}`),
                h('p', {}, item.text),
                form(
                  [
                    field('Reply to the customer', 'reply', {
                      as: 'textarea',
                      required: true,
                      maxlength: 800,
                    }),
                  ],
                  'Reply and close',
                  async (values) => redo(`/admin/complaints/${item.id}/close`, values, 'Reply sent.')(),
                ),
              ),
            ),
          )
        : h('p', { class: 'empty' }, 'No open reports.'),
    ];
  },
  async money() {
    const { refunds, wrongPayments } = await api('GET', '/admin/refunds');
    const result = h('div');
    const today = new Date().toISOString().slice(0, 10);
    return [
      h('h1', {}, 'Money'),
      form(
        [
          h(
            'div',
            { class: 'pair' },
            field('From', 'from', { type: 'date', required: true, value: `${today.slice(0, 8)}01` }),
            field('To', 'to', { type: 'date', required: true, value: today }),
          ),
        ],
        'Show sales',
        async ({ from, to }) => {
          // Whole days on the Lagos clock, including the last one.
          const start = new Date(`${from}T00:00:00+01:00`).toISOString();
          const end = new Date(new Date(`${to}T00:00:00+01:00`).getTime() + 86400000).toISOString();
          const { rows } = await api(
            'GET',
            `/admin/payouts?${new URLSearchParams({ from: start, to: end })}`,
          );
          result.replaceChildren(
            rows.length
              ? table(
                  [
                    'Vendor',
                    'Orders',
                    'Sales',
                    'Commission',
                    'Payment fees',
                    'ChopMore keeps',
                    'Vendor share',
                    'Cancelled',
                    'Cancelled value',
                  ],
                  rows.map((row) => [
                    row.vendorName,
                    row.orders,
                    naira(row.sales),
                    naira(row.commission),
                    naira(row.paymentFees),
                    naira(row.chopmoreKeeps),
                    naira(row.vendorShare),
                    row.cancelledOrders,
                    naira(row.cancelledValue),
                  ]),
                )
              : h('p', { class: 'empty' }, 'No paid orders in that period.'),
            h(
              'p',
              { class: 'hint' },
              '“ChopMore keeps” is commission less Paystack fees. Compare it with your Paystack report. Fees on refunded orders are not included.',
            ),
          );
        },
      ),
      result,
      wrongPayments.length > 0 && [
        h('h2', {}, 'Payments of the wrong amount'),
        table(
          ['Order', 'Paystack reference', 'Paid', 'Expected'],
          wrongPayments.map((item) => [
            item.orderRef,
            item.reference,
            naira(item.paid),
            naira(item.expected),
          ]),
        ),
        h(
          'p',
          { class: 'hint' },
          'The kitchen did not get these orders. Find each one in Paystack and refund it there.',
        ),
      ],
      h('h2', {}, 'Refunds not finished'),
      refunds.length
        ? h(
            'ul',
            { class: 'cards' },
            refunds.map((item) =>
              h(
                'li',
                { class: 'between' },
                h(
                  'div',
                  {},
                  h('h3', {}, item.orderRef),
                  h('p', { class: 'hint' }, `${naira(item.amount)} · ${item.status}`),
                ),
                item.status === 'failed' &&
                  action('Try again', redo(`/admin/refunds/${item.id}/retry`, undefined, 'Sent again.')),
              ),
            ),
          )
        : h('p', { class: 'empty' }, 'None.'),
    ];
  },
  async reviews() {
    const { reviews } = await api('GET', '/admin/reviews');
    return [
      h('h1', {}, 'Latest reviews'),
      reviews.length
        ? h(
            'ul',
            { class: 'cards' },
            reviews.map((item) =>
              h(
                'li',
                { class: 'between' },
                h(
                  'div',
                  {},
                  h('p', {}, h('b', {}, `${item.stars} ★ `), item.comment),
                  h('p', { class: 'hint' }, day(item.createdAt)),
                  item.reply && h('p', {}, h('b', {}, 'Kitchen: '), item.reply),
                ),
                action('Hide', redo(`/admin/reviews/${item.id}/hide`, undefined, 'Hidden.'), {
                  kind: 'quiet',
                  confirm: 'Hide this review from everyone?',
                }),
              ),
            ),
          )
        : h('p', { class: 'empty' }, 'No reviews yet.'),
    ];
  },
  async audit() {
    const body = h('div');
    let before;
    const more = action('Show older', async () => add(), { kind: 'quiet' });
    async function add() {
      const { entries } = await api(
        'GET',
        `/admin/audit${before ? `?before=${encodeURIComponent(before)}` : ''}`,
      );
      if (entries.length)
        body.append(
          table(
            ['When', 'What', 'Who', 'On', 'Changed'],
            entries.map((entry) => [
              when(entry.at),
              entry.action,
              entry.actor.slice(-6),
              `${entry.target} ${(entry.targetRef || '').slice(-6)}`,
              entry.fields.join(', '),
            ]),
          ),
        );
      before = entries.at(-1)?.at;
      more.hidden = entries.length < 100;
    }
    await add();
    return [
      h('h1', {}, 'Activity'),
      h(
        'p',
        { class: 'hint' },
        'People and records are shown by the last six characters of their reference, never by name.',
      ),
      body,
      more,
    ];
  },
};

async function draw() {
  if (needSignIn()) return;
  show(desk(nav(), await pages[tab()]()));
}
start(async () => {
  await draw();
  window.addEventListener('hashchange', () => load(draw));
});
