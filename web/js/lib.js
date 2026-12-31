import { API } from './config.js';

// Builds page elements. Text is always added as text, never as HTML, so nothing a person
// types can run as code on someone else's screen.
export function h(tag, props = {}, ...children) {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (name.startsWith('on')) element.addEventListener(name.slice(2), value);
    else if (name === 'class') element.className = value;
    else if (name === 'value') element.value = value;
    else element.setAttribute(name, value === true ? '' : value);
  }
  element.append(
    ...children.flat(3).filter((child) => child !== undefined && child !== null && child !== false),
  );
  return element;
}

export const main = () => document.querySelector('main');
export const show = (...children) => main().replaceChildren(...children.flat(3).filter(Boolean));
export const naira = (kobo) => `₦${(kobo / 100).toLocaleString('en-NG', { maximumFractionDigits: 2 })}`;
export const when = (date) =>
  new Date(date).toLocaleString('en-NG', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Africa/Lagos',
  });
export const day = (date) =>
  new Date(date).toLocaleDateString('en-NG', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Africa/Lagos',
  });
export const param = (name) => new URLSearchParams(location.search).get(name);
export const photoUrl = (id) => `${API}/photos/${id}`;

// ----- saved on this device -----
export const store = {
  get(key) {
    try {
      return JSON.parse(localStorage.getItem(`chopmore:${key}`));
    } catch {
      return null;
    }
  },
  set(key, value) {
    try {
      if (value === null) localStorage.removeItem(`chopmore:${key}`);
      else localStorage.setItem(`chopmore:${key}`, JSON.stringify(value));
    } catch {
      // Private browsing can refuse storage. The page still works until it is closed.
    }
  },
};

