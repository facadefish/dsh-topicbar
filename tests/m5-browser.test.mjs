import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { findBrowserExecutable, browserCandidates } from '../lib/browser/chrome-path.js'
import { createBrowserRuntime } from '../lib/browser/runtime.js'
import { killProcessTree, sleep, isPidAlive, commandLineMentionsPath } from '../lib/browser/process-utils.js'

function tmp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'tb-browser-'))
}

test('chrome-path: env override and candidate list are usable', () => {
  const dir = tmp()
  const exe = path.join(dir, 'my-chrome.exe')
  fs.writeFileSync(exe, '')
  const found = findBrowserExecutable({ env: { TOPICBAR_BROWSER: exe } })
  assert.equal(found?.path, path.normalize(exe))
  assert.equal(found?.kind, 'custom')
  const list = browserCandidates({ platform: 'win32', env: { TOPICBAR_BROWSER: exe } })
  assert.ok(list.length > 0)
  fs.rmSync(dir, { recursive: true, force: true })
})

test('process-utils: profile path matching requires a path boundary', () => {
  const root = path.join('C:', 'Users', 'tester', 'profiles')
  const xDir = path.join(root, 'x')
  const xhsDir = path.join(root, 'xiaohongshu')
  const xCmd = `"C:\\Chrome\\chrome.exe" --user-data-dir="${xDir}" --headless=new`
  const xhsCmd = `"C:\\Chrome\\chrome.exe" --user-data-dir="${xhsDir}" --headless=new`
  const rootCmd = `"C:\\Chrome\\chrome.exe" --user-data-dir="${root}" --headless=new`
  assert.equal(commandLineMentionsPath(xCmd, xDir), true)
  assert.equal(commandLineMentionsPath(xhsCmd, xDir), false)
  assert.equal(commandLineMentionsPath(xhsCmd, xhsDir), true)
  assert.equal(commandLineMentionsPath(rootCmd, root), true)
  assert.equal(commandLineMentionsPath(xCmd, xhsDir), false)
  // 路径结束在命令行末尾或后接空格/引号时也应命中
  assert.equal(commandLineMentionsPath(`chrome --user-data-dir=${xDir}`, xDir), true)
  assert.equal(commandLineMentionsPath(`chrome --user-data-dir=${xDir} --no-sandbox`, xDir), true)
})

test('browser runtime: no browser degrades explicitly; newSession refuses', async () => {
  const dir = tmp()
  const rt = createBrowserRuntime({ browserProfileDir: dir, findBrowser: () => null })
  assert.equal(rt.isAvailable(), false)
  assert.equal((await rt.ensureBrowser()).available, false)
  await assert.rejects(() => rt.newSession({ platform: 'bilibili' }), (e) => e.code === 'BROWSER_UNAVAILABLE')
  fs.rmSync(dir, { recursive: true, force: true })
})

class FakeRuntime {
  constructor({ spikeRoot }) {
    this.root = spikeRoot
    this.instances = new Map()
    this.calls = []
  }
  profileDir(platform) { return path.join(this.root, platform) }
  get(platform) { return this.instances.get(platform) || null }
  async launch({ platform, headless }) {
    this.calls.push(['launch', platform, headless])
    const inst = {
      platform, headless, pid: 123, profileDir: this.profileDir(platform), readyAt: Date.now(),
      client: { openPage: async () => ({ closeTarget: async () => {}, send: async () => ({ data: '' }), goto: async () => ({}), evaluate: async () => null, waitForFunction: async () => ({}), currentUrl: async () => 'https://example.test/' }) },
    }
    this.instances.set(platform, inst)
    return inst
  }
  async stop(platform) { this.calls.push(['stop', platform]); this.instances.delete(platform); return { stopped: true } }
  async stopAll() { return [] }
  async removeProfileDir() { return { removed: true } }
  async cleanupOrphanProcesses() { return { found: [], orphans: [], killed: [], residual: [] } }
}

