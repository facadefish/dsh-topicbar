// 平台冷却存储：时间规则来自 Domain，这里只负责读写冷却记录。
import { COOLDOWN_BASE_MIN, COOLDOWN_MAX_MIN, cooldownMinutes } from '../../domain/cooldown.js'

export { COOLDOWN_BASE_MIN, COOLDOWN_MAX_MIN, cooldownMinutes }

export function createCooldownStore({ repo, now = () => Date.now() } = {}) {
  const key = (platform) => `cooldown:${platform}`
  function get(platform) {
    const v = repo?.get?.(key(platform))
    return v && typeof v === 'object' ? v : null
  }
  function isCooling(platform) {
    const c = get(platform)
    return Boolean(c && Date.parse(c.until) > now())
  }
  function recordRateLimited(platform) {
    const old = get(platform)
    const level = (old?.level ?? 0) + 1
    const ms = cooldownMinutes(level) * 60 * 1000
    const rec = { platform, level, until: new Date(now() + ms).toISOString(), updatedAt: new Date(now()).toISOString() }
    repo?.set?.(key(platform), rec)
    return rec
  }
  function clear(platform) { repo?.delete?.(key(platform)) }
  function list() {
    const all = repo?.getAll?.() ?? {}
    return Object.entries(all)
      .filter(([k]) => k.startsWith('cooldown:'))
      .map(([, v]) => v)
      .filter((v) => v && typeof v === 'object' && Date.parse(v.until) > now())
  }
  return { get, isCooling, recordRateLimited, clear, list }
}
