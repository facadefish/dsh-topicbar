#!/usr/bin/env node
// 本地全量门禁：结构、分层、构建、单测、冒烟、迁移。
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const steps = [
  ['node', ['scripts/check-layers.mjs']],
  ['node', ['scripts/check-structure.mjs']],
  ['node', ['scripts/build-client.mjs']],
  ['node', ['--test']],
  ['node', ['scripts/migrate-check.mjs']],
  ['node', ['scripts/smoke.mjs']],
]
let failed = false
for (const [cmd, args] of steps) {
  const r = spawnSync(cmd, args, { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' })
  if (r.status !== 0) failed = true
}
process.exit(failed ? 1 : 0)
