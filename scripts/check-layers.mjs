#!/usr/bin/env node
// 分层依赖门禁：Domain 不 import Node API / 适配器；全仓禁止跨插件与相对逃生路径。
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

export function checkLayers(rootDir = defaultRoot) {
  const violations = []
  const files = [...walk(path.join(rootDir, 'lib')), path.join(rootDir, 'index.js'), ...walk(path.join(rootDir, 'client/src'))].filter(fs.existsSync)

  for (const file of files) {
    const rel = path.relative(rootDir, file).replaceAll('\\', '/')
    const text = fs.readFileSync(file, 'utf8')
    const imports = [...text.matchAll(/(?:^|\n)\s*(?:import[^'"\n]*?from\s*|import\s*\(|require\s*\()\s*['"]([^'"]+)['"]/g)].map((m) => m[1])

    for (const spec of imports) {
      const normalized = spec.replaceAll('\\', '/')
      const absoluteish = path.posix.isAbsolute(normalized) || /^[A-Za-z]:\//.test(normalized) || normalized.startsWith('file:')
      if (normalized.startsWith('.') && !absoluteish) {
        const target = path.posix.normalize(path.posix.join(path.posix.dirname(rel), normalized))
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
      if (rel.startsWith('lib/domain/') && (normalized.includes('/infra/') || normalized.includes('/app/') || normalized.includes('/api/'))) {
        violations.push(`${rel}: Domain 跨层 import ${spec}`)
      }
      if (rel.startsWith('lib/ports/') && (normalized.includes('/infra/') || normalized.includes('/app/') || normalized.includes('/api/'))) {
        violations.push(`${rel}: Port 跨层 import ${spec}`)
      }
      if (rel.startsWith('lib/app/') && (normalized.includes('/infra/') || normalized.includes('/api/') || normalized.includes('/tools/') || normalized.includes('/repositories/'))) {
        violations.push(`${rel}: Application 不得依赖具体实现 ${spec}`)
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
