import { action, h } from './lib.js';

// Android and computers offer a real install button. iPhones only allow it from the Share menu,
// so they are shown the steps instead.
let offer;
const listeners = new Set();
const tell = () => listeners.forEach((listener) => listener());

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  offer = event;
  tell();
});
window.addEventListener('appinstalled', () => {
  offer = undefined;
  tell();
});

export function phoneKind() {
  const agent = navigator.userAgent;
  const isIphone =
    /iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1);
  const name = isIphone ? 'iphone' : /Android/.test(agent) ? 'android' : 'computer';
  return { name, isInsideApp: /FBAN|FBAV|Instagram|WhatsApp|; wv\)/.test(agent) };
}

export const install = {
  isInstalled: () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true,
  isReady: () => Boolean(offer),
  onChange: (listener) => listeners.add(listener),
  button: (label) =>
    action(label, async () => {
      const current = offer;
      // The browser allows each offer to be used once.
      offer = undefined;
      await current.prompt();
      await current.userChoice;
      tell();
    }),
};

// The strip on the home page.
export function appStrip() {
  if (install.isInstalled()) return null;
  const place = h('div', { class: 'app-action' });
  const draw = () =>
    place.replaceChildren(
      install.isReady() ? install.button('Install') : h('a', { class: 'button', href: '/app' }, 'Install'),
    );
  draw();
  install.onChange(draw);
  return h(
    'section',
    { class: 'app-strip', 'aria-label': 'ChopMore app' },
    h('img', { src: '/icons/icon-192.png', alt: '', width: 192, height: 192 }),
    h('div', { class: 'grow' }, h('h2', {}, 'Get the app'), h('p', { class: 'hint' }, 'Android or iPhone')),
    place,
  );
}
