// AccountPort 接口契约。
export const ACCOUNT_PORT_METHODS = Object.freeze(['login', 'status', 'profile', 'works'])

export function isValidAccountAdapter(adapter) {
  if (!adapter || typeof adapter !== 'object' || !adapter.meta) return false
  return ACCOUNT_PORT_METHODS.every((k) => typeof adapter[k] === 'function')
}
