// M5.1 浏览器运行时（BrowserPort 的默认实现）。
// 复用 S3 spike 的零依赖 CDP/进程树实现；按 platform 管理，一平台一 profile，
// 同一 platform 的有头/无头实例互斥（先 stop 再 launch）。
import path from 'node:path'
import fs from 'node:fs'
import { BrowserRuntime, assertPlatformId } from './browser-runtime.js'
import { findBrowserExecutable } from './chrome-path.js'
import { createPageSession } from './page.js'
import { TopicBarError } from '../domain/errors.js'
import { secureDirectory } from '../infra/fs-permissions.js'

export function createBrowserRuntime({ config, browserProfileDir, logger = () => {}, findBrowser = findBrowserExecutable, RuntimeClass = BrowserRuntime, lookup = undefined } = {}) {
  const rootDir = path.resolve(browserProfileDir ?? config?.browserProfileDir ?? path.join(process.cwd(), '.topicbar-browser'))
  // 登录态 profile 可能被配置到 dataDir 之外，也必须独立收紧到当前用户。
  fs.mkdirSync(rootDir, { recursive: true })
  secureDirectory(rootDir)
  const runtime = new RuntimeClass({ spikeRoot: rootDir, browser: null, logger, lookup })
  // BrowserRuntime 原本用 <root>/.profiles/<platform>；主产品契约是 <browserProfileDir>/<platform>。
  runtime.spikeRoot = rootDir
  runtime.profilesRoot = rootDir

  let browser = null
  let detected = false

  function discover() {
    if (!detected) {
      detected = true
      browser = findBrowser()
      if (browser) runtime.browser = browser
    }
    return browser
  }

  function unavailable(message = '未找到系统 Chrome/Edge，登录态能力不可用（公开能力不受影响）') {
    return new TopicBarError('BROWSER_UNAVAILABLE', message, { browserProfileDir: rootDir })
  }

  return {
    name: 'browser-runtime',
    profileDir(platform) { return runtime.profileDir(platform) },
    isAvailable() { return Boolean(discover()) },
    get browser() { return discover() },
    async ensureBrowser() {
      const found = discover()
      if (!found) return { available: false, code: 'BROWSER_UNAVAILABLE', message: '未找到系统 Chrome/Edge' }
      return { available: true, path: found.path, kind: found.kind, source: found.source }
    },
    async newSession({ platform, headless = true, timeoutMs = 30000 } = {}) {
      assertPlatformId(platform)
      if (!discover()) throw unavailable()
      const alive = (inst) => (typeof runtime.isAlive === 'function' ? runtime.isAlive(inst) : true)
      // 首次 openPage 失败（例如 CDP 在两次操作间崩溃）时强制清理并重建一次；
      // 旧进程/旧连接绝不复用，避免“实例还在但已经不可用”。
      for (let attempt = 0; attempt < 2; attempt += 1) {
        let inst = runtime.get(platform)
        if (inst && !alive(inst)) {
          await runtime.stop(platform).catch(() => {})
          inst = null
        }
        if (inst && Boolean(inst.headless) !== Boolean(headless)) {
          await runtime.stop(platform)
          inst = null
        }
        if (!inst) {
          try {
            inst = await runtime.launch({ platform, headless, startupTimeoutMs: timeoutMs })
          } catch (error) {
            if (error?.code === 'PROFILE_IN_USE') throw new TopicBarError('BROWSER_PROFILE_IN_USE', error.message, { platform, pids: error.pids })
            throw new TopicBarError('BROWSER_UNAVAILABLE', String(error?.message ?? error), { platform, code: error?.code })
          }
        }
        try {
          const page = await inst.client.openPage()
          const session = createPageSession(page, { platform })
          session.instance = inst
          return session
        } catch (error) {
          await runtime.stop(platform).catch(() => {})
          if (attempt === 0) continue
          throw new TopicBarError('BROWSER_UNAVAILABLE', `浏览器会话创建失败：${String(error?.message ?? error)}`, { platform, code: error?.code })
        }
      }
      throw unavailable()
    },
    get(platform) {
      assertPlatformId(platform)
      const inst = runtime.get(platform)
      return inst ? { platform, headless: inst.headless, pid: inst.pid, profileDir: inst.profileDir, readyAt: inst.readyAt } : null
    },
    list() {
      return [...runtime.instances.values()].map((i) => ({ platform: i.platform, headless: i.headless, pid: i.pid }))
    },
    async stop(platform) { return runtime.stop(platform) },
    async stopAll() { return runtime.stopAll() },
    async removeProfileDir(platform) { assertPlatformId(platform); return runtime.removeProfileDir(platform) },
    async cleanupOrphanProcesses() { return runtime.cleanupOrphanProcesses() },
    _runtime: runtime,
  }
}