test('browser runtime: per-platform profile dir and headless/headed mutual exclusion', async () => {
  const dir = tmp()
  const rt = createBrowserRuntime({ browserProfileDir: dir, findBrowser: () => ({ path: 'fake', kind: 'chrome', source: 'test' }), RuntimeClass: FakeRuntime })
  assert.equal(rt.profileDir('bilibili'), path.join(dir, 'bilibili'))
  const s1 = await rt.newSession({ platform: 'bilibili', headless: true })
  assert.equal(typeof s1.goto, 'function')
  await rt.newSession({ platform: 'bilibili', headless: true })
  assert.deepEqual(rt._runtime.calls, [['launch', 'bilibili', true]])
  await rt.newSession({ platform: 'bilibili', headless: false })
  assert.deepEqual(rt._runtime.calls.slice(1), [['stop', 'bilibili'], ['launch', 'bilibili', false]])
  fs.rmSync(dir, { recursive: true, force: true })
})

test('browser page session exposes the BrowserSession read-only contract', async () => {
  const dir = tmp()
  const rt = createBrowserRuntime({ browserProfileDir: dir, findBrowser: () => ({ path: 'fake', kind: 'chrome', source: 'test' }), RuntimeClass: FakeRuntime })
  const session = await rt.newSession({ platform: 'zhihu' })
  for (const name of ['goto', 'evaluate', 'text', 'html', 'click', 'waitFor', 'waitForFunction', 'currentUrl', 'screenshot', 'close']) assert.equal(typeof session[name], 'function')
  assert.equal(await session.currentUrl(), 'https://example.test/')
  await session.close()
  fs.rmSync(dir, { recursive: true, force: true })
})

test('createRuntime exposes browser runtime facade', async () => {
  const { createRuntime } = await import('../lib/index.js')
  const dir = tmp()
  const rt = createRuntime({ dataDir: dir })
  assert.equal(typeof rt.browser.ensureBrowser, 'function')
  assert.equal(typeof rt.browser.newSession, 'function')
  await rt.dispose()
  fs.rmSync(dir, { recursive: true, force: true })
})

test('browser runtime: platform id validation blocks traversal', async () => {
  const dir = tmp()
  const rt = createBrowserRuntime({ browserProfileDir: dir, findBrowser: () => null })
  for (const bad of ['../escape', 'a/b', 'A', 'bilibili/../x', '']) {
    assert.throws(() => rt.profileDir(bad), (e) => e.code === 'INVALID_INPUT')
  }
  await assert.rejects(() => rt.newSession({ platform: '../escape' }), (e) => e.code === 'INVALID_INPUT')
  assert.throws(() => rt.get('a/b'), (e) => e.code === 'INVALID_INPUT')
  fs.rmSync(dir, { recursive: true, force: true })
})

test('createRuntime dispose awaits browser stopAll and is idempotent', async () => {
  const { createRuntime } = await import('../lib/index.js')
  const dir = tmp()
  let stopAllCalls = 0
  class DisposableRuntime extends FakeRuntime {
    async stopAll() {
      stopAllCalls += 1
      await new Promise((resolve) => setTimeout(resolve, 10))
      return []
    }
  }
  const rt = createRuntime({ dataDir: dir }, {
    browserOptions: {
      RuntimeClass: DisposableRuntime,
      findBrowser: () => ({ path: 'fake', kind: 'chrome', source: 'test' }),
    },
  })
  await rt.dispose()
  assert.equal(stopAllCalls, 1)
  await rt.dispose()
  assert.equal(stopAllCalls, 1)
  fs.rmSync(dir, { recursive: true, force: true })
})

test('browser runtime: dead instance is stopped and relaunched', async () => {
  const dir = tmp()
  class DeadRuntime extends FakeRuntime {
    isAlive() { return false }
  }
  const rt = createBrowserRuntime({
    browserProfileDir: dir,
    findBrowser: () => ({ path: 'fake', kind: 'chrome', source: 'test' }),
    RuntimeClass: DeadRuntime,
  })
  await rt.newSession({ platform: 'bilibili' })
  await rt.newSession({ platform: 'bilibili' })
  assert.deepEqual(rt._runtime.calls.filter((c) => c[0] === 'launch').length, 2)
  assert.deepEqual(rt._runtime.calls.filter((c) => c[0] === 'stop').length, 1)
  fs.rmSync(dir, { recursive: true, force: true })
})

