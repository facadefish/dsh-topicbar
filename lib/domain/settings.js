// 运行期用户设置默认值与白名单（纯领域常量；profile 级配置由 lib/config.js 管理）。
// domainSearch 为公开设置（仅 {dailyBudget}，1–200 整数）；domainSearchBudget 为内部计数键，
// 由 lib/app/domain-service.js 经 settings 仓储直接读写，不进入 SETTINGS_KEYS / settings.set 白名单。
import { TopicBarError } from './errors.js'

export const RUNTIME_SETTING_DEFAULTS = Object.freeze({
  uiPrefs: {},
  rateLimitProfile: 'standard',
  disabledSources: [],
  autoSync: false,
  domainSearch: { dailyBudget: 60 },
})

// 与 RUNTIME_SETTING_DEFAULTS 同一对象（设计 5.2/5.6 命名）。
export const DEFAULT_SETTINGS = RUNTIME_SETTING_DEFAULTS

export const SETTINGS_KEYS = Object.freeze(Object.keys(RUNTIME_SETTING_DEFAULTS))

export const INTERNAL_SETTING_KEYS = Object.freeze(['domainSearchBudget'])

export const RATE_LIMIT_PROFILES = Object.freeze(['conservative', 'standard', 'loose'])

export const DOMAIN_SEARCH_BUDGET_MIN = 1
export const DOMAIN_SEARCH_BUDGET_MAX = 200
export const DOMAIN_SEARCH_BUDGET_DEFAULT = 60

function invalid(message) {
  throw new TopicBarError('INVALID_INPUT', message)
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/**
 * 校验 settings 补丁（纯函数，不写库）。
 * - 顶层只允许 SETTINGS_KEYS（domainSearchBudget 等内部键一律拒绝）；
 * - uiPrefs 必须是对象；rateLimitProfile ∈ conservative|standard|loose；autoSync 为布尔；
 *   disabledSources 为非空去重字符串数组（≤200）；
 * - domainSearch 仅接受 { dailyBudget }，dailyBudget 为 1–200 整数；出现其它键（如 budget）
 *   或额外键时整包抛 INVALID_INPUT。
 * 返回规范化后的新对象（不修改入参）。
 */
export function validateSettingsPatch(patch) {
  if (!isPlainObject(patch)) invalid('settings patch must be an object')
  const keys = Object.keys(patch)
  const unknown = keys.filter((k) => !SETTINGS_KEYS.includes(k))
  if (unknown.length) invalid(`unknown setting: ${unknown.join(', ')}`)
  const normalized = { ...patch }
  if (patch.uiPrefs !== undefined && !isPlainObject(patch.uiPrefs)) {
    invalid('uiPrefs must be an object')
  }
  if (patch.rateLimitProfile !== undefined && !RATE_LIMIT_PROFILES.includes(patch.rateLimitProfile)) {
    invalid('rateLimitProfile must be conservative, standard or loose')
  }
  if (patch.autoSync !== undefined && typeof patch.autoSync !== 'boolean') {
    invalid('autoSync must be a boolean')
  }
  if (patch.disabledSources !== undefined) {
    if (!Array.isArray(patch.disabledSources) || patch.disabledSources.some((v) => typeof v !== 'string' || !v.trim())) {
      invalid('disabledSources must be an array of source ids')
    }
    const unique = [...new Set(patch.disabledSources.map((v) => v.trim()))]
    if (unique.length > 200) invalid('disabledSources has too many entries')
    if (patch.disabledSources.length !== unique.length) invalid('disabledSources contains duplicates')
    normalized.disabledSources = unique
  }
  if (patch.domainSearch !== undefined) {
    if (!isPlainObject(patch.domainSearch)) invalid('domainSearch must be an object')
    const dsKeys = Object.keys(patch.domainSearch)
    const extra = dsKeys.filter((k) => k !== 'dailyBudget')
    if (extra.length) invalid(`unknown domainSearch field: ${extra.join(', ')}`)
    const { dailyBudget } = patch.domainSearch
    if (typeof dailyBudget !== 'number' || !Number.isInteger(dailyBudget)) {
      invalid('domainSearch.dailyBudget must be an integer')
    }
    if (dailyBudget < DOMAIN_SEARCH_BUDGET_MIN || dailyBudget > DOMAIN_SEARCH_BUDGET_MAX) {
      invalid(`domainSearch.dailyBudget must be between ${DOMAIN_SEARCH_BUDGET_MIN} and ${DOMAIN_SEARCH_BUDGET_MAX}`)
    }
    normalized.domainSearch = { dailyBudget }
  }
  return normalized
}

/** 读取有效 domainSearch 配置（缺省/异常回退默认 {dailyBudget:60}）。 */
export function domainSearchBudgetOf(settings) {
  const raw = settings?.domainSearch
  const n = raw?.dailyBudget
  if (Number.isInteger(n) && n >= DOMAIN_SEARCH_BUDGET_MIN && n <= DOMAIN_SEARCH_BUDGET_MAX) {
    return { dailyBudget: n }
  }
  return { dailyBudget: DOMAIN_SEARCH_BUDGET_DEFAULT }
}
