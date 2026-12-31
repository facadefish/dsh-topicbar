#!/usr/bin/env node
// 离线冒烟：在临时数据目录装配 runtime，检查迁移/健康/路由/工具。
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'
import { createRuntime } from '../lib/index.js'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'topicbar-smoke-'))
let failures = 0
function check(name, cond, detail = '') {
  if (cond) console.log(`  ok  ${name}`)
  else { failures++; console.error(`FAIL ${name} ${detail}`) }
}

try {
  const rt = createRuntime({ dataDir: dir })
  check('migration applied', rt.migration.applied.includes(1) && rt.migration.applied.includes(2), JSON.stringify(rt.migration))
  const health = rt.services.settings.health()
  check('health.ok', health.ok === true)
  check('db schemaVersion=7', health.db.schemaVersion === 7)
  check('fts trigram', health.fts.available === true && health.fts.trigram === true)

  const res = { statusCode: 0, body: null, writeHead(s) { this.statusCode = s }, end(s) { this.body = JSON.parse(s) } }
  await rt.handle({ method: 'GET', url: '/topicbar/api/health' }, res, { principal: { kind: 'owner' } })
  check('http health 200 owner', res.statusCode === 200 && res.body?.ok === true)

  const [settingsTool] = rt.tools
  const r = await settingsTool.execute({ action: 'health' }, {})
  check('topicbar_settings health', r.ok === true && r.data?.ok === true)
  await rt.dispose()
} catch (e) {
  failures++
  console.error('smoke crashed:', e)
} finally {
  fs.rmSync(dir, { recursive: true, force: true })
}
if (failures) { console.error(`smoke FAILED (${failures})`); process.exit(1) }
console.log('smoke OK (offline)')
