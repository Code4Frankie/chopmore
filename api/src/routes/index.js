import express, { Router } from 'express';
import { check } from '../middleware/validate.js';
import { AppError } from '../utils/AppError.js';
import { healthRoutes } from './health.js';
import { marketplaceRoutes } from './marketplace.js';

const RULES = {
  public: () => true,
  user: (user) => Boolean(user),
  vendor: (user) => ['owner', 'staff'].includes(user.vendorRole),
  owner: (user) => user.vendorRole === 'owner',
  rider: (user) => user.vendorRole === 'rider',
  admin: (user) => user.role === 'admin',
};
export const ACCESS_LEVELS = Object.keys(RULES);

export function listRoutes(deps) {
  return [...healthRoutes(deps), ...marketplaceRoutes(deps)];
}

function requireAccess(access, userFromToken) {
  return async (req, _res, next) => {
    if (access !== 'public') {
      const [, token] = /^Bearer ([\w.-]{20,2000})$/.exec(req.get('authorization') || '') || [];
      const user = token ? await userFromToken(token) : null;
      if (!user) throw new AppError(401, 'SIGN_IN_REQUIRED', 'Please sign in first.');
      if (!RULES[access](user)) throw new AppError(403, 'NOT_ALLOWED', 'Your account cannot do that.');
      req.user = user;
    }
    next();
  };
}

// Turns a route's `run` into an Express handler: check the input, do the work, send the answer.
function runRoute(route, isDemo) {
  return async (req, res) => {
    const context = {
      req,
      user: req.user,
      requestId: req.id,
      ip: req.ip,
      isDemo,
      params: route.params ? check(route.params, req.params) : {},
      query: route.query ? check(route.query, req.query) : {},
      body: route.body ? check(route.body, req.body) : {},
      photo: route.takes === 'jpeg' ? req.body : undefined,
    };
    const result = await route.run(context);
    if (route.sends === 'jpeg') {
      res.set({
        'Cache-Control': 'public, max-age=31536000, immutable',
        'Cross-Origin-Resource-Policy': 'cross-origin',
      });
      res.type('image/jpeg').send(result);
      return;
    }
    res.status(route.status || 200).json(result);
  };
}

export function buildRouter(routes, { userFromToken = async () => null, strictLimit, isDemo = false } = {}) {
  const router = Router();
  for (const route of routes) {
    const { method, path, access } = route;
    if (!ACCESS_LEVELS.includes(access)) throw new Error(`Route ${method} ${path} has no valid access level`);
    const markRoute = (req, _res, next) => {
      req.routePattern = path;
      next();
    };
    const steps = [markRoute];
    if (route.limit === 'strict' && strictLimit) steps.push(strictLimit);
    steps.push(requireAccess(access, userFromToken));
    if (route.takes === 'jpeg') steps.push(express.raw({ type: 'image/jpeg', limit: '1mb' }));
    router[method.toLowerCase()](path, ...steps, route.handler || runRoute(route, isDemo));
  }
  return router;
}
