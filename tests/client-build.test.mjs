import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { VERSION } from '../lib/version.js'

const root = path.resolve(import.meta.dirname, '..')

test('client dist: DSH ModuleLoader 单文件产物存在且结构完整', () => {
  const p = path.join(root, 'client/dist/client.js')
  assert.ok(fs.existsSync(p))
  const text = fs.readFileSync(p, 'utf8')
  assert.match(text, /window\.__ModuleLoader__\.load\(/)
  assert.match(text, /id: 'dsh-topicbar'/)
  assert.match(text, /factory: \(require\) =>/)
  assert.match(text, /exports\.inject\s*=\s*\[.*'slots'.*'locale'/)
})

test('client source: 使用 sidebar.panellist 与 main 槽，无 JSX', () => {
  const src = fs.readFileSync(path.join(root, 'client/src/index.js'), 'utf8')
  assert.match(src, /sidebar\.panellist/)
  assert.match(src, /React\.createElement/)
  assert.ok(!src.includes('<div'))
})

test('client source: 登录态搜索/阅读在 NOT_LOGGED_IN 时提供登录引导链接', () => {
  const src = fs.readFileSync(path.join(root, 'client/src/index.js'), 'utf8')
  assert.match(src, /search\.loginLink/)
  assert.match(src, /s\.error\?\.code === 'NOT_LOGGED_IN'/)
  assert.match(src, /state\.error\.code === 'NOT_LOGGED_IN'/)
  assert.match(src, /details\?\.loginUrl/)
  assert.match(src, /tb-login-link/)
})

test('client source: 窄屏布局与模态焦点圈定回归', () => {
  const src = fs.readFileSync(path.join(root, 'client/src/index.js'), 'utf8')
  assert.match(src, /@media \(max-width: 600px\)/)
  assert.match(src, /\.tb-topbar \{ flex-wrap:wrap;/)
  assert.match(src, /\.tb-search \{ order:3; flex:1 1 100%;[^}]*min-width:0;/)
  assert.match(src, /function useDialogFocus\(active, onClose\)/)
  assert.match(src, /dialog\.querySelectorAll\('a\[href\], button:not\(\[disabled\]\)/)
  assert.match(src, /e\.key !== 'Tab'/)
  assert.match(src, /previous\.focus\(\)/)
  assert.match(src, /ref: dialogRef/)
  assert.match(src, /ref: detailRef/)
  assert.ok(!/autoFocus: true/.test(src))
})

test('package.json: 插件声明完整', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
  assert.equal(pkg.name, 'dsh-topicbar')
  assert.equal(pkg.dsh.client.platform, 'web')
  assert.deepEqual(pkg.dsh.client.inject, [])
  assert.equal(pkg.engines.dsh, '>=0.3.0-rc.5 <0.5.0-0')
  assert.equal(pkg.dsh.engines.dsh, '>=0.3.0-rc.5 <0.5.0-0')
  assert.match(pkg.version, /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/)
  assert.equal(VERSION, pkg.version)
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(pkg.exports['./client'], './client/dist/client.js')
})

test('locale: DSH meta 契约与 detail 指向存在', () => {
  for (const name of ['zh', 'en']) {
    const loc = JSON.parse(fs.readFileSync(path.join(root, 'locale', `${name}.json`), 'utf8'))
    assert.ok(loc.meta && typeof loc.meta.title === 'string' && loc.meta.title.length > 0)
    assert.equal(typeof loc.meta.description, 'string')
    assert.equal(loc.meta.detail, 'docs/DETAIL.md')
    assert.ok(fs.existsSync(path.join(root, loc.meta.detail)))
  }
})
