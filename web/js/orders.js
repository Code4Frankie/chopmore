import { api, badge, h, naira, needSignIn, show, start, when } from './lib.js';

start(async () => {
  if (needSignIn()) return;
  const { orders } = await api('GET', '/orders');
  show(
    h('h1', {}, 'My orders'),
    orders.length
      ? h(
          'ul',
          { class: 'cards' },
          orders.map((order) =>
            h(
              'li',
              {},
              h(
                'a',
                { href: `/order?id=${order.id}` },
                h('div', { class: 'between' }, h('h2', {}, order.vendorName), badge(order.status)),
                h('p', { class: 'hint' }, `${when(order.createdAt)} · ${naira(order.total)} · ${order.ref}`),
              ),
            ),
          ),
        )
      : h('p', { class: 'empty' }, 'No orders yet. ', h('a', { href: '/' }, 'Find something to eat')),
  );
});