// ----- talking to the API -----
let session = store.get('session');
export const isSignedIn = () => Boolean(session);
export function saveSession(next) {
  session = next;
  store.set('session', next);
}

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function send(method, path, body, token) {
  const isPhoto = body instanceof Blob;
  let res;
  try {
    res = await fetch(`${API}${path}`, {
      method,
      headers: {
        ...(body ? { 'Content-Type': isPhoto ? 'image/jpeg' : 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body && !isPhoto ? JSON.stringify(body) : body,
    });
  } catch {
    throw new ApiError(0, 'OFFLINE', 'We could not reach ChopMore. Check your internet and try again.');
  }
  const answer = await res.json().catch(() => ({}));
  if (!res.ok)
    throw new ApiError(
      res.status,
      answer.errorCode,
      answer.message || 'Something went wrong. Please try again.',
    );
  return answer;
}

// Refresh tokens work once, so tabs take turns.
async function renew(usedToken) {
  const work = async () => {
    const latest = store.get('session');
    if (latest && latest.accessToken !== usedToken) {
      session = latest;
      return;
    }
    try {
      saveSession(await send('POST', '/auth/refresh', { refreshToken: session.refreshToken }));
    } catch (error) {
      if (error.status === 401) saveSession(null);
      throw error;
    }
  };
  return navigator.locks ? navigator.locks.request('chopmore-session', work) : work();
}

export async function api(method, path, body) {
  const token = session?.accessToken;
  try {
    return await send(method, path, body, token);
  } catch (error) {
    if (error.status !== 401 || !session || path.startsWith('/auth/')) throw error;
    await renew(token);
    return send(method, path, body, session.accessToken);
  }
}

export async function signOut() {
  if (session) await send('POST', '/auth/signout', { refreshToken: session.refreshToken }).catch(() => {});
  saveSession(null);
  location.href = '/';
}

export function needSignIn() {
  if (isSignedIn()) return false;
  location.replace(`/signin?next=${encodeURIComponent(location.pathname + location.search)}`);
  return true;
}

// ----- shared pieces -----
let toastTimer;
export function say(message, isBad = false) {
  let toast = document.querySelector('.toast');
  if (!toast) document.body.append((toast = h('div', { class: 'toast', role: 'status' })));
  toast.textContent = message;
  toast.classList.toggle('bad', isBad);
  toast.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('on'), 6000);
}

// A button that cannot be pressed twice, and shows any problem in plain words.
export function action(label, work, { kind = '', confirm: question, ...props } = {}) {
  const button = h('button', { type: 'button', class: `button ${kind}`, ...props }, label);
  button.addEventListener('click', async () => {
    if (question && !window.confirm(question)) return;
    button.disabled = true;
    try {
      await work();
    } catch (error) {
      say(error.message, true);
    } finally {
      button.disabled = false;
    }
  });
  return button;
}

let fieldCount = 0;
export function field(label, name, { hint, options, as = options ? 'select' : 'input', ...props } = {}) {
  const id = `field-${(fieldCount += 1)}`;
  const input = h(
    as,
    { id, name, ...props, 'aria-describedby': hint ? `${id}-hint` : undefined },
    (options || []).map(([value, text]) => h('option', { value, selected: value === props.value }, text)),
  );
  if (props.value !== undefined) input.value = props.value;
  return h(
    'div',
    { class: 'field' },
    h('label', { for: id }, label),
    hint && h('p', { class: 'hint', id: `${id}-hint` }, hint),
    input,
  );
}

export function form(children, submitLabel, onSubmit) {
  const problem = h('p', { class: 'problem', role: 'alert' });
  const button = h('button', { class: 'button' }, submitLabel);
  const element = h('form', { novalidate: false }, children, problem, button);
  element.addEventListener('submit', async (event) => {
    event.preventDefault();
    problem.textContent = '';
    button.disabled = true;
    try {
      const values = Object.fromEntries(new FormData(element));
      for (const key of Object.keys(values))
        if (typeof values[key] === 'string') values[key] = values[key].trim();
      if (values.phone) values.phone = values.phone.replace(/[\s()-]/g, '');
      await onSubmit(values, element);
    } catch (error) {
      problem.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });
  return element;
}

export const STATUS = {
  awaiting_payment: 'Waiting for payment',
  paid: 'Sent to the kitchen',
  preparing: 'Being prepared',
  ready: 'Ready',
  on_the_way: 'On the way',
  completed: 'Completed',
  cancelled: 'Cancelled',
};
export const badge = (status, text = STATUS[status] || status) =>
  h('span', { class: `badge ${status}` }, text);
export const itemLines = (order) =>
  h(
    'ul',
    { class: 'lines' },
    order.items.map((item) =>
      h(
        'li',
        {},
        h('span', {}, `${item.quantity} × ${item.name}`),
        h('span', {}, naira(item.price * item.quantity)),
      ),
    ),
  );
export const totals = (order) =>
  h(
    'ul',
    { class: 'lines totals' },
    order.method === 'delivery' &&
      h(
        'li',
        {},
        h('span', {}, 'Delivery'),
        h('span', {}, order.deliveryFee ? naira(order.deliveryFee) : 'Free'),
      ),
    h('li', { class: 'sum' }, h('span', {}, 'Total'), h('span', {}, naira(order.total))),
  );

// Shrinks a photo on the phone before sending it, which saves data and drops hidden details.
export async function shrinkPhoto(file) {
  const picture = await createImageBitmap(file).catch(() => {
    throw new Error('That file is not a photo we can read.');
  });
  const scale = Math.min(1, 1000 / Math.max(picture.width, picture.height));
  const canvas = h('canvas', {
    width: Math.round(picture.width * scale),
    height: Math.round(picture.height * scale),
  });
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(picture, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.8));
}

export function photoPicker(label, path, after) {
  const input = h('input', {
    type: 'file',
    accept: 'image/*',
    class: 'sr-only',
    onchange: async () => {
      const [file] = input.files;
      if (!file) return;
      try {
        say('Sending photo…');
        await api('PUT', path, await shrinkPhoto(file));
        say('Photo saved.');
        await after();
      } catch (error) {
        say(error.message, true);
      }
    },
  });
  return h('label', { class: 'button quiet' }, label, input);
}

export const picture = (id, name, className) =>
  id
    ? h('img', { class: className, src: photoUrl(id), alt: '', loading: 'lazy' })
    : h('div', { class: `${className} no-photo`, 'aria-hidden': 'true' }, name.slice(0, 1).toUpperCase());

function header() {
  const links = isSignedIn()
    ? [
        ['/orders', 'Orders'],
        ['/account', 'Account'],
      ]
    : [['/signin', 'Sign in']];
  // Phones have this link in the footer.
  links.unshift(['/app', 'Get the app', 'desk-only'], ['/sell', 'Sell on ChopMore', 'desk-only']);
  return h(
    'header',
    { class: 'top' },
    // The installed app has no browser back button.
    location.pathname !== '/' &&
      h(
        'button',
        { type: 'button', class: 'back', 'aria-label': 'Back', onclick: () => history.back() },
        '←',
      ),
    h(
      'a',
      { href: '/', class: 'home' },
      h('img', { src: '/logo-wide.svg', alt: 'ChopMore home', width: 913, height: 255 }),
    ),
    h(
      'nav',
      { 'aria-label': 'Main' },
      links.map(([href, text, className]) =>
        h(
          'a',
          { href, class: className, 'aria-current': location.pathname === href ? 'page' : undefined },
          text,
        ),
      ),
    ),
  );
}
const footer = () =>
  h(
    'footer',
    {},
    h('p', { class: 'hausa', lang: 'ha' }, 'Ci Ka Ƙoshi!'),
    h(
      'nav',
      { 'aria-label': 'More' },
      h('a', { href: '/app' }, 'Get the app'),
      h('a', { href: '/sell' }, 'Sell on ChopMore'),
      h('a', { href: '/privacy' }, 'Privacy'),
    ),
  );

// A side menu on computers, tabs along the top on phones.
export const desk = (nav, ...content) =>
  h('div', { class: 'desk' }, nav, h('div', { class: 'desk-body' }, content));

// Draws the frame, then the page. Any problem while loading becomes a plain message with a way to retry.
export async function start(draw) {
  document.body.prepend(h('a', { class: 'skip', href: '#main' }, 'Skip to content'), header());
  main().after(footer());
  if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('/sw.js');
  await load(draw);
}
export async function load(draw) {
  try {
    await draw();
  } catch (error) {
    if (error.status === 401) {
      saveSession(null);
      needSignIn();
      return;
    }
    show(
      h('h1', {}, error.status === 404 ? 'We could not find that' : 'This page did not load'),
      h('p', {}, error.message),
      action('Try again', () => load(draw)),
    );
  }
}
