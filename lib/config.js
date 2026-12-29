// TopicBar 配置：默认值 / 校验 / 数据目录（纯 Node 内置模块）。
import path from 'node:path'
import os from 'node:os'
import fs from 'node:fs'
import { secureDirectory } from './infra/fs-permissions.js'

export const CONFIG_DEFAULTS = Object.freeze({
  refreshIntervalMin: 30,
  maxConcurrency: 4,
  retentionDays: 0,
  locale: 'zh',
  newsnowUrl: '',
  rsshubUrl: '',
  invidiousInstance: 'https://yt.chocolatemoo53.com',
})

function defaultDataDir(env = process.env) {
  const home = env.DSH_HOME && env.DSH_HOME.trim() ? env.DSH_HOME : path.join(os.homedir(), '.dsh')
  return path.join(home, 'topicbar')
}

export class ConfigError extends Error {
  constructor(message) {
    super(message)
    this.name = 'ConfigError'
    this.code = 'INVALID_INPUT'
  }
}

/** 展开 `~` / `~/...` 为 home 目录。 */
export function expandHome(p, home = os.homedir()) {
  if (typeof p !== 'string') return p
  if (p === '~') return home
  if (p.startsWith('~/') || p.startsWith('~\\')) return path.join(home, p.slice(2))
  return p
}

/**
 * 归一化并校验插件配置。
 * @param {object} raw cordis.patch.yml 中 config 节点
 * @param {{env?: Record<string,string>, home?: string}} [options]
 */
export function normalizeConfig(raw = {}, options = {}) {
  const env = options.env ?? process.env
  const home = options.home ?? os.homedir()
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new ConfigError('config must be an object')
  }

  const dataDir = raw.dataDir === undefined || raw.dataDir === null || raw.dataDir === ''
    ? defaultDataDir(env)
    : expandHome(String(raw.dataDir), home)
  if (!path.isAbsolute(dataDir)) {
    throw new ConfigError('dataDir must be an absolute path')
  }

  const refreshIntervalMin = raw.refreshIntervalMin ?? CONFIG_DEFAULTS.refreshIntervalMin
  if (!Number.isInteger(refreshIntervalMin) || refreshIntervalMin < 0 || refreshIntervalMin > 1440) {
    throw new ConfigError('refreshIntervalMin must be an integer between 0 and 1440')
  }

  const maxConcurrency = raw.maxConcurrency ?? CONFIG_DEFAULTS.maxConcurrency
  if (!Number.isInteger(maxConcurrency) || maxConcurrency < 1 || maxConcurrency > 4) {
    throw new ConfigError('maxConcurrency must be an integer between 1 and 4')
  }

  const retentionDays = raw.retentionDays ?? CONFIG_DEFAULTS.retentionDays
  if (!Number.isInteger(retentionDays) || retentionDays < 0 || retentionDays > 3650) {
    throw new ConfigError('retentionDays must be an integer between 0 and 3650')
  }

  const locale = raw.locale ?? CONFIG_DEFAULTS.locale
  if (locale !== 'zh' && locale !== 'en') {
    throw new ConfigError('locale must be "zh" or "en"')
  }

  const browserProfileDir = raw.browserProfileDir === undefined || raw.browserProfileDir === null || raw.browserProfileDir === ''
    ? path.join(dataDir, 'browser')
    : expandHome(String(raw.browserProfileDir), home)
  if (!path.isAbsolute(browserProfileDir)) {
    throw new ConfigError('browserProfileDir must be an absolute path')
  }

  const newsnowUrl = raw.newsnowUrl ?? CONFIG_DEFAULTS.newsnowUrl
  if (typeof newsnowUrl !== 'string' || (newsnowUrl !== '' && !/^https?:\/\//i.test(newsnowUrl))) {
    throw new ConfigError('newsnowUrl must be an empty string or an http(s) URL')
  }
  const rsshubUrl = raw.rsshubUrl ?? CONFIG_DEFAULTS.rsshubUrl
  if (typeof rsshubUrl !== 'string' || (rsshubUrl !== '' && !/^https?:\/\//i.test(rsshubUrl))) {
    throw new ConfigError('rsshubUrl must be an empty string or an http(s) URL')
  }
  const invidiousInstance = raw.invidiousInstance ?? CONFIG_DEFAULTS.invidiousInstance
  if (typeof invidiousInstance !== 'string' || (invidiousInstance !== '' && !/^https?:\/\//i.test(invidiousInstance))) {
    throw new ConfigError('invidiousInstance must be an empty string or an http(s) URL')
  }

  return {
    dataDir,
    refreshIntervalMin,
    maxConcurrency,
    browserProfileDir,
    retentionDays,
    locale,
    newsnowUrl,
    rsshubUrl,
    invidiousInstance,
  }
}

/** 数据目录布局（ARCHITECTURE §5.1）。 */
export function getDataPaths(dataDir) {
  return {
    dataDir,
    dbPath: path.join(dataDir, 'topicbar.db'),
    filesDir: path.join(dataDir, 'files'),
    exportsDir: path.join(dataDir, 'exports'),
    backupsDir: path.join(dataDir, 'backups'),
    logsDir: path.join(dataDir, 'logs'),
    runtimeDir: path.join(dataDir, 'runtime'),
    browserDir: path.join(dataDir, 'browser'),
    migrationsDir: path.join(dataDir, 'migrations'),
  }
}

export function ensureDataDirs(dataDir) {
  const p = getDataPaths(dataDir)
  for (const key of ['dataDir', 'filesDir', 'exportsDir', 'backupsDir', 'logsDir', 'runtimeDir', 'browserDir']) {
    fs.mkdirSync(p[key], { recursive: true })
  }
  // 数据目录一旦建立就收紧到当前用户，避免 DB/素材/日志被同机其他用户读取。
  secureDirectory(p.dataDir)
  return p
}

/** 运行期用户可写设置（D-11）；profile 级配置只读，只能改 cordis.patch.yml。 */
// 运行期用户设置（存 settings 表，经 API 热生效）；profile 级配置仍由 normalizeConfig 只读管理。
export const RUNTIME_SETTING_DEFAULTS = Object.freeze({
  uiPrefs: {},
  rateLimitProfile: 'standard',
  disabledSources: [],
  autoSync: false,
})
export const SETTINGS_KEYS = Object.freeze(Object.keys(RUNTIME_SETTING_DEFAULTS))
