// 组合根契约测试：生产组合根（lib/index.js createRuntime）的候选池必须真实带出
// ① kind='rising'（指标快照 → computeMomentum 判定，设计 5.4）；
// ② 跨类型查重（被 material 证据引用的素材，其底层 item_id 计入已用，设计 5.4 查重口径）。
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRuntime } from '../lib/index.js'

function tmpDir() { return fs.mkdtempSync(path.join(os.tmpdir(), 'tb-compose-')) }
const iso = (ms) => new Date(ms).toISOString()

function seedItem(rt, { id, title, publishedAt, rank = null }) {
  rt.repos.items.upsert({
    id,
    platform: 'bilibili',
    kind: 'video',
    url: `https://example.com/${id}`,
    canonical_url: `https://example.com/${id}`,
    title,
    summary: `${title} 摘要`,
    published_at: publishedAt,
    fetched_at: publishedAt,
    stats_json: JSON.stringify({ likes: 12 }),
    tags_json: null,
    content_hash: `h-${id}`,
  })
  if (rank !== null) {
    rt.repos.items.linkSource({ itemId: id, sourceId: 'bilibili.hot', rank, now: publishedAt })
  }
}

test('组合根：指标快照判定升温 → 候选池出现 kinds 含 rising 的候选', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  try {
    const now = Date.now()
    seedItem(rt, { id: 'rise-1', title: 'AI 编程新品发布', publishedAt: iso(now - 3600e3), rank: 3 })
    // 同 sourceId 的两点快照：计数上升 + 名次跃升 → computeMomentum 判定 rising
    rt.repos.metrics.add('rise-1', {
      capturedAt: iso(now - 2 * 3600e3), views: 100, likes: 5, extra: { sourceId: 'bilibili.hot', rank: 9 },
    })
    rt.repos.metrics.add('rise-1', {
      capturedAt: iso(now - 3600e3), views: 900, likes: 60, extra: { sourceId: 'bilibili.hot', rank: 3 },
    })

    const out = rt.services.topics.candidates({})
    const cand = out.candidates.find((c) => c.key === 'item:rise-1')
    assert.ok(cand, '升温条目应进入候选池')
    assert.ok(cand.kinds.includes('rising'), `kinds 应含 rising，实际 ${JSON.stringify(cand.kinds)}`)
    assert.ok(cand.sourceBonus >= 5, 'rising 来源奖励 +5')
    assert.deepEqual(cand.evidence, { itemId: 'rise-1', quote: 'AI 编程新品发布 摘要' })
  } finally {
    await rt.dispose()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('组合根：无指标快照不误报 rising；素材证据的底层条目默认排除', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  try {
    const now = Date.now()
    seedItem(rt, { id: 'plain-1', title: '普通热榜条目', publishedAt: iso(now - 3600e3), rank: 5 })
    seedItem(rt, { id: 'plain-2', title: '另一条普通条目', publishedAt: iso(now - 3600e3), rank: 6 })
    // 素材 mat-1 关联底层条目 plain-1；被选题证据引用后，plain-1 视为已用
    rt.repos.materials.create({
      id: 'mat-1', title: '关联普通条目的素材', origin: 'general', platform: 'zhihu',
      item_id: 'plain-1', source_url: 'https://example.com/mat-1',
    })
    const topicId = rt.repos.topics.create({ title: '引用素材的选题', keywords: ['普通'], status: 'idea' })
    rt.repos.topics.addEvidence(topicId, { materialId: 'mat-1', quote: '素材证据' })

    const out = rt.services.topics.candidates({})
    const keys = out.candidates.map((c) => c.key)
    const plain2 = out.candidates.find((c) => c.key === 'item:plain-2')
    assert.ok(plain2, '无快照条目应进入候选池')
    assert.equal(plain2.kinds.includes('rising'), false, '无指标快照不得误报 rising')
    assert.ok(!keys.includes('item:plain-1'), '被素材证据引用的底层条目默认排除')
    assert.ok(!keys.includes('material:mat-1'), '已用素材本身排除')
    assert.ok(keys.includes('item:plain-2'), '未引用素材的条目不受影响')

    const withUsed = rt.services.topics.candidates({ includeUsed: true })
    const withKeys = withUsed.candidates.map((c) => c.key)
    assert.ok(withKeys.includes('item:plain-1'), 'includeUsed=true 时底层条目回归')
    assert.ok(withKeys.includes('material:mat-1'), 'includeUsed=true 时已用素材回归')
  } finally {
    await rt.dispose()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
