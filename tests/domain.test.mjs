import test from 'node:test'
import assert from 'node:assert/strict'
import { canonicalizeUrl, canonicalHost, isHttpUrl } from '../lib/domain/canonical-url.js'
import { contentId, contentHash, accountId } from '../lib/domain/ids.js'
import { validateEvidence, evidenceCounts } from '../lib/domain/evidence.js'
import { scoreTopic, heatScore, relevanceScore, classifyViral } from '../lib/domain/scoring.js'
import { normalizeTitle } from '../lib/domain/dedupe.js'

test('canonicalizeUrl: 去追踪参数、统一 host、去尾斜杠和 hash', () => {
  const url = canonicalizeUrl('https://www.Example.com/a/b/?utm_source=x&b=2&a=1#frag')
  assert.equal(url, 'https://www.example.com/a/b?a=1&b=2')
  assert.equal(canonicalizeUrl('https://www.example.com/x'), 'https://www.example.com/x')
  const youtube = canonicalizeUrl('https://www.youtube.com/watch?v=1&t=20&utm_source=x', 'youtube')
  assert.ok(youtube.includes('v=1') && youtube.includes('t=20'))
  assert.ok(!youtube.includes('utm_source'))
  assert.equal(canonicalHost('https://www.Example.com/a'), 'www.example.com')
  assert.equal(isHttpUrl('https://x.com/a'), true)
  assert.equal(isHttpUrl('ftp://x.com/a'), false)
  assert.throws(() => canonicalizeUrl(''), (e) => e.code === 'INVALID_INPUT')
})

test('ids: contentId/contentHash 稳定且可复现', () => {
  assert.equal(contentId('bilibili', 'BV123', 'https://x.com/a'), 'bilibili:BV123')
  const noNative = contentId('bilibili', null, 'https://x.com/a')
  assert.match(noNative, /^bilibili:[0-9a-f]{16}$/)
  assert.equal(contentHash({ title: 't', bodyMd: 'b', authorName: 'a' }), contentHash({ title: 't', bodyMd: 'b', authorName: 'a' }))
  assert.notEqual(contentHash({ title: 't', bodyMd: 'b', authorName: 'a' }), contentHash({ title: 't2', bodyMd: 'b', authorName: 'a' }))
  assert.equal(accountId('douyin', '42'), 'douyin:42')
})

test('validateEvidence: 至少 1 条且 itemId/materialId 恰一非空', () => {
  assert.equal(validateEvidence([{ itemId: 'x' }]), true)
  assert.throws(() => validateEvidence([]), (e) => e.code === 'INVALID_INPUT')
  assert.throws(() => validateEvidence([{ itemId: 'x', materialId: 'm' }]), (e) => e.code === 'INVALID_INPUT')
  assert.deepEqual(evidenceCounts([{ itemId: 'x' }, { materialId: 'm' }]), { items: 1, materials: 1, total: 2 })
})

test('scoring: 四维加权和边界值', () => {
  const scored = scoreTopic({ relevance: 100, freshness: 100, heat: 100, competition: 0 })
  assert.equal(scored.total, 100)
  assert.equal(scoreTopic({}).total, 15)
  assert.equal(heatScore({}, 0), 0)
  assert.ok(heatScore({ views: 10000 }, 1) > 0)
  assert.equal(relevanceScore(['a', 'b'], 'a only'), 50)
})

test('normalizeTitle: 全角/大小写/空白归一', () => {
  assert.equal(normalizeTitle('  ＡＢＣ　test， OK '), 'abc test ok')
})

test('scoring: classifyViral 档位与边界', () => {
  assert.equal(classifyViral(100, 4, 10), '样本不足')
  assert.equal(classifyViral(19, 5, 1), '数据偏低')
  assert.equal(classifyViral(20, 5, 10), '潜力')
  assert.equal(classifyViral(40, 5, 10), '爆款')
  assert.equal(classifyViral(80, 5, 10), '现象级')
  assert.equal(classifyViral(100, 5, 0), '普通')
})
