import test from 'node:test'
import assert from 'node:assert/strict'
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'
import { checkLayers } from '../scripts/check-layers.mjs'

function fixture(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-layers-'))
  for (const [rel, text] of Object.entries(files)) {
    const p = path.join(root, rel)
    fs.mkdirSync(path.dirname(p), { recursive: true })
    fs.writeFileSync(p, text)
  }
  return root
}

test('check-layers: 合法层内相对 import 通过', () => {
  const root = fixture({ 'lib/app/good.js': "import { x } from '../domain/model.js'\nexport const y = x\n" })
  assert.deepEqual(checkLayers(root), [])
  fs.rmSync(root, { recursive: true, force: true })
})

test('check-layers: 捕获 ../../ 越界相对 import（原 Windows 反斜杠规则漏检）', () => {
  const root = fixture({ 'lib/app/bad.js': "import { x } from '../../../outside.js'\n" })
  const v = checkLayers(root)
  assert.ok(v.some((s) => s.includes('越界相对 import')))
  fs.rmSync(root, { recursive: true, force: true })
})

test('check-layers: 捕获绝对路径/file URL 与其他插件路径', () => {
  const root = fixture({
    'lib/app/abs.js': "import x from 'C:/other/plugin.js'\n",
    'lib/app/url.js': "import x from 'file:///tmp/plugin.js'\n",
    'lib/app/other.js': "import x from 'dsh-other-plugin/lib/x.js'\n",
  })
  const v = checkLayers(root)
  assert.ok(v.some((s) => s.includes('禁止绝对路径 import')))
  assert.ok(v.some((s) => s.includes('引用其他插件路径')))
  fs.rmSync(root, { recursive: true, force: true })
})

test('check-layers: 捕获多行 import/re-export/副作用与 lib/app 跨层引用，放行 lib/app/accounts', () => {
  const root = fixture({
    'lib/app/ok.js': "import { dto } from './accounts/dto.js'\nexport { dto }\n",
    'lib/app/multiline.js': "import {\n  enqueue,\n  installRequestGuard,\n} from '../adapters/sources/login/shared.js'\n",
    'lib/app/reexport.js': "export { accountAdapters } from '../accounts/index.js'\n",
    'lib/app/sideeffect.js': "import '../config.js'\n",
    'lib/app/sideeffect-followed.js': "import '../infra/side.js'\nimport { ok } from '../domain/ok.js'\nexport const v = ok\n",
    'lib/app/browser.js': "import { x } from '../browser/runtime.js'\n",
  })
  const v = checkLayers(root)
  assert.ok(!v.some((s) => s.startsWith('lib/app/ok.js')), `lib/app/accounts should be allowed, got: ${v}`)
  assert.ok(v.some((s) => s.startsWith('lib/app/multiline.js')))
  assert.ok(v.some((s) => s.startsWith('lib/app/reexport.js')))
  assert.ok(v.some((s) => s.startsWith('lib/app/sideeffect.js')))
  assert.ok(v.some((s) => s.startsWith('lib/app/sideeffect-followed.js')), `side-effect import followed by normal import must be caught, got: ${v}`)
  assert.ok(v.some((s) => s.startsWith('lib/app/browser.js')))
  fs.rmSync(root, { recursive: true, force: true })
})
