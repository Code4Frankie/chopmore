import { AppError } from '../utils/AppError.js';
import { describeError } from '../utils/logger.js';

export function notFound(_req, _res, next) {
  next(new AppError(404, 'NOT_FOUND', 'We could not find that.'));
}

// Errors raised by Express while it reads the request, turned into plain words.
function fromExpress(error) {
  if (error.type === 'entity.too.large') {
    return new AppError(413, 'TOO_LARGE', 'That is too large to send.');
  }
  if (error.type === 'entity.parse.failed') {
    return new AppError(400, 'BAD_REQUEST', 'We could not read what was sent. Please try again.');
  }
  if (error.status >= 400 && error.status < 500) {
    return new AppError(400, 'BAD_REQUEST', 'Something in that request was not right. Please try again.');
  }
  return null;
}

export function errorHandler(logger) {
  // Express knows this is the error handler because it takes four arguments.
  return (error, req, res, _next) => {
    // Part of the answer has already gone. Express would print the raw error here,
    // which can hold personal data, so log it safely and close the connection.
    if (res.headersSent) {
      logger.error('answer cut off by an error', {
        requestId: req.id,
        route: req.routePattern || 'unmatched',
        ...describeError(error),
      });
      res.destroy();
      return;
    }
    const known = error instanceof AppError ? error : fromExpress(error || {});
    if (known) {
      res.status(known.status).json({ errorCode: known.errorCode, message: known.message });
      return;
    }
    logger.error('unexpected error', {
      requestId: req.id,
      route: req.routePattern || 'unmatched',
      errorCode: 'SERVER_ERROR',
      ...describeError(error),
    });
    res.status(500).json({
      errorCode: 'SERVER_ERROR',
      message: 'Something went wrong on our side. Please try again soon.',
    });
  };
}
