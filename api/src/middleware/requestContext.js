import { randomUUID } from 'node:crypto';

// Always our own id. One sent by the caller is ignored, so nobody can write into our logs.
export function requestId(req, res, next) {
  req.id = randomUUID();
  res.set('X-Request-Id', req.id);
  next();
}

// Logs the route pattern (/orders/:id), never the address typed, which can hold personal data.
export function requestLog(logger) {
  return (req, res, next) => {
    const started = process.hrtime.bigint();
    // `close` also fires when the caller gives up before the answer is complete.
    res.on('close', () => {
      logger.info(res.writableFinished ? 'request' : 'request cut off', {
        requestId: req.id,
        method: req.method,
        route: req.routePattern || 'unmatched',
        status: res.statusCode,
        ms: Number((process.hrtime.bigint() - started) / 1000000n),
      });
    });
    next();
  };
}
