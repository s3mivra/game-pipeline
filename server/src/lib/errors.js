export class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
  static badRequest(message, details) { return new AppError(400, 'BAD_REQUEST', message, details); }
  static notFound(what) { return new AppError(404, 'NOT_FOUND', `${what} not found`); }
  static conflict(message, details) { return new AppError(409, 'CONFLICT', message, details); }
  static forbidden(message) { return new AppError(403, 'FORBIDDEN', message); }
}
