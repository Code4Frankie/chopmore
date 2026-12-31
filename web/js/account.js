import {
  action,
  api,
  field,
  form,
  h,
  load,
  needSignIn,
  say,
  saveSession,
  show,
  signOut,
  start,
} from './lib.js';

const ROLES = { owner: 'owner', staff: 'staff', rider: 'rider' };

async function draw() {
  if (needSignIn()) return;
  const me = await api('GET', '/me');
  const place =
    {
      owner: ['/kitchen', 'Open my kitchen'],
      staff: ['/kitchen', 'Open the kitchen'],
      rider: ['/rider', 'Open my deliveries'],
    }[me.vendorRole] || (me.role === 'admin' ? ['/admin', 'Open admin'] : null);
  show(
    h('h1', {}, me.name),
    h('p', {}, `0${me.phone.slice(3)}`),
    me.invites.map((invite) =>
      h(
        'div',
        { class: 'notice' },
        h('p', {}, `${invite.vendorName} has invited you to join as ${ROLES[invite.vendorRole]}.`),
        action('Join', async () => {
          await api('POST', `/me/invites/${invite.id}/accept`);
          await load(draw);
        }),
      ),
    ),
    h(
      'div',
      { class: 'stack' },
      place && h('a', { class: 'button', href: place[0] }, place[1]),
      h('a', { class: 'button quiet', href: '/orders' }, 'My orders'),
      action('Sign out', signOut, { kind: 'quiet' }),
    ),
    h(
      'details',
      {},
      h('summary', {}, 'Change my name'),
      form(
        [field('Name', 'name', { required: true, maxlength: 60, value: me.name, autocomplete: 'name' })],
        'Save name',
        async (values) => {
          await api('PATCH', '/me', values);
          say('Name saved.');
          await load(draw);
        },
      ),
    ),
    h(
      'details',
      {},
      h('summary', {}, 'Change my password'),
      form(
        [
          field('Current password', 'currentPassword', {
            type: 'password',
            required: true,
            autocomplete: 'current-password',
          }),
          field('New password', 'newPassword', {
            type: 'password',
            required: true,
            minlength: 8,
            autocomplete: 'new-password',
            hint: 'At least 8 characters',
          }),
        ],
        'Save password',
        async (values, element) => {
          saveSession(await api('POST', '/me/password', values));
          element.reset();
          say('Password changed. Other devices have been signed out.');
        },
      ),
    ),
    h(
      'details',
      {},
      h('summary', {}, 'Delete my account'),
      h('p', {}, 'This removes your name, phone number and addresses. It cannot be undone.'),
      form(
        [
          field('Password', 'password', {
            type: 'password',
            required: true,
            autocomplete: 'current-password',
          }),
        ],
        'Delete my account',
        async (values) => {
          await api('POST', '/me/delete', values);
          saveSession(null);
          show(
            h('h1', {}, 'Your account is deleted'),
            h('p', {}, h('a', { href: '/' }, 'Go to the home page')),
          );
        },
      ),
    ),
  );
}
start(draw);
