// SourceAdapter 注册表：按 id 唯一，支持多 descriptor；有单测的静态清单。
import { isValidSourceAdapter } from '../ports/source-port.js'

export function createRegistry(adapters = []) {
  const items = []
  for (const a of adapters.flat ? adapters.flat(3) : adapters) {
    if (!isValidSourceAdapter(a)) throw new TypeError(`invalid source adapter: ${a?.meta?.id ?? a}`)
    if (items.some((x) => x.meta.id === a.meta.id)) throw new Error(`duplicate source id: ${a.meta.id}`)
    items.push(a)
  }
  return {
    list({ kind = null, platform = null } = {}) {
      return items.filter((a) => (!kind || a.meta.kind === kind) && (!platform || a.meta.platform === platform))
    },
    get(id) { return items.find((a) => a.meta.id === id) ?? null },
    all() { return [...items] },
    size: items.length,
  }
}

export function describeAdapters(registry) {
  return registry.all().map((a) => ({
    id: a.meta.id, platform: a.meta.platform, kind: a.meta.kind, name: a.meta.name,
    category: a.meta.category ?? null, auth: a.meta.auth, rateProfile: a.meta.rateProfile,
    capabilities: a.meta.capabilities ?? [],
  }))
}
