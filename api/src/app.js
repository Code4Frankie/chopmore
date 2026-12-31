import express from 'express';
import { errorHandler, notFound } from './middleware/errors.js';
import { requestId, requestLog } from './middleware/requestContext.js';
import { answerPreflight, corsPolicy, generalRateLimit, securityHeaders } from './middleware/security.js';
import { buildRouter, listRoutes } from './routes/index.js';
import { createServices } from './services/index.js';

export function createApp({
  config,
  logger,
  version,
  isDbReady,
  services = createServices({ config, logger }),
  extraRoutes = [],
}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxyHops);
  app.set('query parser', 'simple');

  app.use(requestId);
  app.use(requestLog(logger));
  app.use(securityHeaders(config.isProduction));
  app.use(corsPolicy(config.corsOrigins));
  app.use(generalRateLimit(config.rateLimitPerMinute));
  app.use(answerPreflight);
  app.use(
    express.json({
      limit: '100kb',
      // The payment signature covers the exact bytes that were sent.
      verify: (req, _res, buffer) => {
        if (req.url === '/payments/webhook') req.rawBody = buffer;
      },
    }),
  );

  const routes = [...listRoutes({ config, version, isDbReady, services }), ...extraRoutes];
  app.use(
    buildRouter(routes, {
      userFromToken: services.auth.userFromToken,
      strictLimit: generalRateLimit(config.strictLimitPerMinute),
      isDemo: config.demoMode,
    }),
  );

  app.use(notFound);
  app.use(errorHandler(logger));
  return app;
}
