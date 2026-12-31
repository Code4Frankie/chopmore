import {
  action,
  api,
  field,
  form,
  h,
  itemLines,
  load,
  needSignIn,
  param,
  say,
  show,
  start,
  STATUS,
  totals,
  when,
} from './lib.js';

const id = param('id');
const DONE = ['completed', 'cancelled'];
const REFUND = {
  done: 'Your refund has been sent.',
  failed: 'We are sorting out your refund and will finish it by hand.',
};
let shown;

function progress(order) {
  const steps = [
    'paid',
    'preparing',
    'ready',
    ...(order.method === 'delivery' ? ['on_the_way'] : []),
    'completed',
  ];
  const reached = new Map(order.history.map((item) => [item.status, item.at]));
  return h(
    'ol',
    { class: 'progress' },
    steps.map((step) =>
      h(
        'li',
        {
          class: reached.has(step) ? 'done' : '',
          'aria-current': order.status === step ? 'step' : undefined,
        },
        h('span', {}, step === 'ready' && order.method === 'pickup' ? 'Ready to collect' : STATUS[step]),
        reached.has(step) && h('span', { class: 'hint' }, when(reached.get(step))),
      ),
    ),
  );
}

async function draw() {
  if (needSignIn()) return;
  let order = await api('GET', `/orders/${id}`);
  if (order.status === 'awaiting_payment') {
    const { status } = await api('POST', `/orders/${id}/check-payment`).catch(() => order);
    if (status !== order.status) order = await api('GET', `/orders/${id}`);
  }
  const state = JSON.stringify([order.status, order.refundStatus, order.isReviewed]);
  if (state === shown) return;
  shown = state;
  const again = () => {
    shown = null;
    return load(draw);
  };
  show(
    h('p', { class: 'hint' }, `Order ${order.ref}`),
    h('h1', {}, order.vendorName),
    h(
      'div',
      { class: 'order-page' },
      h(
        'div',
        { class: 'order-status' },
        order.status === 'awaiting_payment' &&
          h(
            'div',
            { class: 'notice' },
            h('p', {}, 'This order goes to the kitchen when you have paid.'),
            action('Pay now', async () => {
              location.href = (await api('POST', `/orders/${id}/pay`)).payUrl;
            }),
          ),
        order.status === 'cancelled'
          ? h(
              'div',
              { class: 'notice' },
              h(
                'p',
                {},
                h('b', {}, 'This order was cancelled'),
                order.cancelledBy === 'vendor' ? ' by the kitchen.' : '.',
              ),
              order.refundStatus && h('p', {}, REFUND[order.refundStatus] || 'Your refund is on its way.'),
            )
          : order.status !== 'awaiting_payment' && progress(order),
        order.handoverCode &&
          order.status !== 'awaiting_payment' &&
          h(
            'div',
            { class: 'code' },
            h('p', {}, 'Your handover code'),
            h('strong', {}, order.handoverCode),
            h('p', {}, 'Give this only when the food is in your hands.'),
          ),
      ),
      h(
        'div',
        { class: 'order-food' },
        h('h2', {}, 'Your food'),
        itemLines(order),
        totals(order),
        order.method === 'delivery' &&
          order.address &&
          h('p', { class: 'hint' }, `To ${order.address}, ${order.area}`),
        ['awaiting_payment', 'paid'].includes(order.status) &&
          action(
            'Cancel order',
            async () => {
              await api('POST', `/orders/${id}/cancel`);
              await again();
            },
            { kind: 'quiet', confirm: 'Cancel this order?' },
          ),
      ),
      h(
        'div',
        { class: 'order-more' },
        order.status === 'completed' &&
          !order.isReviewed &&
          h(
            'section',
            {},
            h('h2', {}, 'How was it?'),
            form(
              [
                field('Stars', 'stars', {
                  required: true,
                  value: '',
                  options: [
                    ['', 'Choose'],
                    ['5', '5 · Excellent'],
                    ['4', '4 · Good'],
                    ['3', '3 · Okay'],
                    ['2', '2 · Poor'],
                    ['1', '1 · Bad'],
                  ],
                }),
                field('Comment (optional)', 'comment', {
                  as: 'textarea',
                  maxlength: 400,
                  hint: 'Everyone can read this. Leave out names and phone numbers.',
                }),
              ],
              'Send review',
              async ({ stars, comment }) => {
                await api('POST', `/orders/${id}/review`, { stars: Number(stars), comment });
                say('Thank you for your review.');
                await again();
              },
            ),
          ),
        order.status !== 'awaiting_payment' &&
          h(
            'details',
            {},
            h('summary', {}, 'Report a problem'),
            form(
              [
                field('What is it about?', 'kind', {
                  options: [
                    ['missing_or_wrong', 'Missing or wrong food'],
                    ['late', 'Late order'],
                    ['hygiene', 'Hygiene or food safety'],
                    ['payment', 'Payment or refund'],
                    ['other', 'Something else'],
                  ],
                }),
                field('What happened?', 'text', { as: 'textarea', required: true, maxlength: 800 }),
              ],
              'Send report',
              async (values, element) => {
                await api('POST', '/complaints', { ...values, orderId: id });
                element.replaceWith(h('p', { class: 'notice' }, 'Thank you. We will reply here.'));
              },
            ),
          ),
        await replies(),
      ),
    ),
  );
}

async function replies() {
  const { complaints } = await api('GET', '/complaints');
  const mine = complaints.filter((item) => item.orderId === id);
  return (
    mine.length > 0 &&
    h(
      'section',
      {},
      h('h2', {}, 'Your reports'),
      mine.map((item) =>
        h(
          'div',
          { class: 'notice' },
          h('p', {}, item.text),
          h('p', {}, h('b', {}, 'ChopMore: '), item.reply || 'We have this and will reply soon.'),
        ),
      ),
    )
  );
}

start(async () => {
  await draw();
  setInterval(() => {
    const isBusy =
      document.hidden || document.activeElement?.closest?.('form') || document.querySelector('details[open]');
    if (!isBusy && !DONE.some((status) => shown?.includes(status))) draw().catch(() => {});
  }, 15000);
});
