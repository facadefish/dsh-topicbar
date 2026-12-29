// SourcePort 接口契约（结构校验；无运行时 I/O）。
export const SOURCE_PORT_METHODS = Object.freeze(['hot', 'search', 'read'])

export function isValidSourceAdapter(adapter) {
  if (!adapter || typeof adapter !== 'object' || !adapter.meta) return false
  const m = adapter.meta
  if (typeof m.id !== 'string' || !m.id.includes('.')) return false
  if (typeof m.platform !== 'string' || typeof m.kind !== 'string' || typeof m.name !== 'string') return false
  return SOURCE_PORT_METHODS.some((k) => typeof adapter[k] === 'function')
}

export function assertSourceAdapter(adapter) {
  if (!isValidSourceAdapter(adapter)) throw new TypeError('invalid SourceAdapter: meta and at least one of hot/search/read required')
  if (!['hot', 'search', 'read'].includes(adapter.meta.kind)) throw new TypeError('invalid source kind')
  return adapter
}
