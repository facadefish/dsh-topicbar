// 日志/诊断脱敏：纯函数，供 logger 与 app 诊断共用，避免应用层依赖 infra。
const SENSITIVE_KEY = /^(authorization|proxy-authorization|cookie|set-cookie|xsec_token|token|access_token|refresh_token|id_token|auth|api_key|apikey|key|session|sessionid|password|passwd|secret|x-api-key|x-auth-token)$/i
const TOKEN_QUERY = /([?&](?:token|cookie|auth|key|session|xsec_token|access_token|refresh_token|id_token|password|passwd|secret)=)([^&#\s"'<>]*)/gi
const BEARER = /(Bearer\s+)[A-Za-z0-9._~+\/-]+=*/gi
// 整个 Cookie/Set-Cookie/Authorization 头值都要脱敏；不能只遮第一个键值对。
const HEADER = /(?<![\w-])((?:cookie|set-cookie|authorization|proxy-authorization|x-api-key|x-auth-token)\s*:\s*)[^\r\n]+/gi
const JSON_HEADER = /(["']?(?:cookie|set-cookie|authorization|proxy-authorization|x-api-key|x-auth-token)["']?\s*:\s*["'])([^"'\r\n]*)/gi
const ASSIGN = /((?:^|[\s{"',;])(?:token|cookie|auth|key|session|xsec_token|access_token|refresh_token|id_token|password|passwd|secret)\s*[:=]\s*["']?)([^"'&\s,;}]+)/gi

function redactText(value) {
  let s = String(value ?? '')
  s = s.replace(HEADER, '$1***').replace(JSON_HEADER, '$1***')
  s = s.replace(TOKEN_QUERY, '$1***').replace(BEARER, '$1***')
  s = s.replace(/(https?:\/\/[^\s"'<>]+)/g, (url) => {
    const cut = url.match(/[),.;\]]+$/)?.[0] ?? ''
    const base = cut ? url.slice(0, -cut.length) : url
    try {
      const u = new URL(base)
      for (const key of [...u.searchParams.keys()]) {
        if (SENSITIVE_KEY.test(key)) u.searchParams.set(key, '***')
      }
      return u.toString() + cut
    } catch { return url }
  })
  return s.replace(ASSIGN, '$1***')
}

function redactValue(value, depth = 0) {
  if (depth > 6) return '***'
  if (value === null || value === undefined) return value
  if (typeof value === 'string') return redactText(value)
  if (Array.isArray(value)) return value.map((v) => redactValue(v, depth + 1))
  if (typeof value === 'object') {
    const out = {}
    for (const [k, v] of Object.entries(value)) out[k] = SENSITIVE_KEY.test(k) ? '***' : redactValue(v, depth + 1)
    return out
  }
  return value
}

export function sanitizeLogText(text) {
  return redactText(text)
}

export function redactLogMeta(meta) {
  return redactValue(meta)
}
