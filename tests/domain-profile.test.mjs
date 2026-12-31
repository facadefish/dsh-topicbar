// 领域输入校验测试：validateProfileInput / validateDomainInput / validateLibraryMeta / validateEvidenceRef / deriveDomainKeywords。
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  validateProfileInput, validateDomainInput, validateLibraryMeta, validateEvidenceRef, deriveDomainKeywords,
} from '../lib/domain/profile.js'

function codeOf(fn) {
  try {
    fn()
    return null
  } catch (err) {
    return err.code
  }
}

test('validateProfileInput：部分更新、裁剪、平台规范化与布尔归一', () => {
  assert.deepEqual(validateProfileInput({}), {})
  assert.deepEqual(validateProfileInput({ positioning: '  讲 AI 的号  ', audience: ' 职场人 ' }), {
    positioning: '讲 AI 的号',
    audience: '职场人',
  })
  assert.deepEqual(validateProfileInput({ platforms: ['B站', 'zhihu', 'bilibili', '小红书'] }), {
    platforms: ['bilibili', 'zhihu', 'xiaohongshu'],
  })
  // platforms_json 字符串
  assert.deepEqual(validateProfileInput({ platforms_json: '["wechat","bilibili"]' }), {
    platforms: ['wechat', 'bilibili'],
  })
  assert.deepEqual(validateProfileInput({ platforms_json: null }), { platforms: [] })
  assert.deepEqual(validateProfileInput({ notes: ' 备注 ' }), { notes: '备注' })
  assert.deepEqual(validateProfileInput({ onboardingDone: true }), { onboardingDone: true })
  assert.deepEqual(validateProfileInput({ onboarding_done: 1 }), { onboardingDone: true })
  assert.deepEqual(validateProfileInput({ onboardingDone: 0 }), { onboardingDone: false })
  // 只返回出现的字段
  assert.deepEqual(Object.keys(validateProfileInput({ positioning: 'x', onboarding_done: false })), ['positioning', 'onboardingDone'])
  // 允许 null → 空串
  assert.deepEqual(validateProfileInput({ positioning: null, audience: null }), { positioning: '', audience: '' })

  // 非法
  assert.equal(codeOf(() => validateProfileInput(null)), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateProfileInput([])), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateProfileInput({ foo: 'bar' })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateProfileInput({ positioning: 123 })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateProfileInput({ positioning: 'x'.repeat(501) })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateProfileInput({ audience: 'x'.repeat(501) })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateProfileInput({ notes: 'x'.repeat(5001) })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateProfileInput({ platforms: ['unknown-site'] })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateProfileInput({ platforms: 'not-json' })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateProfileInput({ platforms: [123] })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateProfileInput({ platforms: Array.from({ length: 21 }, () => 'bilibili') })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateProfileInput({ onboardingDone: 'yes' })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateProfileInput({ onboardingDone: 'true' })), 'INVALID_INPUT')
  // 边界长度通过
  assert.equal(validateProfileInput({ positioning: 'x'.repeat(500) }).positioning.length, 500)
  assert.equal(validateProfileInput({ notes: 'x'.repeat(5000) }).notes.length, 5000)
})

test('validateDomainInput：合法规则、关键词派生、默认值与显式覆盖', () => {
  assert.deepEqual(validateDomainInput({ name: ' AI ', rule: ' AI 编程 ' }), {
    name: 'AI',
    rule: 'AI 编程',
    keywords: ['ai', '编程'],
    platforms: [],
    enabled: true,
    autoSearch: false,
    maxHitsPerRun: null,
  })
  // must 词排在 any 词前；排除词不进 keywords；去重保序
  assert.deepEqual(validateDomainInput({ name: 'AI', rule: '+大模型 Agent "AI 编程" 大模型 !广告' }).keywords, [
    '大模型', 'agent', 'ai 编程',
  ])
  // 双引号短语保留空格并小写
  assert.deepEqual(validateDomainInput({ name: 'x', rule: '"AI 编程" 编程' }).keywords, ['ai 编程', '编程'])

  // 显式 keywords 覆盖派生；去重裁剪；空数组回退派生
  assert.deepEqual(validateDomainInput({ name: 'AI', rule: 'AI 编程', keywords: [' LLM ', 'LLM', 'Agent'] }).keywords, ['LLM', 'Agent'])
  assert.deepEqual(validateDomainInput({ name: 'AI', rule: 'AI 编程', keywords: [] }).keywords, ['ai', '编程'])
  assert.deepEqual(validateDomainInput({ name: 'AI', rule: 'AI 编程', keywords_json: '["大模型"]' }).keywords, ['大模型'])

  // 平台、开关与限额
  const full = validateDomainInput({
    name: 'AI',
    rule: 'AI',
    platforms_json: '["B站","zhihu","bilibili"]',
    enabled: 0,
    auto_search: 1,
    max_hits_per_run: '30',
    backfill: 1,
    backfillLimit: '5',
  })
  assert.deepEqual(full, {
    name: 'AI',
    rule: 'AI',
    keywords: ['ai'],
    platforms: ['bilibili', 'zhihu'],
    enabled: false,
    autoSearch: true,
    maxHitsPerRun: 30,
    backfill: true,
    backfillLimit: 5,
  })
  assert.equal(validateDomainInput({ name: 'AI', rule: 'AI', maxHitsPerRun: null }).maxHitsPerRun, null)
  assert.equal(validateDomainInput({ name: 'AI', rule: 'AI', maxHitsPerRun: 500 }).maxHitsPerRun, 500)
  assert.equal(validateDomainInput({ name: 'AI', rule: 'AI', maxHitsPerRun: 1 }).maxHitsPerRun, 1)

  // partial：仅校验出现字段
  assert.deepEqual(validateDomainInput({ name: '新名字' }, { partial: true }), { name: '新名字' })
  assert.deepEqual(validateDomainInput({ rule: '大模型 AI' }, { partial: true }), { rule: '大模型 AI', keywords: ['大模型', 'ai'] })
  assert.deepEqual(validateDomainInput({ enabled: false }, { partial: true }), { enabled: false })
  assert.deepEqual(validateDomainInput({}, { partial: true }), {})
  // partial 下显式空 keywords 且无 rule 不输出 keywords
  assert.deepEqual(validateDomainInput({ keywords: [] }, { partial: true }), {})
})

