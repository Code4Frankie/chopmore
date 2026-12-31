import { api, field, form, h, isSignedIn, param, saveSession, show, start } from './lib.js';

// Only pages on this site, so a link cannot send someone elsewhere after they sign in.
function nextPage() {
  try {
    const url = new URL(param('next') || '/', location.origin);
    return url.origin === location.origin ? url.href : '/';
  } catch {
    return '/';
  }
}
const done = (session) => {
  saveSession(session);
  location.replace(nextPage());
};
const phoneField = (value) =>
  field('Phone number', 'phone', {
    type: 'tel',
    required: true,
    autocomplete: 'tel',
    inputmode: 'tel',
    value: value || '',
    placeholder: '0803 000 0000',
  });
const passwordField = (label, isNew) =>
  field(label, 'password', {
    type: 'password',
    required: true,
    minlength: isNew ? 8 : 1,
    maxlength: 100,
    autocomplete: isNew ? 'new-password' : 'current-password',
    hint: isNew ? 'At least 8 characters' : undefined,
  });
const link = (text, go) => h('button', { type: 'button', class: 'link', onclick: go }, text);

function signIn(phone) {
  show(
    h('h1', {}, 'Sign in'),
    form([phoneField(phone), passwordField('Password')], 'Sign in', async (values) =>
      done(await api('POST', '/auth/signin', values)),
    ),
    h(
      'p',
      {},
      link('Forgot password?', () => askCode('reset')),
    ),
    h(
      'p',
      {},
      'New to ChopMore? ',
      link('Create an account', () => askCode('signup')),
    ),
  );
}

function askCode(purpose) {
  show(
    h('h1', {}, purpose === 'signup' ? 'Create an account' : 'Choose a new password'),
    h('p', {}, 'We will text a 6-digit code to your phone.'),
    form([phoneField()], 'Send code', async ({ phone }) => {
      const answer = await api('POST', '/auth/code', { phone, purpose });
      finish(purpose, phone, answer);
    }),
    h(
      'p',
      {},
      link('Back to sign in', () => signIn()),
    ),
  );
}

function finish(purpose, phone, answer) {
  const isNew = purpose === 'signup';
  show(
    h('h1', {}, isNew ? 'Create an account' : 'Choose a new password'),
    h('p', {}, answer.message),
    answer.demoCode && h('p', { class: 'notice' }, `Practice mode. Your code is ${answer.demoCode}.`),
    form(
      [
        field('6-digit code', 'code', {
          required: true,
          inputmode: 'numeric',
          autocomplete: 'one-time-code',
          pattern: '[0-9]{6}',
          maxlength: 6,
        }),
        isNew && field('Your name', 'name', { required: true, maxlength: 60, autocomplete: 'name' }),
        passwordField(isNew ? 'Password' : 'New password', true),
        isNew &&
          h(
            'p',
            { class: 'hint' },
            'By creating an account you accept our ',
            h('a', { href: '/privacy' }, 'privacy notice'),
            '.',
          ),
      ],
      isNew ? 'Create account' : 'Save password',
      async (values) => done(await api('POST', isNew ? '/auth/signup' : '/auth/reset', { ...values, phone })),
    ),
    h(
      'p',
      {},
      link('Use another number, or send a new code', () => askCode(purpose)),
    ),
    h(
      'p',
      {},
      link('I already have an account', () => signIn(phone)),
    ),
  );
}

start(async () => {
  if (isSignedIn()) location.replace(nextPage());
  else signIn();
});
