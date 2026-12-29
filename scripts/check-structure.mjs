#!/usr/bin/env node
// 结构门禁：插件清单字段、依赖、写操作与凭据禁止项。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const problems = []
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))

// 1) 依赖：运行时零第三方依赖
if (pkg.dependencies && Object.keys(pkg.dependencies).length) problems.push('dependencies 必须为空（零依赖）')
if (pkg.devDependencies && Object.keys(pkg.devDependencies).length) problems.push('devDependencies 必须为空（零依赖）')

// 2) 清单字段
if (pkg.name !== 'dsh-topicbar') problems.push('name 必须是 dsh-topicbar')
if (!pkg.dsh?.client?.platform) problems.push('缺少 dsh.client.platform')
if (pkg.dsh?.client?.platform !== 'web') problems.push('dsh.client.platform 必须是 web')
if (!Array.isArray(pkg.dsh?.client?.inject) || pkg.dsh.client.inject.length !== 0) problems.push('dsh.client.inject 必须是 []（包依赖声明；运行时注入在 factory 的 inject）')
if (!pkg.engines?.dsh) problems.push('缺少顶层 engines.dsh')
if (!pkg.dsh?.bundle?.patch) problems.push('缺少 dsh.bundle.patch')
for (const f of ['index.js', 'cordis.patch.yml', 'icon.svg', 'client/dist/client.js', 'locale/zh.json', 'locale/en.json', 'docs/DETAIL.md', 'lib/index.js']) {
  if (!fs.existsSync(path.join(root, f))) problems.push(`缺少必需文件 ${f}`)
}
if (pkg.exports?.['./client'] !== './client/dist/client.js') problems.push('exports[./client] 必须指向 client/dist/client.js')

// 2b) locale 必须是 DSH 的 meta 结构
for (const name of ['zh', 'en']) {
  const loc = JSON.parse(fs.readFileSync(path.join(root, 'locale', `${name}.json`), 'utf8'))
  if (!loc.meta || typeof loc.meta.title !== 'string' || !loc.meta.title) problems.push(`locale/${name}.json 缺 meta.title`)
  if (typeof loc.meta?.description !== 'string') problems.push(`locale/${name}.json 缺 meta.description`)
  if (loc.meta?.detail !== 'docs/DETAIL.md') problems.push(`locale/${name}.json 的 meta.detail 必须是 docs/DETAIL.md`)
  if (loc.name || loc.description) problems.push(`locale/${name}.json 残留顶层 name/description（必须是 meta 结构）`)
}
// 3) 凭据 / 写操作静态扫描（只扫代码，不扫 docs）
function walk(dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name)
    if (ent.isDirectory()) walk(p, out)
    else if (['.js', '.mjs'].includes(path.extname(ent.name))) out.push(p)
  }
  return out
}
const codeFiles = [...walk(path.join(root, 'lib')), ...walk(path.join(root, 'scripts')), path.join(root, 'index.js'), path.join(root, 'client/src/index.js')]
  .filter(fs.existsSync).filter((f) => path.resolve(f) !== path.resolve(fileURLToPath(import.meta.url)))

const cookieMethods = /Network\.(?:getAllCookies|getCookies)|Storage\.getCookies/
const writeVerbs = /\b(?:publishPost|deletePost|createComment|sendMessage|followUser|likePost|unlikePost)\b/i
for (const f of codeFiles) {
  const rel = path.relative(root, f)
  const text = fs.readFileSync(f, 'utf8')
  if (cookieMethods.test(text)) problems.push(`${rel}: 出现禁止的 Cookie 读取 CDP 方法`)
  if (writeVerbs.test(text)) problems.push(`${rel}: 出现疑似平台写操作`)
}

if (problems.length) {
  console.error('check-structure FAILED')
  for (const p of problems) console.error(' -', p)
  process.exit(1)
}
console.log(`check-structure OK (${codeFiles.length} code files)`)
