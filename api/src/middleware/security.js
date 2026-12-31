import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { AppError } from '../utils/AppError.js';

// The API only returns JSON, so the browser is told to run and load nothing from it.
export function securityHeaders(isProduction) {
  return (_req, res, next) => {
    res.set({
      'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
      'Cross-Origin-Resource-Policy': 'same-site',
      'Cache-Control': 'no-store',
    });
    if (isProduction) {
      res.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  };
}

export function corsPolicy(allowedOrigins) {
  return cors({
    origin: [...allowedOrigins],
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    exposedHeaders: ['X-Request-Id'],
    maxAge: 600,
    preflightContinue: true,
  });
}

// Answers the browser's permission check. Runs after the rate limit so it is counted too.
export function answerPreflight(req, res, next) {
  if (req.method === 'OPTIONS') res.sendStatus(204);
  else next();
}

export function generalRateLimit(perMinute) {
  return rateLimit({
    windowMs: 60 * 1000,
    limit: perMinute,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, _res, next) => {
      next(new AppError(429, 'TOO_MANY_REQUESTS', 'Too many tries. Please wait a minute and try again.'));
    },
  });
}
