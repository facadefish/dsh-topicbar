import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const source = readFileSync(fileURLToPath(new URL('../client/src/index.js', import.meta.url)), 'utf8')

function loadClient(fetchImpl) {
  const module = { exports: {} }
  const context = {
    module,
    exports: module.exports,
    require: () => ({}),
    console,
    fetch: fetchImpl,
    AbortController,
  }
  vm.runInNewContext(source, context, { filename: 'client/src/index.js' })
  return module.exports.__test
}

test('client api: 信号透传给 fetch，中止后以 AbortError 结束', async () => {
  let captured = null
  const { tbApi } = loadClient((url, init) => {
    captured = { url, init }
    return new Promise((resolve, reject) => {
      init.signal.addEventListener('abort', () => {
        const error = new Error('aborted')
        error.name = 'AbortError'
        reject(error)
      })
    })
  })
  const controller = new AbortController()
  const request = tbApi('/accounts?role=my', { signal: controller.signal })
  await Promise.resolve()
  controller.abort()
  await assert.rejects(request, (error) => error.name === 'AbortError')
  assert.equal(captured.url, '/topicbar/api/accounts?role=my')
  assert.equal(captured.init.signal, controller.signal)
})

test('client api: 后端 error 转为带 code 的 Error', async () => {
  const { tbApi } = loadClient(async () => ({
    status: 400,
    json: async () => ({ ok: false, error: { code: 'NOT_LOGGED_IN', message: '需要登录' } }),
  }))
  await assert.rejects(
    () => tbApi('/account-sessions/weibo/status'),
    (error) => error.code === 'NOT_LOGGED_IN' && error.message === '需要登录',
  )
})

test('client error text: 错误码映射为可操作提示并保留服务端细节', () => {
  const { tbErrorText } = loadClient(async () => { throw new Error('unused') })
  const t = (key) => 'T:' + key
  assert.equal(
    tbErrorText(t, { code: 'BROWSER_UNAVAILABLE', message: '' }),
    '[BROWSER_UNAVAILABLE] T:accounts.noBrowser',
  )
  assert.equal(
    tbErrorText(t, { code: 'NOT_LOGGED_IN', message: '登录已失效' }, 'accounts.actionError'),
    'T:accounts.actionError[NOT_LOGGED_IN] T:errors.notLoggedIn · 登录已失效',
  )
  assert.equal(
    tbErrorText(t, { code: 'UNKNOWN_NEW_CODE', message: '新错误' }),
    '[UNKNOWN_NEW_CODE] 新错误',
  )
})

test('client source: 账号/对标请求取消、轮询失败停止与隐藏暂停', () => {
  assert.match(source, /const loadGate = React\.useRef\(null\)/)
  assert.match(source, /loadGate\.current = tbCreateRequestGate\(\)/)
  assert.match(source, /const request = loadGate\.current\.begin\(\)/)
  assert.match(source, /if \(!alive\.current \|\| !request\.isCurrent\(\)\) return/)
  assert.match(source, /if \(alive\.current && request\.isCurrent\(\)\)/)
  assert.match(source, /const controller = new AbortController\(\)/)
  assert.match(source, /signal: controller\.signal/)
  assert.match(source, /document\.hidden/)
  assert.match(source, /if \(status\.state === 'failed'\)/)
  assert.match(source, /if \(!status\.running && !status\.windowOpen\)/)
  assert.match(source, /pollControllers\.current\.get\(platform\)/)
  assert.match(source, /limit=20/)
  assert.match(source, /snapshots\?limit=20/)
  assert.match(source, /result\.benchmark\.worksCount/)
  assert.ok(!source.includes('limit=50'), '作品列表应使用后端支持的默认上限')
  assert.ok(!source.includes('body: { limit: 30 }'), '刷新接口不应请求超过上限的作品数')
})

test('client request gate: 延迟列表请求被刷新全部接管后失效', () => {
  const { tbCreateRequestGate } = loadClient(async () => { throw new Error('unused') })
  const gate = tbCreateRequestGate()
  const list = gate.begin()
  const refresh = gate.begin()
  assert.equal(list.signal.aborted, true, '在途列表请求必须被中止')
  assert.equal(list.isCurrent(), false, '旧列表响应不得落地')
  assert.equal(refresh.isCurrent(), true, '刷新全部成为最新请求')
  gate.cancel()
  assert.equal(refresh.signal.aborted, true)
  assert.equal(refresh.isCurrent(), false)
})

test('client request gate: 刷新全部被后续列表加载接管后失效', () => {
  const { tbCreateRequestGate } = loadClient(async () => { throw new Error('unused') })
  const gate = tbCreateRequestGate()
  const refresh = gate.begin()
  const load = gate.begin()
  assert.equal(refresh.signal.aborted, true, '刷新全部请求必须被中止')
  assert.equal(refresh.isCurrent(), false, '早先刷新全部响应不得覆盖后续加载')
  assert.equal(load.isCurrent(), true)
})
