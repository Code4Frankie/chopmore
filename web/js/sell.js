import { api, field, form, h, isSignedIn, show, start } from './lib.js';

const POINTS = [
  ['cleanWater', 'We cook and wash with clean, safe water'],
  ['handWashing', 'There is soap and water for washing hands'],
  ['cleanSurfaces', 'Surfaces, pots and tools are cleaned every day'],
  ['coveredStorage', 'Food is covered and stored safely'],
  ['pestControl', 'We keep out rats, flies and cockroaches'],
  ['healthyHandlers', 'Nobody who is unwell handles food'],
];

start(async () => {
  const intro = [
    h('h1', {}, 'Sell on ChopMore'),
    h('p', {}, 'For restaurants, home kitchens and food vendors in Lafia.'),
    h(
      'ol',
      { class: 'steps' },
      [
        'Tell us about your food business.',
        'We visit to check hygiene.',
        'You add your menu and open for orders.',
      ].map((text) => h('li', {}, text)),
    ),
  ];
  if (!isSignedIn()) {
    show(intro, h('a', { class: 'button', href: '/signin?next=/sell' }, 'Create an account or sign in'));
    return;
  }
  const me = await api('GET', '/me');
  if (me.vendorRole) {
    show(
      intro,
      h('p', { class: 'notice' }, 'Your account already belongs to a food business.'),
      h('a', { class: 'button', href: me.vendorRole === 'rider' ? '/rider' : '/kitchen' }, 'Open it'),
    );
    return;
  }
  show(
    h(
      'div',
      { class: 'split sell' },
      h('div', {}, intro),
      form(
        [
          field('Business name', 'name', { required: true, maxlength: 80 }),
          field('What kind of business is it?', 'kind', {
            options: [
              ['restaurant', 'Restaurant'],
              ['home_kitchen', 'Home kitchen'],
              ['food_vendor', 'Food vendor or stand'],
            ],
          }),
          field('Describe your food (optional)', 'about', { as: 'textarea', maxlength: 300 }),
          field('Address in Lafia', 'address', {
            required: true,
            maxlength: 160,
            hint: 'Customers see this on your page',
          }),
          field('Business phone', 'phone', {
            type: 'tel',
            required: true,
            placeholder: '0803 000 0000',
            hint: 'Only ChopMore sees this',
          }),
          h(
            'fieldset',
            {},
            h('legend', {}, 'Tick what is true today. We check these when we visit.'),
            POINTS.map(([value, text]) =>
              h('label', { class: 'choice' }, h('input', { type: 'checkbox', name: `point:${value}` }), text),
            ),
          ),
        ],
        'Send application',
        async (values) => {
          const declared = POINTS.map(([value]) => value).filter((value) => values[`point:${value}`]);
          const { name, kind, about, address, phone } = values;
          await api('POST', '/vendor/apply', { name, kind, about, address, phone, declared });
          location.href = '/kitchen';
        },
      ),
    ),
  );
});
