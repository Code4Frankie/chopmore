import { action, api, h, load, needSignIn, say, show, start } from './lib.js';

async function draw() {
  if (needSignIn()) return;
  const { orders } = await api('GET', '/rider/orders');
  show(
    h('h1', {}, 'My deliveries'),
    orders.length
      ? h(
          'ul',
          { class: 'tickets' },
          orders.map((order) =>
            h(
              'li',
              { class: 'ticket' },
              h('h2', {}, `${order.address}, ${order.area}`),
              h('p', {}, order.customerName),
              order.note && h('p', { class: 'notice' }, order.note),
              h('p', { class: 'hint' }, `${order.vendorName} · ${order.ref}`),
              h(
                'div',
                { class: 'row' },
                h('a', { class: 'button quiet', href: `tel:+${order.customerPhone}` }, 'Call customer'),
                action('Enter handover code', async () => {
                  const code = window.prompt('Ask the customer for their 4-digit code');
                  if (!/^\d{4}$/.test(code || '')) throw new Error('Enter the 4 digits.');
                  await api('POST', `/rider/orders/${order.id}/deliver`, { code });
                  say('Delivered. Well done.');
                  await load(draw);
                }),
              ),
            ),
          ),
        )
      : h('p', { class: 'empty' }, 'No deliveries right now.'),
    action('Refresh', () => load(draw), { kind: 'quiet' }),
  );
}
start(draw);
