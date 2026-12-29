// 运行期用户设置默认值与白名单（纯领域常量；profile 级配置由 lib/config.js 管理）。
export const RUNTIME_SETTING_DEFAULTS = Object.freeze({
  uiPrefs: {},
  rateLimitProfile: 'standard',
  disabledSources: [],
  autoSync: false,
})

export const SETTINGS_KEYS = Object.freeze(Object.keys(RUNTIME_SETTING_DEFAULTS))
