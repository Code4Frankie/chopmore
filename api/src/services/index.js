import { AuditLog } from '../models/AuditLog.js';
import { createAccountService } from './accountService.js';
import { createAdminService } from './adminService.js';
import { createAlerts } from './alertService.js';
import { createAuditService } from './auditService.js';
import { createAuthService } from './authService.js';
import { createOrderService } from './orderService.js';
import { createPaymentProvider } from './paymentProvider.js';
import { createPaymentService } from './paymentService.js';
import { photoService } from './photoService.js';
import { createSms } from './smsService.js';
import { createSupportService } from './supportService.js';
import { createUpkeep } from './upkeepService.js';
import { createVendorService } from './vendorService.js';

export function createServices({
  config,
  logger,
  sms = createSms(config),
  provider = createPaymentProvider(config),
}) {
  const auditLog = createAuditService(AuditLog);

  // audit(ctx, 'order.paid', 'Order', id, ['status'])
  async function audit(ctx, action, targetType, targetRef, changedFields = []) {
    await auditLog.record({
      ...(ctx.user ? { actorType: 'user', actorRef: String(ctx.user._id) } : { actorType: 'system' }),
      ...(ctx.requestId ? { source: 'api', requestId: ctx.requestId } : { source: 'script' }),
      ...(targetRef ? { targetRef: String(targetRef) } : {}),
      action,
      targetType,
      changedFields,
    });
  }

  const shared = { config, logger, audit, alerts: createAlerts(logger) };
  const auth = createAuthService({ ...shared, sms });
  const vendors = createVendorService(shared);
  const payments = createPaymentService({ ...shared, provider });
  return {
    auth,
    vendors,
    payments,
    photos: photoService,
    account: createAccountService({ ...shared, auth, vendors }),
    orders: createOrderService({ ...shared, payments }),
    support: createSupportService(shared),
    admin: createAdminService({ ...shared, payments }),
    runUpkeep: createUpkeep({ ...shared, payments }),
  };
}