test('browser runtime: openPage failure restarts once then succeeds', async () => {
  const dir = tmp()
  class FailOnceRuntime extends FakeRuntime {
    constructor(options) {
      super(options)
      this.openCalls = 0
    }
    async launch(options) {
      const inst = await super.launch(options)
      const orig = inst.client.openPage
      inst.client.openPage = async () => {
        this.openCalls += 1
        if (this.openCalls === 1) throw new Error('CDP closed')
        return orig()
      }
      return inst
    }
  }
  const rt = createBrowserRuntime({
    browserProfileDir: dir,
    findBrowser: () => ({ path: 'fake', kind: 'chrome', source: 'test' }),
    RuntimeClass: FailOnceRuntime,
  })
  const session = await rt.newSession({ platform: 'zhihu' })
  assert.equal(rt._runtime.openCalls, 2)
  assert.equal(rt._runtime.calls.filter((c) => c[0] === 'launch').length, 2)
  await session.close()
  fs.rmSync(dir, { recursive: true, force: true })
})

const realBrowser = findBrowserExecutable()

test('browser runtime: real process crash, relaunch and logout profile removal', { skip: !realBrowser ? '未找到系统 Chrome/Edge' : false }, async () => {
  const dir = tmp()
  const rt = createBrowserRuntime({ browserProfileDir: dir, findBrowser: () => realBrowser })
  try {
    const s1 = await rt.newSession({ platform: 'bilibili', headless: true })
    const first = rt.get('bilibili')
    assert.ok(first?.pid > 0)
    assert.equal(await s1.currentUrl(), 'about:blank')

    // 另一个平台的目录和文件必须保持不动（退出登录只删目标平台）。
    const otherDir = rt.profileDir('zhihu')
    fs.mkdirSync(otherDir, { recursive: true })
    fs.writeFileSync(path.join(otherDir, 'keep.txt'), 'keep')

    // 模拟真实浏览器进程崩溃：杀掉整棵进程树，等运行时感知到实例死亡。
    await killProcessTree(first.pid)
    for (let i = 0; i < 60; i += 1) {
      if (!rt._runtime.isAlive(rt._runtime.get('bilibili'))) break
      await sleep(100)
    }
    assert.equal(rt._runtime.isAlive(rt._runtime.get('bilibili')), false)

    // 下一次 newSession 必须清理死实例并启动新进程，而不是复用坏连接。
    const s2 = await rt.newSession({ platform: 'bilibili', headless: true })
    const second = rt.get('bilibili')
    assert.ok(second?.pid > 0)
    assert.notEqual(second.pid, first.pid)
    assert.equal(await s2.currentUrl(), 'about:blank')

    // 退出登录：先停浏览器，再只删 bilibili 的 profile 目录。
    await rt.stop('bilibili')
    assert.equal(rt.get('bilibili'), null)
    await rt.removeProfileDir('bilibili')
    assert.equal(fs.existsSync(rt.profileDir('bilibili')), false)
    assert.equal(fs.readFileSync(path.join(otherDir, 'keep.txt'), 'utf8'), 'keep')
  } finally {
    await rt.stopAll().catch(() => {})
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('createRuntime dispose stops a real browser and closes the DB', { skip: !realBrowser ? '未找到系统 Chrome/Edge' : false }, async () => {
  const { createRuntime } = await import('../lib/index.js')
  const dir = tmp()
  const rt = createRuntime({ dataDir: dir })
  let pid = null
  try {
    await rt.browser.newSession({ platform: 'bilibili', headless: true })
    pid = rt.browser.get('bilibili')?.pid
    assert.ok(pid > 0)
    assert.equal(rt.browser.list().length, 1)
    await rt.dispose()
    assert.equal(rt.browser.list().length, 0)
    await sleep(200)
    assert.equal(isPidAlive(pid), false)
    assert.throws(() => rt.db.prepare('SELECT 1').get(), /database|closed/i)
  } finally {
    await rt.dispose().catch(() => {})
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
