import { action, api, h, needSignIn, param, show, start } from './lib.js';

start(async () => {
  if (needSignIn()) return;
  show(
    h('h1', {}, 'Practice payment'),
    h('p', { class: 'notice' }, 'This is practice mode. No real money moves.'),
    h(
      'div',
      { class: 'stack' },
      action('Pretend to pay', async () => {
        await api('POST', `/payments/demo/${param('reference')}`);
        location.href = `/order?id=${param('id')}`;
      }),
      h(
        'a',
        { class: 'button quiet', href: `/order?id=${encodeURIComponent(param('id'))}` },
        'Go back without paying',
      ),
    ),
  );
});
