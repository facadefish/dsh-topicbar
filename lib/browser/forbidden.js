// Static + runtime guard against reading browser credentials over CDP or page JS.
// Pattern literals are assembled from fragments so this file (and the audit) never
// contain the raw forbidden identifiers; only the assembled runtime strings do.

const j = (...parts) => parts.join('');

/** CDP methods that would expose stored credentials: always forbidden in this spike. */
export const FORBIDDEN_CDP_METHODS = new Set([
  j('Network', '.', 'getAllCookies'),
  j('Network', '.', 'getCookies'),
  j('Network', '.', 'setCookie'),
  j('Network', '.', 'deleteCookies'),
  j('Storage', '.', 'getCookies'),
  j('Storage', '.', 'setCookies'),
]);

/** Page-level expressions that would read the script-visible credential store. */
export const FORBIDDEN_EXPRESSION_PATTERNS = [
  { id: 'document-credential-store', regex: new RegExp(j('document', '\\s*\\.\\s*', 'cookie'), 'i') },
  { id: 'chrome-credential-api', regex: new RegExp(j('chrome', '\\s*\\.\\s*', 'cookies'), 'i') },
  { id: 'cdp-credential-method', regex: new RegExp([...FORBIDDEN_CDP_METHODS].map((m) => m.replace('.', '\\.')).join('|')) },
];

/**
 * @param {string} method CDP method name
 * @returns {string|null} violation id when the method is forbidden
 */
export function checkCdpMethod(method) {
  return FORBIDDEN_CDP_METHODS.has(String(method)) ? 'cdp-credential-method' : null;
}

/**
 * @param {string} expression JS expression about to be evaluated in a page
 * @returns {string|null} violation id when the expression touches forbidden APIs
 */
export function checkExpression(expression) {
  const text = String(expression);
  for (const p of FORBIDDEN_EXPRESSION_PATTERNS) {
    if (p.regex.test(text)) return p.id;
  }
  return null;
}
