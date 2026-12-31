import { MINUTE } from '../utils/common.js';

// Warns in the log when something happens unusually often. Point a log alert at "alert".
const LIMITS = {
  'signin.failed': { count: 20, message: 'alert: many failed sign-ins' },
  'code.requested': { count: 30, message: 'alert: many one-time codes requested' },
  'report.viewed': { count: 10, message: 'alert: many reports viewed' },
};
const WINDOW = 10 * MINUTE;

export function createAlerts(logger, now = Date.now) {
  const seen = new Map();
  return {
    note(name) {
      const limit = LIMITS[name];
      const entry = seen.get(name);
      const current = entry && now() - entry.since < WINDOW ? entry : { since: now(), count: 0 };
      current.count += 1;
      seen.set(name, current);
      if (current.count === limit.count) logger.warn(limit.message, { count: current.count });
    },
    now(message) {
      logger.warn(`alert: ${message}`);
    },
  };
}
