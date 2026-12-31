import * as v from '../validators/index.js';

const route = (method, path, access, summary, run, options = {}) => ({
  method,
  path,
  access,
  summary,
  run,
  ...options,
});

// The whole API on one page. `access` says who may call it:
// public, user (anyone signed in), vendor (owner or staff), owner, rider, admin.
export function marketplaceRoutes({ config, services }) {
  const { auth, account, vendors, orders, payments, support, admin, photos } = services;
  const strict = { limit: 'strict' };

  const routes = [
    route('POST', '/auth/code', 'public', 'Send a one-time code', (c) => auth.requestCode(c, c.body), {
      ...strict,
      body: v.requestCode,
    }),
    route('POST', '/auth/signup', 'public', 'Create an account', (c) => auth.signUp(c, c.body), {
      ...strict,
      body: v.signUp,
      status: 201,
    }),
    route('POST', '/auth/signin', 'public', 'Sign in', (c) => auth.signIn(c, c.body), {
      ...strict,
      body: v.signIn,
    }),
    route(
      'POST',
      '/auth/reset',
      'public',
      'Choose a new password with a code',
      (c) => auth.resetPassword(c, c.body),
      { ...strict, body: v.resetPassword },
    ),
    route('POST', '/auth/refresh', 'public', 'Stay signed in', (c) => auth.refresh(c.body), {
      body: v.refresh,
    }),
    route('POST', '/auth/signout', 'public', 'Sign out', (c) => auth.signOut(c.body), { body: v.refresh }),

    route('GET', '/me', 'user', 'My account', (c) => account.show(c)),
    route('PATCH', '/me', 'user', 'Change my name', (c) => account.update(c, c.body), { body: v.updateMe }),
    route('POST', '/me/password', 'user', 'Change my password', (c) => auth.changePassword(c, c.body), {
      ...strict,
      body: v.changePassword,
    }),
    route('POST', '/me/delete', 'user', 'Delete my account', (c) => account.remove(c, c.body), {
      ...strict,
      body: v.confirmPassword,
    }),
    route(
      'POST',
      '/me/invites/:id/accept',
      'user',
      'Join a team',
      (c) => vendors.acceptInvite(c, c.params.id),
      { params: v.idParams },
    ),

    route('GET', '/vendors', 'public', 'Find vendors and dishes', (c) => vendors.list(c.query), {
      query: v.listVendors,
    }),
    route('GET', '/vendors/:slug', 'public', 'A vendor and its menu', (c) => vendors.show(c.params), {
      params: v.slugParams,
    }),
    route('GET', '/photos/:id', 'public', 'A menu or vendor photo', (c) => photos.read(c.params.id), {
      params: v.idParams,
      sends: 'jpeg',
    }),

    route('POST', '/orders', 'user', 'Place an order', (c) => orders.create(c, c.body), {
      body: v.createOrder,
      status: 201,
    }),
    route('GET', '/orders', 'user', 'My orders', (c) => orders.mine(c)),
    route('GET', '/orders/:id', 'user', 'One of my orders', (c) => orders.mineOne(c, c.params.id), {
      params: v.idParams,
    }),
    route('POST', '/orders/:id/pay', 'user', 'Open the payment page', (c) => payments.start(c, c.params.id), {
      params: v.idParams,
    }),
    route(
      'POST',
      '/orders/:id/check-payment',
      'user',
      'Check whether my payment arrived',
      (c) => payments.refresh(c, c.params.id),
      { params: v.idParams },
    ),
    route(
      'POST',
      '/orders/:id/cancel',
      'user',
      'Cancel before the kitchen starts',
      (c) => orders.cancelMine(c, c.params.id),
      { params: v.idParams },
    ),
    route(
      'POST',
      '/orders/:id/review',
      'user',
      'Review a completed order',
      (c) => orders.review(c, c.params.id, c.body),
      { params: v.idParams, body: v.review, status: 201 },
    ),
    route('POST', '/complaints', 'user', 'Report a problem', (c) => support.complain(c, c.body), {
      body: v.complain,
      status: 201,
    }),
    route('GET', '/complaints', 'user', 'My reports', (c) => support.mine(c)),
    // Proved by the provider's signature instead of a sign-in.
    route('POST', '/payments/webhook', 'public', 'Payment provider updates', (c) => payments.webhook(c.req)),

    route('POST', '/vendor/apply', 'user', 'Apply to sell', (c) => vendors.apply(c, c.body), {
      body: v.applyVendor,
      status: 201,
    }),
    route('GET', '/vendor', 'vendor', 'My business and menu', (c) => vendors.own(c)),
    route('PATCH', '/vendor', 'owner', 'Change my business details', (c) => vendors.update(c, c.body), {
      body: v.updateVendor,
    }),
    route('POST', '/vendor/resubmit', 'owner', 'Send my application again', (c) => vendors.resubmit(c)),
    route('PUT', '/vendor/photo', 'owner', 'Change my business photo', (c) => vendors.setPhoto(c, c.photo), {
      takes: 'jpeg',
    }),
    route('POST', '/vendor/items', 'vendor', 'Add a menu item', (c) => vendors.addItem(c, c.body), {
      body: v.addItem,
      status: 201,
    }),
    route(
      'PATCH',
      '/vendor/items/:id',
      'vendor',
      'Change a menu item',
      (c) => vendors.updateItem(c, c.params.id, c.body),
      { params: v.idParams, body: v.updateItem },
    ),
    route(
      'PUT',
      '/vendor/items/:id/photo',
      'vendor',
      'Change an item photo',
      (c) => vendors.setItemPhoto(c, c.params.id, c.photo),
      { params: v.idParams, takes: 'jpeg' },
    ),
    route(
      'DELETE',
      '/vendor/items/:id',
      'vendor',
      'Remove a menu item',
      (c) => vendors.removeItem(c, c.params.id),
      { params: v.idParams },
    ),
    route('GET', '/vendor/team', 'vendor', 'My team', (c) => vendors.team(c)),
    route('POST', '/vendor/team', 'owner', 'Invite someone', (c) => vendors.invite(c, c.body), {
      body: v.invite,
      status: 201,
    }),
    route(
      'DELETE',
      '/vendor/invites/:id',
      'owner',
      'Cancel an invitation',
      (c) => vendors.cancelInvite(c, c.params.id),
      { params: v.idParams },
    ),
    route(
      'DELETE',
      '/vendor/team/:id',
      'owner',
      'Remove someone',
      (c) => vendors.removePerson(c, c.params.id),
      { params: v.idParams },
    ),
    route('GET', '/vendor/orders', 'vendor', 'Orders for my business', (c) => orders.forVendor(c, c.query), {
      query: v.vendorOrders,
    }),
    route(
      'POST',
      '/vendor/orders/:id/accept',
      'vendor',
      'Start preparing',
      (c) => orders.accept(c, c.params.id),
      { params: v.idParams },
    ),
    route(
      'POST',
      '/vendor/orders/:id/ready',
      'vendor',
      'Food is ready',
      (c) => orders.ready(c, c.params.id),
      { params: v.idParams },
    ),
    route(
      'POST',
      '/vendor/orders/:id/send',
      'vendor',
      'Send with a rider',
      (c) => orders.send(c, c.params.id, c.body),
      { params: v.idParams, body: v.sendOrder },
    ),
    route(
      'POST',
      '/vendor/orders/:id/complete',
      'vendor',
      'Hand over with the code',
      (c) => orders.complete(c, c.params.id, c.body),
      { params: v.idParams, body: v.completeOrder },
    ),
    route(
      'POST',
      '/vendor/orders/:id/cancel',
      'vendor',
      'Cancel and refund',
      (c) => orders.cancelByVendor(c, c.params.id),
      { params: v.idParams },
    ),

    route('GET', '/vendor/sales', 'owner', 'What my business sold', (c) => orders.sales(c)),
    route('GET', '/vendor/reviews', 'vendor', 'Reviews of my business', (c) => vendors.reviews(c)),
    route(
      'POST',
      '/vendor/reviews/:id/reply',
      'owner',
      'Reply to a review',
      (c) => vendors.replyToReview(c, c.params.id, c.body),
      { params: v.idParams, body: v.reviewReply },
    ),

    route('GET', '/rider/orders', 'rider', 'My deliveries', (c) => orders.forRider(c)),
    route(
      'POST',
      '/rider/orders/:id/deliver',
      'rider',
      'Hand over with the code',
      (c) => orders.deliver(c, c.params.id, c.body),
      { params: v.idParams, body: v.completeOrder },
    ),

    route('GET', '/admin/summary', 'admin', 'What needs attention', () => admin.summary()),
    route('GET', '/admin/vendors', 'admin', 'Vendors by status', (c) => admin.vendors(c, c.query), {
      query: v.adminVendors,
    }),
    route(
      'POST',
      '/admin/vendors/:id/approve',
      'admin',
      'Approve after a hygiene visit',
      (c) => admin.approve(c, c.params.id, c.body),
      { params: v.idParams, body: v.approveVendor },
    ),
    route(
      'POST',
      '/admin/vendors/:id/reject',
      'admin',
      'Reject an application',
      (c) => admin.reject(c, c.params.id, c.body),
      { params: v.idParams, body: v.reason },
    ),
    route(
      'POST',
      '/admin/vendors/:id/suspend',
      'admin',
      'Suspend a vendor',
      (c) => admin.suspend(c, c.params.id, c.body),
      { params: v.idParams, body: v.reason },
    ),
    route(
      'POST',
      '/admin/vendors/:id/name',
      'admin',
      'Accept or refuse a new name',
      (c) => admin.decideName(c, c.params.id, c.body),
      { params: v.idParams, body: v.decideName },
    ),
    route(
      'PATCH',
      '/admin/cities/:slug',
      'admin',
      'Open or close a city',
      (c) => admin.setCity(c, c.params.slug, c.body),
      { params: v.slugParams, body: v.cityUpdate },
    ),
    route('GET', '/admin/orders', 'admin', 'Find an order by its number', (c) => orders.find(c, c.query), {
      query: v.findOrder,
    }),
    route(
      'POST',
      '/admin/orders/:id/cancel',
      'admin',
      'Cancel and refund',
      (c) => orders.adminCancel(c, c.params.id),
      { params: v.idParams },
    ),
    route(
      'POST',
      '/admin/orders/:id/complete',
      'admin',
      'Mark as completed',
      (c) => orders.adminComplete(c, c.params.id),
      { params: v.idParams },
    ),
    route(
      'GET',
      '/admin/payouts',
      'admin',
      'Sales and commission by vendor',
      (c) => admin.payouts(c, c.query),
      { query: v.dateRange },
    ),
    route('GET', '/admin/refunds', 'admin', 'Refunds not finished', () => admin.refunds()),
    route(
      'POST',
      '/admin/refunds/:id/retry',
      'admin',
      'Try a refund again',
      (c) => admin.retryRefund(c, c.params.id),
      { params: v.idParams },
    ),
    route('GET', '/admin/complaints', 'admin', 'Open reports', (c) => support.open(c)),
    route(
      'POST',
      '/admin/complaints/:id/close',
      'admin',
      'Reply and close',
      (c) => support.close(c, c.params.id, c.body),
      { params: v.idParams, body: v.reply },
    ),
    route('GET', '/admin/reviews', 'admin', 'Latest reviews', () => admin.reviews()),
    route(
      'POST',
      '/admin/reviews/:id/hide',
      'admin',
      'Hide a review',
      (c) => admin.hideReview(c, c.params.id),
      { params: v.idParams },
    ),
    route('GET', '/admin/audit', 'admin', 'Who did what', (c) => admin.audit(c, c.query), {
      query: v.auditPage,
    }),
  ];

  // Exists only in demo mode with demo payments.
  if (config.demoMode && config.paymentProvider === 'demo') {
    routes.push(
      route(
        'POST',
        '/payments/demo/:reference',
        'user',
        'Pretend to pay',
        (c) => payments.demoPay(c, c.params.reference),
        { params: v.referenceParams },
      ),
    );
  }
  return routes;
}
