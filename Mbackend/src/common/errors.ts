export class ApiException extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
    this.name = 'ApiException';
  }

  static badRequest(code: string, message: string) {
    return new ApiException(400, code, message);
  }

  static unauthorized(code: string, message: string) {
    return new ApiException(401, code, message);
  }

  static forbidden(code: string, message: string) {
    return new ApiException(403, code, message);
  }

  static notFound(code: string, message: string) {
    return new ApiException(404, code, message);
  }

  static conflict(code: string, message: string) {
    return new ApiException(409, code, message);
  }
}
