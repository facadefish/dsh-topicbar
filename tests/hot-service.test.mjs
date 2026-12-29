import test from 'node:test'
import assert from 'node:assert/strict'
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'
import { createRuntime } from '../lib/index.js'
import { createHotService } from '../lib/app/hot-service.js'
import { normalizeRawItem } from '../lib/adapters/normalizer.js'

function tmpDir() { return fs.mkdtempSync(path.join(os.tmpdir(), 'tb-hot-')) }

function seed(rt, platform, sourceId, title, rank) {
  const row = normalizeRawItem({ title, url: `https://example.com/${encodeURIComponent(title)}`, kind: 'topic' }, platform)
  rt.repos.items.upsert(row)
  rt.repos.items.linkSource({ itemId: row.id, sourceId, rank, now: new Date().toISOString() })
}

test('HotService: 筛选、分页、来源状态与刷新委托', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  seed(rt, 'bilibili', 'bilibili.hot', 'B站唯一候选', 1)
  seed(rt, 'zhihu', 'zhihu.hot', '知乎另一条', 2)
  let called = null
  const fakeRunner = { runAll: async (opts) => { called = opts; return [{ ok: true, sourceId: 'bilibili.hot', count: 1 }] } }
  const service = createHotService({ repos: rt.repos, registry: rt.registry, runner: fakeRunner })

  const one = service.list({ category: '视频', keyword: '唯一', pageSize: 10 })
  assert.equal(one.total, 1)
  assert.equal(one.items[0].title, 'B站唯一候选')
  assert.equal(one.sources.length, 57)

  const empty = service.list({ keyword: '不存在的条目', pageSize: 10 })
  assert.equal(empty.total, 0)
  assert.equal(empty.items.length, 0)

  const refreshed = await service.refresh({ platform: 'bilibili', force: true })
  assert.deepEqual(called, { platform: 'bilibili', source: null, force: true })
  assert.equal(refreshed.results[0].ok, true)
  assert.equal(refreshed.sources.length, 57)

  await rt.dispose()
  fs.rmSync(dir, { recursive: true, force: true })
})
