#!/usr/bin/env node
// 分层依赖门禁：支持多行 import / re-export / 副作用 import / 动态 import / require；
// 按规范化仓库目标路径检查，防止 lib/app/ 误拦 lib/app/accounts/，并封堵跨层逃逸。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const defaultRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name)
    if (ent.isDirectory()) walk(p, out)
    else if (ent.name.endsWith('.js') || ent.name.endsWith('.mjs')) out.push(p)
  }
  return out
}

function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:\\])\/\/[^\n]*/g, '$1')
}

function extractImportSpecs(source) {
  const text = stripComments(source)
  const specs = new Set()
  const patterns = [
    // 纯副作用 import（如 import '../infra/side.js'），避免跨语句吞并到下一条 import ... from。
    /(?:^|[\s;])import\s+['"]([^'"]+)['"]/g,
    // 带 from 的常规/多行/type import。
    /(?:^|[\s;])import\s+(?!['"])(?:(?!\bimport\b)[\s\S])*?\bfrom\s+['"]([^'"]+)['"]/g,
    /(?:^|[\s;])export\s+(?:type\s+)?(?:\*|\{[\s\S]*?\})\s+from\s+['"]([^'"]+)['"]/g,
    /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
    /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
  ]
  for (const re of patterns) {
    for (const m of text.matchAll(re)) specs.add(m[1])
  }
  return [...specs]
}

const APP_FORBIDDEN_PREFIXES = [
  'lib/infra/',
  'lib/api/',
  'lib/tools/',
  'lib/adapters/',
  'lib/accounts/',
  'lib/browser/',
]

const DOMAIN_FORBIDDEN_PREFIXES = [
  'lib/infra/',
  'lib/app/',
  'lib/api/',
  'lib/tools/',
  'lib/adapters/',
  'lib/accounts/',
  'lib/browser/',
]

export function checkLayers(rootDir = defaultRoot) {
  const violations = []
  const files = [...walk(path.join(rootDir, 'lib')), path.join(rootDir, 'index.js'), ...walk(path.join(rootDir, 'client/src'))].filter(fs.existsSync)

  for (const file of files) {
    const rel = path.relative(rootDir, file).replaceAll('\\', '/')
    const text = fs.readFileSync(file, 'utf8')
    const imports = extractImportSpecs(text)

    for (const spec of imports) {
      const normalized = spec.replaceAll('\\', '/')
      const absoluteish = path.posix.isAbsolute(normalized) || /^[A-Za-z]:\//.test(normalized) || normalized.startsWith('file:')
      let target = null
      if (normalized.startsWith('.') && !absoluteish) {
        target = path.posix.normalize(path.posix.join(path.posix.dirname(rel), normalized))
        if (target === '..' || target.startsWith('../')) violations.push(`${rel}: 越界相对 import ${spec}`)
      }
      if (absoluteish) violations.push(`${rel}: 禁止绝对路径 import ${spec}`)
      if (normalized.startsWith('node:')) {
        if (rel.startsWith('lib/domain/')) violations.push(`${rel}: Domain 不得 import Node 内置模块 (${spec})`)
        if (rel.startsWith('lib/app/')) violations.push(`${rel}: Application 不得 import Node 内置模块 (${spec})`)
      } else if (!normalized.startsWith('.')) {
        if (!['react', 'react-dom', 'react/jsx-runtime'].includes(normalized)) violations.push(`${rel}: 禁止的包依赖 ${spec}`)
      }
      const pluginName = /(?:^|\/)(dsh-[a-z0-9-]+)(?:\/|$)/.exec(normalized)
      if (pluginName && pluginName[1] !== 'dsh-topicbar') violations.push(`${rel}: 引用其他插件路径 ${spec}`)
      if (target) {
        if (rel.startsWith('lib/domain/') && (DOMAIN_FORBIDDEN_PREFIXES.some((p) => target.startsWith(p)) || target === 'lib/config.js')) {
          violations.push(`${rel}: Domain 跨层 import ${spec}`)
        }
        if (rel.startsWith('lib/ports/') && (DOMAIN_FORBIDDEN_PREFIXES.some((p) => target.startsWith(p)) || target === 'lib/config.js')) {
          violations.push(`${rel}: Port 跨层 import ${spec}`)
        }
        if (rel.startsWith('lib/app/') && (APP_FORBIDDEN_PREFIXES.some((p) => target.startsWith(p)) || target === 'lib/config.js')) {
          violations.push(`${rel}: Application 不得依赖具体实现 ${spec}`)
        }
      }
    }
  }
  return violations
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const violations = checkLayers()
  if (violations.length) {
    console.error('check-layers FAILED')
    for (const v of violations) console.error(' -', v)
    process.exit(1)
  }
  const files = [...walk(path.join(defaultRoot, 'lib')), path.join(defaultRoot, 'index.js'), ...walk(path.join(defaultRoot, 'client/src'))].filter(fs.existsSync)
  console.log(`check-layers OK (${files.length} files)`)
}
