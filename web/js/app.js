import { h, show, start } from './lib.js';
import { install, phoneKind } from './install.js';

const GUIDES = {
  android: {
    title: 'Android phone',
    steps: [
      'Open this page in Chrome.',
      'Tap the menu (three dots) at the top right.',
      'Tap “Install app” or “Add to Home screen”.',
      'Tap Install. ChopMore appears with your other apps.',
    ],
  },
  iphone: {
    title: 'iPhone or iPad',
    steps: [
      'Open this page in Safari.',
      'Tap the Share button, a square with an arrow pointing up. If you do not see it, tap the three dots first.',
      'Scroll down and tap “Add to Home Screen”.',
      'Tap Add. ChopMore appears with your other apps.',
    ],
  },
  computer: {
    title: 'Computer',
    steps: [
      'Open this page in Chrome or Edge.',
      'Click the install icon at the right of the address bar.',
      'Click Install.',
    ],
  },
};
const list = (guide) =>
  h(
    'ol',
    { class: 'steps' },
    guide.steps.map((text) => h('li', {}, text)),
  );

start(async () => {
  const kind = phoneKind();
  const mine = GUIDES[kind.name];
  const others = Object.entries(GUIDES).filter(([name]) => name !== kind.name);
  const button = h('div', { class: 'row' });
  const drawButton = () =>
    button.replaceChildren(...(install.isReady() ? [install.button('Install ChopMore')] : []));
  drawButton();
  install.onChange(drawButton);

  if (install.isInstalled()) {
    show(
      h('h1', {}, 'You are using the app'),
      h('p', {}, 'ChopMore is installed on this phone. It updates by itself.'),
      h('a', { class: 'button', href: '/' }, 'Find something to eat'),
    );
    return;
  }
  show(
    h('img', { class: 'app-icon', src: '/icons/icon-192.png', alt: '', width: 192, height: 192 }),
    h('h1', {}, 'Get the ChopMore app'),
    h('p', {}, 'Free, very small, and it updates by itself. It works on Android phones and iPhones.'),
    kind.isInsideApp &&
      h(
        'p',
        { class: 'notice' },
        'You opened this inside another app, which cannot install it. Tap the menu and choose “Open in browser”, then come back to this page.',
      ),
    button,
    h('h2', {}, mine.title),
    list(mine),
    others.map(([, guide]) => h('details', {}, h('summary', {}, guide.title), list(guide))),
    h('p', { class: 'hint' }, 'On an iPhone you sign in once more inside the app.'),
    h('p', { class: 'hint' }, 'If your phone cannot install it, the website does everything the app does.'),
  );
});
