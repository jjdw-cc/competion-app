/* ===== 带 HTTP 状态码的错误 ===== */
class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const httpError = (status, message) => new HttpError(status, message);

module.exports = { HttpError, httpError };
