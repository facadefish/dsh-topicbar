// 平台冷却：连续 RATE_LIMITED 触发后 30→60→120→240→360 分钟（上限 360）。
// 纯规则放在 Domain，供应用服务与基础设施共同使用。
export const COOLDOWN_BASE_MIN = 30
export const COOLDOWN_MAX_MIN = 360

export function cooldownMinutes(level) {
  return Math.min(COOLDOWN_MAX_MIN, COOLDOWN_BASE_MIN * 2 ** Math.max(0, Number(level) - 1))
}
