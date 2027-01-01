export class ApiException extends Error {
    status;
    code;
    constructor(status, code, message) {
        super(message);
        this.status = status;
        this.code = code;
        this.name = 'ApiException';
    }
    static badRequest(code, message) {
        return new ApiException(400, code, message);
    }
    static unauthorized(code, message) {
        return new ApiException(401, code, message);
    }
    static forbidden(code, message) {
        return new ApiException(403, code, message);
    }
    static notFound(code, message) {
        return new ApiException(404, code, message);
    }
    static conflict(code, message) {
        return new ApiException(409, code, message);
    }
}
//# sourceMappingURL=errors.js.map