// An error that is safe to show to the person using the app.
export class AppError extends Error {
  constructor(status, errorCode, message) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.errorCode = errorCode;
  }
}
