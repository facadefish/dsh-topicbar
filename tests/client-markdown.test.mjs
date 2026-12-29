import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

// 客户端源码是单文件 ModuleLoader 模块；在 vm 里只取 __test 的纯函数做安全断言。
const source = readFileSync(fileURLToPath(new URL('../client/src/index.js', import.meta.url)), 'utf8')
const module = { exports: {} }
vm.runInNewContext(source, { module, exports: module.exports, require: () => ({}), console }, { filename: 'client/src/index.js' })
const { markdownTokens } = module.exports.__test

test('markdown: http(s) 链接抽成 anchor token', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(markdownTokens('看[说明](https://example.com/a)'))), [
    { type: 'text', text: '看' },
    { type: 'link', text: '说明', url: 'https://example.com/a' },
  ])
})

test('markdown: 原始 HTML 与 javascript: URL 只当纯文本，不生成链接', () => {
  const tokens = markdownTokens('<script>alert(1)</script> [x](javascript:alert(1))')
  assert.equal(tokens.some((t) => t.type === 'link'), false)
  assert.equal(tokens.map((t) => t.text || '').join(''), '<script>alert(1)</script> [x](javascript:alert(1))')
})