test('validateDomainInput：非法规则与非法字段抛 INVALID_INPUT', () => {
  assert.equal(codeOf(() => validateDomainInput(null)), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateDomainInput([])), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateDomainInput({ rule: 'AI' })), 'INVALID_INPUT') // 缺 name
  assert.equal(codeOf(() => validateDomainInput({ name: 'AI' })), 'INVALID_INPUT') // 缺 rule
  assert.equal(codeOf(() => validateDomainInput({ name: '', rule: 'AI' })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateDomainInput({ name: 'x'.repeat(61), rule: 'AI' })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateDomainInput({ name: 'AI', rule: 123 })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateDomainInput({ name: 'AI', rule: '   ' })), 'INVALID_INPUT')
  // 非法规则语法
  assert.equal(codeOf(() => validateDomainInput({ name: 'AI', rule: '!广告' })), 'INVALID_INPUT') // 仅排除词
  assert.equal(codeOf(() => validateDomainInput({ name: 'AI', rule: '"未闭合' })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateDomainInput({ name: 'AI', rule: 'AI !ai' })), 'INVALID_INPUT') // 冲突词
  assert.equal(codeOf(() => validateDomainInput({ name: 'AI', rule: '+' })), 'INVALID_INPUT') // 孤立前缀
  assert.equal(codeOf(() => validateDomainInput({ name: 'AI', rule: 'x'.repeat(301) })), 'INVALID_INPUT') // 超长
  const tooMany = Array.from({ length: 25 }, (_, i) => `w${i}`).join(' ')
  assert.equal(codeOf(() => validateDomainInput({ name: 'AI', rule: tooMany })), 'INVALID_INPUT') // 超 24 词
  // 其它字段非法
  assert.equal(codeOf(() => validateDomainInput({ name: 'AI', rule: 'AI', extra: 1 })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateDomainInput({ name: 'AI', rule: 'AI', keywords: 'not-json' })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateDomainInput({ name: 'AI', rule: 'AI', keywords: 'x' })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateDomainInput({ name: 'AI', rule: 'AI', keywords: ['ok', ' '] })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateDomainInput({ name: 'AI', rule: 'AI', keywords: [1] })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateDomainInput({ name: 'AI', rule: 'AI', keywords: Array.from({ length: 51 }, (_, i) => `k${i}`) })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateDomainInput({ name: 'AI', rule: 'AI', platforms: ['nope'] })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateDomainInput({ name: 'AI', rule: 'AI', enabled: 'yes' })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateDomainInput({ name: 'AI', rule: 'AI', autoSearch: 2 })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateDomainInput({ name: 'AI', rule: 'AI', maxHitsPerRun: 0 })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateDomainInput({ name: 'AI', rule: 'AI', maxHitsPerRun: 501 })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateDomainInput({ name: 'AI', rule: 'AI', maxHitsPerRun: 1.5 })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateDomainInput({ name: 'AI', rule: 'AI', backfillLimit: 0 })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateDomainInput({ name: 'AI', rule: 'AI', backfillLimit: 2.5 })), 'INVALID_INPUT')
  // partial 下非法 rule 仍拒绝
  assert.equal(codeOf(() => validateDomainInput({ rule: '!广告' }, { partial: true })), 'INVALID_INPUT')
})

test('deriveDomainKeywords：must + any 去重保序；非法规则抛 INVALID_INPUT', () => {
  assert.deepEqual(deriveDomainKeywords('+大模型 Agent "AI 编程" 大模型 !广告'), ['大模型', 'agent', 'ai 编程'])
  assert.deepEqual(deriveDomainKeywords('AI 编程'), ['ai', '编程'])
  assert.equal(codeOf(() => deriveDomainKeywords('')), 'INVALID_INPUT')
  assert.equal(codeOf(() => deriveDomainKeywords('!广告')), 'INVALID_INPUT')
  assert.equal(codeOf(() => deriveDomainKeywords(null)), 'INVALID_INPUT')
})

