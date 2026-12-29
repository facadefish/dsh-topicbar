// 领域错误：可映射到 HTTP / Tool 错误码（PRD §7）。

export const HTTP_STATUS_BY_CODE = Object.freeze({
  NOT_LOGGED_IN: 401,
  RATE_LIMITED: 429,
  NOT_FOUND: 404,
  TIMEOUT: 504,
  PARSE_ERROR: 502,
  SOURCE_DOWN: 502,
  PLATFORM_LIMITED: 502,
  CAPTION_BLOCKED: 502,
  INVALID_INPUT: 400,
  PAYLOAD_TOO_LARGE: 413,
  CONFLICT: 409,
  STORAGE_ERROR: 500,
  FORBIDDEN: 403,
  METHOD_NOT_ALLOWED: 405,
  BROWSER_UNAVAILABLE: 503,
  BROWSER_PROFILE_IN_USE: 409,
  BROWSER_ELEMENT_NOT_FOUND: 404,
  ABORTED: 499,
  OFFLINE: 503,
  PERMISSION: 500,
  INTERNAL: 500,
})

export class TopicBarError extends Error {
  constructor(code, message, details = undefined, options = undefined) {
    super(message, options)
    this.name = 'TopicBarError'
    this.code = code
    this.details = details
  }

  toJSON() {
    const out = { code: this.code, message: this.message }
    if (this.details !== undefined) out.details = this.details
    return out
  }
}

export function isTopicBarError(error) {
  return error instanceof TopicBarError
}

export function toErrorEnvelope(error) {
  if (error instanceof TopicBarError) return { ok: false, error: error.toJSON() }
  const code = typeof error?.code === 'string' && HTTP_STATUS_BY_CODE[error.code] ? error.code : 'INTERNAL'
  return { ok: false, error: { code, message: String(error?.message ?? error) } }
}

export function statusForCode(code) {
  return HTTP_STATUS_BY_CODE[code] ?? 500
}

export function assertInput(condition, message, details) {
  if (!condition) throw new TopicBarError('INVALID_INPUT', message, details)
}

export function wrapError(error, code = 'STORAGE_ERROR') {
  if (error instanceof TopicBarError) return error
  return new TopicBarError(code, String(error?.message ?? error), undefined, { cause: error })
}

export function ok(data) {
  return { ok: true, data }
}

export function fail(code, message, details) {
  return { ok: false, error: { code, message, ...(details === undefined ? {} : { details }) } }
}
