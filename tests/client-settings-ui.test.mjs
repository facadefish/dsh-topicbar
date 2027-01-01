import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const source = readFileSync(fileURLToPath(new URL('../client/src/index.js', import.meta.url)), 'utf8')

function createHarness(fetchImpl) {
  const writes = []
  const cleanups = []
  let hookIndex = 0
  let hookValues = []
  let unmounted = false
  let tree = null

  const React = {
    createElement(type, props, ...children) {
      const merged = Object.assign({}, props || {})
      merged.children = children.length <= 1 ? children[0] : children
      return { type, props: merged }
    },
    useState(initial) {
      const index = hookIndex++
      if (!(index in hookValues)) hookValues[index] = typeof initial === 'function' ? initial() : initial
      const set = (updater) => {
        const next = typeof updater === 'function' ? updater(hookValues[index]) : updater
        hookValues[index] = next
        writes.push({ index, unmounted })
      }
      return [hookValues[index], set]
    },
    useRef(initial) {
      const index = hookIndex++
      if (!(index in hookValues)) hookValues[index] = { current: initial }
      return hookValues[index]
    },
    useCallback(fn) {
      return fn
    },
    useEffect(fn) {
      hookIndex += 1
      const cleanup = fn()
      if (typeof cleanup === 'function') cleanups.push(cleanup)
    },
  }

  const module = { exports: {} }
  const context = {
    module,
    exports: module.exports,
    require: (name) => (name === 'react' ? React : {}),
    console,
    fetch: fetchImpl,
    AbortController,
    setInterval: () => 0,
    clearInterval: () => {},
  }
  vm.runInNewContext(source, context, { filename: 'client/src/index.js' })

  function render() {
    hookIndex = 0
    cleanups.length = 0
    tree = module.exports.__test.SettingsPage({ t: (key) => key })
    return tree
  }

  function find(node, predicate) {
    if (!node || typeof node !== 'object') return null
    if (predicate(node)) return node
    const children = node.props && node.props.children
    if (Array.isArray(children)) {
      for (const child of children) {
        const found = find(child, predicate)
        if (found) return found
      }
    } else {
      return find(children, predicate)
    }
    return null
  }

  return {
    render,
    find,
    unmount() {
      unmounted = true
      for (const cleanup of cleanups.slice()) cleanup()
      cleanups.length = 0
    },
    writes,
    wait: () => new Promise((resolve) => setImmediate(resolve)),
  }
}

function payloadFor(url) {
  if (url.includes('/settings')) return { rateLimitProfile: 'standard', autoSync: false, disabledSources: [], retentionDays: 7 }
  if (url.includes('/diagnostics')) return { sources: [], recentRuns: [], recentErrors: [], cooldowns: [], logs: { files: [] }, db: { sizeBytes: 1, schemaVersion: 4 }, files: { count: 0 }, dataDir: 'x', version: '1', uptimeSec: 1 }
  if (url.includes('/backups')) return { items: [] }
  if (url.includes('/accounts')) return { items: [] }
  if (url.includes('/events')) return { items: [] }
  if (url.includes('/capabilities')) return { sources: [], platforms: [] }
  return {}
}

test('client settings: 刷新只发一批带 signal 请求，卸载后不再写状态', async () => {
  const requests = []
  let hang = false
  const harness = createHarness((url, init) => {
    requests.push({ url, signal: init && init.signal })
    if (hang) {
      return new Promise((resolve, reject) => {
        const signal = init && init.signal
        if (!signal) return
        if (signal.aborted) {
          const error = new Error('aborted')
          error.name = 'AbortError'
          reject(error)
          return
        }
        signal.addEventListener('abort', () => {
          const error = new Error('aborted')
          error.name = 'AbortError'
          reject(error)
        })
      })
    }
    return Promise.resolve({
      status: 200,
      json: async () => ({ ok: true, data: payloadFor(url) }),
    })
  })

  const tree = harness.render()
  await harness.wait()
  const refresh = harness.find(tree, (node) => node.type === 'button' && node.props.children === 'settings.refresh')
  assert.ok(refresh, 'refresh button should render')
  assert.equal(requests.length, 7, 'initial load should fetch seven settings endpoints')
  assert.equal(harness.writes.some((w) => w.unmounted), false)

  requests.length = 0
  hang = true
  const pending = refresh.props.onClick()
  await harness.wait()
  assert.equal(requests.length, 7, 'manual refresh must not double-load')
  assert.ok(requests.every((request) => request.signal instanceof AbortSignal), 'every refresh request must carry a signal')

  harness.unmount()
  await pending
  await harness.wait()
  assert.equal(harness.writes.filter((w) => w.unmounted).length, 0, 'unmount must not write component state')
})