test('validateLibraryMeta：origin/platform/publishedAt 归一', () => {
  assert.deepEqual(validateLibraryMeta({}), { origin: 'general', platform: null, publishedAt: null })
  assert.deepEqual(validateLibraryMeta(null), { origin: 'general', platform: null, publishedAt: null })
  assert.deepEqual(validateLibraryMeta({ origin: 'own_article', platform: '公众号', publishedAt: '2026-12-31T10:00:00+08:00' }), {
    origin: 'own_article',
    platform: 'wechat',
    publishedAt: '2026-12-31T02:00:00.000Z',
  })
  // 空串/空值视为缺省
  assert.deepEqual(validateLibraryMeta({ origin: '', platform: '', publishedAt: '' }), {
    origin: 'general', platform: null, publishedAt: null,
  })
  assert.deepEqual(validateLibraryMeta({ publishedAt: new Date('2026-01-02T03:04:05Z') }).publishedAt, '2026-01-02T03:04:05.000Z')
  assert.deepEqual(validateLibraryMeta({ published_at: 1767225600000 }).publishedAt, '2026-01-01T00:00:00.000Z')

  assert.equal(codeOf(() => validateLibraryMeta([])), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateLibraryMeta('x')), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateLibraryMeta({ origin: 'other' })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateLibraryMeta({ origin: 1 })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateLibraryMeta({ platform: 'nope' })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateLibraryMeta({ platform: 123 })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateLibraryMeta({ publishedAt: 'not-a-date' })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateLibraryMeta({ publishedAt: true })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateLibraryMeta({ extra: 1 })), 'INVALID_INPUT')
})

test('validateEvidenceRef：item/material/work 三选一与字段校验', () => {
  assert.deepEqual(validateEvidenceRef({ itemId: 'it1' }), {
    itemId: 'it1', materialId: null, accountId: null, workItemId: null, workRelation: null, quote: '', weight: 1,
  })
  assert.deepEqual(validateEvidenceRef({ item_id: ' it1 ', quote: '  原话  ', weight: 0 }), {
    itemId: 'it1', materialId: null, accountId: null, workItemId: null, workRelation: null, quote: '原话', weight: 0,
  })
  assert.deepEqual(validateEvidenceRef({ materialId: 'm1', weight: '2.5' }), {
    itemId: null, materialId: 'm1', accountId: null, workItemId: null, workRelation: null, quote: '', weight: 2.5,
  })
  assert.deepEqual(validateEvidenceRef({ accountId: 'acc1', workItemId: 'w1', workRelation: 'work' }), {
    itemId: null, materialId: null, accountId: 'acc1', workItemId: 'w1', workRelation: 'work', quote: '', weight: 1,
  })
  assert.deepEqual(validateEvidenceRef({ account_id: 'acc1', work_item_id: 'w1', work_relation: 'work' }), {
    itemId: null, materialId: null, accountId: 'acc1', workItemId: 'w1', workRelation: 'work', quote: '', weight: 1,
  })

  assert.equal(codeOf(() => validateEvidenceRef(null)), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateEvidenceRef([])), 'INVALID_INPUT')
  // 三选一：一个都没有 / 多个同时给
  assert.equal(codeOf(() => validateEvidenceRef({})), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateEvidenceRef({ itemId: 'a', materialId: 'b' })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateEvidenceRef({ itemId: 'a', workItemId: 'w', accountId: 'acc', workRelation: 'work' })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateEvidenceRef({ itemId: '   ' })), 'INVALID_INPUT')
  // item/material 不得带 work 字段
  assert.equal(codeOf(() => validateEvidenceRef({ itemId: 'a', accountId: 'acc' })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateEvidenceRef({ itemId: 'a', workRelation: 'work' })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateEvidenceRef({ materialId: 'm', accountId: 'acc' })), 'INVALID_INPUT')
  // work 必须给全
  assert.equal(codeOf(() => validateEvidenceRef({ workItemId: 'w' })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateEvidenceRef({ workItemId: 'w', accountId: 'acc' })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateEvidenceRef({ workItemId: 'w', workRelation: 'work' })), 'INVALID_INPUT')
  // 类型与边界
  assert.equal(codeOf(() => validateEvidenceRef({ itemId: 123 })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateEvidenceRef({ itemId: 'a', quote: 1 })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateEvidenceRef({ itemId: 'a', quote: 'x'.repeat(2001) })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateEvidenceRef({ itemId: 'a', weight: -1 })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateEvidenceRef({ itemId: 'a', weight: 'abc' })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateEvidenceRef({ itemId: 'a', weight: Infinity })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateEvidenceRef({ itemId: 'a', extra: 1 })), 'INVALID_INPUT')
  // 边界通过
  assert.equal(validateEvidenceRef({ itemId: 'a', quote: 'x'.repeat(2000) }).quote.length, 2000)
  assert.equal(validateEvidenceRef({ itemId: 'a', weight: null }).weight, 1)
})
