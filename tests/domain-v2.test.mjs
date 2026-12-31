// P1 领域纯函数测试：评分 v2（空画像+空领域 ≡ v1、仅画像/仅领域/两者/多领域、competition 混合公式与 round1）、
// 事实型理由 9 类、brief 固定枚举与未知字段拒绝、settings domainSearch 校验、领域模板。
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  freshnessScore, relevanceScore, interactionsOf, heatScore, competitionScore, scoreTopic,
  classifyViral, scoreTopicV2, round1,
} from '../lib/domain/scoring.js'
import {
  buildReasons, buildBrief, assertBriefKeys, BRIEF_FIELDS, BRIEF_FORMATS, BRIEF_LENGTHS, BRIEF_NEXT_STEPS,
} from '../lib/domain/reasons.js'
import {
  DEFAULT_SETTINGS, SETTINGS_KEYS, INTERNAL_SETTING_KEYS, validateSettingsPatch, domainSearchBudgetOf,
  DOMAIN_SEARCH_BUDGET_DEFAULT,
} from '../lib/domain/settings.js'
import { DOMAIN_TEMPLATES } from '../lib/domain/domain-templates.js'
import { parseSubscriptionRule } from '../lib/domain/signals.js'

const now = Date.parse('2026-12-31T12:00:00Z')

// ---------- scoring v2 ----------

test('空画像平台 + 空领域时 scoreTopicV2 与 v1 全等', () => {
  const fixtures = [
    {
      keywords: ['ai', '编程'],
      texts: ['AI 编程 新工具', '另一篇'],
      platforms: ['bilibili'],
      latestAt: '2026-12-31T09:00:00Z',
      stats: { views: 1000, likes: 50, comments: 5, shares: 2, favorites: 8, danmaku: 3 },
      bestRank: 4,
      sameKeyword: 3,
    },
    {
      keywords: ['ai', '量化', '基金'],
      texts: ['AI 工具'],
      platforms: ['zhihu'],
      latestAt: '2026-12-29T12:00:00Z',
      stats: { likes: 10 },
      bestRank: null,
      sameKeyword: 0,
    },
    {
      keywords: [],
      texts: ['任何文本'],
      platforms: ['wechat'],
      latestAt: null,
      stats: {},
      bestRank: null,
      sameKeyword: 1,
    },
  ]
  for (const f of fixtures) {
    const v2 = scoreTopicV2({ ...f, now, matchedDomains: [], profilePlatforms: [] })
    const v1 = scoreTopic({
      relevance: relevanceScore(f.keywords, f.texts.join('\n')),
      freshness: freshnessScore(f.latestAt, now),
      heat: heatScore(f.stats, f.bestRank ?? undefined),
      competition: competitionScore(Math.max(0, f.sameKeyword - 1)),
    })
    assert.deepEqual(
      { relevance: v2.relevance, freshness: v2.freshness, heat: v2.heat, competition: v2.competition, total: v2.total },
      v1,
    )
    assert.equal(v2.version, 2)
    assert.equal(v2.breakdown.keywordHit, v1.relevance)
    assert.deepEqual(v2.breakdown.fitBonus, { domainHit: false, platformHit: false })
    assert.equal(v2.breakdown.competitionV1, v1.competition)
    assert.deepEqual(v2.breakdown.weights, { relevance: 0.35, freshness: 0.25, heat: 0.25, competition: 0.15 })
  }
})

test('仅画像平台：多平台 diversity 与主投平台 fitBonus', () => {
  const base = {
    keywords: ['ai', '量化', '基金'],
    texts: ['AI 工具'],
    latestAt: '2026-12-31T09:00:00Z',
    now,
    stats: { likes: 100 },
    bestRank: 5,
    sameKeyword: 2,
  }
  // keywordHit 1/3 → 33.3；单平台 diversity 0；画像平台命中 +10
  const hit = scoreTopicV2({ ...base, platforms: ['bilibili'], profilePlatforms: ['bilibili', 'zhihu'] })
  assert.equal(hit.breakdown.keywordHit, 33.3)
  assert.equal(hit.breakdown.diversity, 0)
  assert.deepEqual(hit.breakdown.fitBonus, { domainHit: false, platformHit: true })
  assert.equal(hit.relevance, 43.3)
  assert.equal(hit.competition, competitionScore(1))

  // 未命中画像平台：无平台奖励
  const miss = scoreTopicV2({ ...base, platforms: ['weibo'], profilePlatforms: ['bilibili'] })
  assert.deepEqual(miss.breakdown.fitBonus, { domainHit: false, platformHit: false })
  assert.equal(miss.relevance, 33.3)

  // 两平台 diversity +10，且命中画像平台 +10
  const two = scoreTopicV2({ ...base, platforms: ['bilibili', 'zhihu'], profilePlatforms: ['zhihu'] })
  assert.equal(two.breakdown.diversity, 10)
  assert.deepEqual(two.breakdown.fitBonus, { domainHit: false, platformHit: true })
  assert.equal(two.relevance, 53.3)

  // 四平台及以上 diversity 封顶 20
  const many = scoreTopicV2({ ...base, platforms: ['bilibili', 'zhihu', 'wechat', 'weibo', 'x'], profilePlatforms: [] })
  assert.equal(many.breakdown.diversity, 20)
  assert.equal(many.relevance, 53.3)
})

test('仅领域：fitBonus +10，competition 混合公式与 round1', () => {
  const base = {
    keywords: ['ai', '量化', '基金'],
    texts: ['AI 工具'],
    platforms: ['bilibili'],
    latestAt: '2026-12-31T09:00:00Z',
    now,
    stats: { likes: 100 },
    bestRank: 5,
  }
  const matchedDomains = [{ domainId: 'd1', name: 'AI', matchedTerms: ['ai'] }]

  // sameKeyword 3 → competitionV1 = 20；sameDomainTopics 3 → 20*3=60
  // competition = round1(0.6*20 + 0.4*60) = round1(36) = 36
  const r1 = scoreTopicV2({ ...base, sameKeyword: 3, sameDomainTopics: 3, matchedDomains, profilePlatforms: [] })
  assert.equal(r1.breakdown.competitionV1, 20)
  assert.equal(r1.competition, 36)
  assert.deepEqual(r1.breakdown.fitBonus, { domainHit: true, platformHit: false })
  assert.equal(r1.relevance, 43.3)
  assert.deepEqual(r1.breakdown.matchedDomains, matchedDomains)

  // 同领域选题数封顶 100：sameKeyword 3 → V1 20；sameDomainTopics 7 → min(100, 140)=100
  // competition = round1(0.6*20 + 0.4*100) = round1(52) = 52
  const r2 = scoreTopicV2({ ...base, sameKeyword: 3, sameDomainTopics: 7, matchedDomains })
  assert.equal(r2.competition, 52)

  // sameKeyword 0 → V1 0；sameDomainTopics 6 → min(100,120)=100 → 40
  const r3 = scoreTopicV2({ ...base, sameKeyword: 0, sameDomainTopics: 6, matchedDomains })
  assert.equal(r3.breakdown.competitionV1, 0)
  assert.equal(r3.competition, 40)

  // 同领域 0 → 仅 0.6*V1；sameKeyword 4 → V1 30 → 18
  const r4 = scoreTopicV2({ ...base, sameKeyword: 4, sameDomainTopics: 0, matchedDomains })
  assert.equal(r4.competition, 18)

  // total 精确 round1：由四维按权重计算后四舍五入 1 位
  const total = round1(0.35 * r1.relevance + 0.25 * r1.freshness + 0.25 * r1.heat + 0.15 * (100 - r1.competition))
  assert.equal(r1.total, total)
  assert.equal(r1.total, 61.8) // 0.35*43.3 + 0.25*95.9 + 0.25*52.4 + 0.15*64 = 61.83 → 61.8
})

test('画像 + 领域两者叠加，多领域归属不重复加 fitBonus', () => {
  const base = {
    keywords: ['ai', '量化', '基金'],
    texts: ['AI 工具'],
    platforms: ['bilibili', 'zhihu'],
    latestAt: '2026-12-31T09:00:00Z',
    now,
    stats: { likes: 100 },
    bestRank: 5,
    sameKeyword: 2,
    sameDomainTopics: 1,
    profilePlatforms: ['bilibili'],
  }
  const domains = [
    { domainId: 'd1', name: 'AI', matchedTerms: ['ai'] },
    { domainId: 'd2', name: '财经', matchedTerms: ['基金'] },
  ]
  const res = scoreTopicV2({ ...base, matchedDomains: domains })
  assert.equal(res.breakdown.keywordHit, 33.3)
  assert.equal(res.breakdown.diversity, 10)
  assert.deepEqual(res.breakdown.fitBonus, { domainHit: true, platformHit: true })
  // 33.3 + 10 + 20 = 63.3
  assert.equal(res.relevance, 63.3)
  // V1 = competitionScore(1) = 10；sameDomainTopics 1 → 20；competition = round1(6 + 8) = 14
  assert.equal(res.competition, 14)
  // 多领域：fitBonus 仍为 10（不按领域个数翻倍），matchedDomains 全量保留
  const single = scoreTopicV2({ ...base, matchedDomains: [domains[0]] })
  assert.equal(single.relevance, res.relevance)
  assert.equal(res.breakdown.matchedDomains.length, 2)

  // relevance 封顶 100
  const cap = scoreTopicV2({
    keywords: ['ai'],
    texts: ['ai'],
    platforms: ['bilibili', 'zhihu', 'wechat'],
    latestAt: '2026-12-31T09:00:00Z',
    now,
    matchedDomains: domains,
    profilePlatforms: ['bilibili'],
  })
  assert.equal(cap.relevance, 100)
})

test('interactionsOf 与 heatScore/classifyViral 口径一致', () => {
  assert.equal(interactionsOf({ likes: 10, comments: 5, shares: 2, favorites: 3 }), 20)
  // views / danmaku 不计入互动量；缺失与非数值按 0
  assert.equal(interactionsOf({ views: 100000, danmaku: 50, likes: 10, comments: 'x' }), 10)
  assert.equal(interactionsOf({}), 0)
  assert.equal(interactionsOf(null), 0)

  // 仅含互动字段时 heatScore 与含 views/danmaku 的差异来自 STAT_KEYS 总量；互动量口径不随 views 变化
  assert.equal(interactionsOf({ likes: 10, views: 999 }), interactionsOf({ likes: 10, views: 1 }))
  assert.equal(heatScore({ likes: 10 }, 1), heatScore({ likes: 10, comments: 0 }, 1))
  // classifyViral 档位边界
  assert.equal(classifyViral(100, 4, 10), '样本不足')
  assert.equal(classifyViral(19, 5, 1), '数据偏低')
  assert.equal(classifyViral(20, 5, 10), '潜力') // ratio 2
  assert.equal(classifyViral(39, 5, 10), '潜力') // ratio 3.9
  assert.equal(classifyViral(20, 5, 20), '普通') // ratio 1
  assert.equal(classifyViral(40, 5, 10), '爆款') // ratio 4
  assert.equal(classifyViral(80, 5, 10), '现象级') // ratio 8
  // 中位数 0 → ratio 0 → 普通
  assert.equal(classifyViral(100, 5, 0), '普通')
  assert.equal(round1(0.1 + 0.2), 0.3)
})

// ---------- reasons ----------

test('buildReasons：9 类理由全部触发、固定顺序与 refs 事实', () => {
  const reasons = buildReasons({
    matchedDomains: [
      { domainId: 'd1', name: 'AI', matchedTerms: ['ai', '编程', 'ai'] },
      { domainId: 'd2', name: '财经', matchedTerms: [] },
    ],
    profilePlatforms: ['bilibili', 'zhihu'],
    evidencePlatforms: ['bilibili', 'wechat'],
    clusters: [
      { platforms: ['bilibili', 'zhihu', 'wechat'], itemCount: 3, clusterKey: 'cl:x' },
      { platforms: ['bilibili'], itemCount: 1, clusterKey: 'cl:y' },
    ],
    heat: { bestRank: 2, stats: { likes: 100, comments: 20, shares: 5, favorites: 3 }, platform: 'bilibili' },
    benchmark: [
      { accountName: '对标A', term: 'AI 编程', sharedWords: ['ai', '编程'] },
      { accountName: '', term: '', sharedWords: [] },
    ],
    baseline: { sharedWords: ['ai'], lastWorkAt: '2026-12-20T00:00:00Z', recentCount: 3 },
    unusedMaterials: 2,
    firstSeenAt: '2026-12-31T07:00:00Z',
    now,
    workViral: { interactions: 1000, median: 40, level: '现象级' },
  })
  assert.deepEqual(reasons.map((r) => r.type), [
    'domain', 'domain', 'platform', 'resonance', 'heat', 'benchmark', 'benchmark',
    'baseline', 'material', 'freshness', 'viral',
  ])
  assert.deepEqual(reasons[0], {
    type: 'domain',
    text: '命中关注领域「AI」（关键词：ai、编程）',
    refs: { domainId: 'd1', name: 'AI', matchedTerms: ['ai', '编程'] },
  })
  assert.deepEqual(reasons[1], {
    type: 'domain',
    text: '命中关注领域「财经」',
    refs: { domainId: 'd2', name: '财经', matchedTerms: [] },
  })
  // 只有 bilibili 命中画像平台，wechat 不产生 platform 理由
  assert.deepEqual(reasons[2], { type: 'platform', text: '证据来自B站，是你的主投平台', refs: { platform: 'bilibili' } })
  // 单平台簇不产生 resonance
  assert.deepEqual(reasons[3], {
    type: 'resonance',
    text: '同一事件出现在 3 个平台（B站/知乎/公众号）',
    refs: { clusterKey: 'cl:x', platforms: ['bilibili', 'zhihu', 'wechat'], itemCount: 3 },
  })
  assert.deepEqual(reasons[4], {
    type: 'heat',
    text: 'B站热榜第 2 名，互动 128',
    refs: { bestRank: 2, interactions: 128, stats: { likes: 100, comments: 20, shares: 5, favorites: 3 }, platform: 'bilibili' },
  })
  assert.deepEqual(reasons[5], {
    type: 'benchmark',
    text: '对标 @对标A 近 30 天爆款主题「AI 编程」与本题材共享词：ai、编程',
    refs: { accountName: '对标A', term: 'AI 编程', sharedWords: ['ai', '编程'] },
  })
  assert.deepEqual(reasons[6], {
    type: 'benchmark',
    text: '对标作品 近 30 天爆款作品',
    refs: { accountName: null, term: null, sharedWords: [] },
  })
  assert.deepEqual(reasons[7], {
    type: 'baseline',
    text: '与你 12-20 的作品共享词：ai',
    refs: { sharedWords: ['ai'], recentCount: 3, lastWorkAt: '2026-12-20T00:00:00Z' },
  })
  assert.deepEqual(reasons[8], {
    type: 'material',
    text: '素材库另有 2 条相关素材未用于其他选题',
    refs: { unusedMaterials: 2 },
  })
  assert.deepEqual(reasons[9], {
    type: 'freshness',
    text: '首见于 5 小时前',
    refs: { firstSeenAt: '2026-12-31T07:00:00Z', hoursAgo: 5 },
  })
  assert.deepEqual(reasons[10], {
    type: 'viral',
    text: '对标作品互动 1000，为中位数 25 倍（现象级）',
    refs: { interactions: 1000, median: 40, ratio: 25, level: '现象级' },
  })
})

test('buildReasons：变体文案与未触发时不输出', () => {
  // 空入参 → 空数组
  assert.deepEqual(buildReasons({}), [])

  // baseline 三种文案
  const bRecent = buildReasons({ baseline: { recentCount: 4 } })
  assert.equal(bRecent[0].text, '你近 4 条作品未出现该主题')
  assert.deepEqual(bRecent[0].refs, { sharedWords: [], recentCount: 4, lastWorkAt: null })
  const bNone = buildReasons({ baseline: {} })
  assert.equal(bNone[0].text, '你的账号暂无近期作品可比对')
  const bSharedNoDate = buildReasons({ baseline: { sharedWords: ['ai'], recentCount: 1 } })
  assert.equal(bSharedNoDate[0].text, '与你的作品共享词：ai')

  // heat 只有互动、只有排名、无数据
  const h1 = buildReasons({ heat: { stats: { likes: 30 }, platform: 'zhihu' } })
  assert.equal(h1[0].text, '互动 30')
  assert.deepEqual(h1[0].refs, { bestRank: null, interactions: 30, stats: { likes: 30 }, platform: 'zhihu' })
  const h2 = buildReasons({ heat: { bestRank: 9 } })
  assert.equal(h2[0].text, '热榜第 9 名')
  assert.deepEqual(h2[0].refs, { bestRank: 9, interactions: 0, stats: {} })
  assert.deepEqual(buildReasons({ heat: { bestRank: null, stats: {} } }), [])

  // freshness 分段：<1h、≥48h 天
  assert.equal(buildReasons({ firstSeenAt: '2026-12-31T11:30:00Z', now })[0].text, '首见于不足 1 小时前')
  const days = buildReasons({ firstSeenAt: '2026-12-28T12:00:00Z', now })[0]
  assert.equal(days.text, '首见于 3 天前')
  assert.equal(days.refs.hoursAgo, 72)
  assert.deepEqual(buildReasons({ firstSeenAt: null, now }), [])

  // viral：中位数缺失省略比例段；≥10000 万格式
  const v1 = buildReasons({ workViral: { interactions: 1000, median: 0, level: '爆款' } })
  assert.deepEqual(v1[0], {
    type: 'viral',
    text: '对标作品互动 1000（爆款）',
    refs: { interactions: 1000, median: 0, ratio: null, level: '爆款' },
  })
  const v2 = buildReasons({ workViral: { interactions: 12000, median: 4000, level: '爆款' } })
  assert.equal(v2[0].text, '对标作品互动 1.2 万，为中位数 3 倍（爆款）')
  assert.deepEqual(buildReasons({ workViral: { interactions: 100, median: 10 } }), [])

  // 无画像平台时不产生 platform；无簇/0 素材不产生 resonance/material
  assert.deepEqual(buildReasons({ evidencePlatforms: ['bilibili'] }), [])
  assert.deepEqual(buildReasons({ unusedMaterials: 0 }), [])
  assert.deepEqual(buildReasons({ clusters: [{ platforms: ['bilibili'], itemCount: 1, clusterKey: 'c' }] }), [])
})

test('buildBrief：平台映射、nextStep 优先级、固定枚举', () => {
  assert.deepEqual(buildBrief({ evidenceCount: 3, platforms: ['bilibili'], hasBenchmarkEvidence: true }), {
    format: '短视频', length: '短', nextStep: '可进入大纲', evidenceCount: 3, platform: 'bilibili',
  })
  assert.deepEqual(buildBrief({ evidenceCount: 2, platforms: ['douyin'], hasBenchmarkEvidence: true }).format, '短视频')
  assert.deepEqual(buildBrief({ evidenceCount: 2, platforms: ['xiaohongshu'], hasBenchmarkEvidence: true }).length, '短')
  assert.deepEqual(buildBrief({ evidenceCount: 2, platforms: ['wechat'], hasBenchmarkEvidence: true }), {
    format: '长文', length: '长', nextStep: '可进入大纲', evidenceCount: 2, platform: 'wechat',
  })
  assert.deepEqual(buildBrief({ evidenceCount: 2, platforms: ['zhihu'], hasBenchmarkEvidence: true }), {
    format: '长文', length: '长', nextStep: '可进入大纲', evidenceCount: 2, platform: 'zhihu',
  })
  assert.deepEqual(buildBrief({ evidenceCount: 2, platforms: ['juejin'], hasBenchmarkEvidence: true }).format, '长文')
  // 未知平台/无平台 → 图文/中
  assert.deepEqual(buildBrief({ evidenceCount: 2, platforms: ['weibo'], hasBenchmarkEvidence: true }), {
    format: '图文', length: '中', nextStep: '可进入大纲', evidenceCount: 2, platform: 'weibo',
  })
  assert.deepEqual(buildBrief({ evidenceCount: 2, platforms: [], hasBenchmarkEvidence: true }), {
    format: '图文', length: '中', nextStep: '可进入大纲', evidenceCount: 2, platform: null,
  })
  // nextStep 优先级：duplicate > 证据不足 > 无对标证据 > 可进入大纲
  assert.equal(buildBrief({ evidenceCount: 5, platforms: ['bilibili'], hasBenchmarkEvidence: true, duplicate: true }).nextStep, '先查证')
  assert.equal(buildBrief({ evidenceCount: 1, platforms: ['bilibili'], hasBenchmarkEvidence: true }).nextStep, '补证据')
  assert.equal(buildBrief({ evidenceCount: 0, platforms: ['bilibili'], hasBenchmarkEvidence: false, duplicate: true }).nextStep, '先查证')
  assert.equal(buildBrief({ evidenceCount: 2, platforms: ['bilibili'], hasBenchmarkEvidence: false }).nextStep, '补对标拆解')
  assert.equal(buildBrief({ evidenceCount: 2, platforms: ['bilibili'] }).nextStep, '补对标拆解')
  // 键顺序与枚举
  const brief = buildBrief({ evidenceCount: 2, platforms: ['bilibili'], hasBenchmarkEvidence: true })
  assert.deepEqual(Object.keys(brief), BRIEF_FIELDS)
  assert.equal(BRIEF_FORMATS.includes(brief.format), true)
  assert.equal(BRIEF_LENGTHS.includes(brief.length), true)
  assert.equal(BRIEF_NEXT_STEPS.includes(brief.nextStep), true)
  // evidenceCount 截断为非负整数
  assert.equal(buildBrief({ evidenceCount: 2.9 }).evidenceCount, 2)
  assert.equal(buildBrief({ evidenceCount: -1 }).evidenceCount, 0)
  // 未规范化平台原样保留
  assert.equal(buildBrief({ platforms: ['unknown-site'] }).platform, 'unknown-site')
})

test('assertBriefKeys：合法通过，未知字段与非法值抛 INVALID_INPUT', () => {
  const ok = buildBrief({ evidenceCount: 2, platforms: ['bilibili'], hasBenchmarkEvidence: true })
  assert.equal(assertBriefKeys(ok), ok)
  assert.equal(assertBriefKeys({ format: '清单', length: '中', nextStep: '补证据', evidenceCount: 0, platform: null }).format, '清单')

  const codeOf = (fn) => {
    try {
      fn()
      return null
    } catch (err) {
      return err.code
    }
  }
  assert.equal(codeOf(() => assertBriefKeys({ ...ok, extra: 'x' })), 'INVALID_INPUT')
  assert.equal(codeOf(() => assertBriefKeys({ ...ok, format: '自由文本' })), 'INVALID_INPUT')
  assert.equal(codeOf(() => assertBriefKeys({ ...ok, length: '超长' })), 'INVALID_INPUT')
  assert.equal(codeOf(() => assertBriefKeys({ ...ok, nextStep: '马上爆' })), 'INVALID_INPUT')
  assert.equal(codeOf(() => assertBriefKeys({ ...ok, evidenceCount: 1.5 })), 'INVALID_INPUT')
  assert.equal(codeOf(() => assertBriefKeys({ ...ok, evidenceCount: -1 })), 'INVALID_INPUT')
  assert.equal(codeOf(() => assertBriefKeys({ ...ok, platform: 123 })), 'INVALID_INPUT')
  assert.equal(codeOf(() => assertBriefKeys(null)), 'INVALID_INPUT')
  assert.equal(codeOf(() => assertBriefKeys([])), 'INVALID_INPUT')
  assert.equal(codeOf(() => assertBriefKeys('str')), 'INVALID_INPUT')
})

// ---------- settings domainSearch ----------

test('settings：DEFAULT_SETTINGS.domainSearch 与白名单', () => {
  assert.deepEqual(DEFAULT_SETTINGS.domainSearch, { dailyBudget: 60 })
  assert.equal(SETTINGS_KEYS.includes('domainSearch'), true)
  assert.equal(SETTINGS_KEYS.includes('domainSearchBudget'), false)
  assert.deepEqual(INTERNAL_SETTING_KEYS, ['domainSearchBudget'])
  assert.equal(DOMAIN_SEARCH_BUDGET_DEFAULT, 60)
  // 旧键语义保留
  assert.equal(DEFAULT_SETTINGS.rateLimitProfile, 'standard')
  assert.equal(DEFAULT_SETTINGS.autoSync, false)
  assert.deepEqual(DEFAULT_SETTINGS.disabledSources, [])
  assert.deepEqual(DEFAULT_SETTINGS.uiPrefs, {})
})

test('validateSettingsPatch：domainSearch 仅接受 {dailyBudget} 且 1–200 整数', () => {
  assert.deepEqual(validateSettingsPatch({ domainSearch: { dailyBudget: 1 } }), { domainSearch: { dailyBudget: 1 } })
  assert.deepEqual(validateSettingsPatch({ domainSearch: { dailyBudget: 200 } }), { domainSearch: { dailyBudget: 200 } })
  assert.deepEqual(validateSettingsPatch({ domainSearch: { dailyBudget: 60 }, autoSync: true }), {
    domainSearch: { dailyBudget: 60 }, autoSync: true,
  })
  // 不修改入参
  const patch = { domainSearch: { dailyBudget: 30 } }
  const out = validateSettingsPatch(patch)
  assert.notEqual(out.domainSearch, patch.domainSearch)

  const codeOf = (fn) => {
    try {
      fn()
      return null
    } catch (err) {
      return err.code
    }
  }
  // 越界/非整数/非数值
  assert.equal(codeOf(() => validateSettingsPatch({ domainSearch: { dailyBudget: 0 } })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateSettingsPatch({ domainSearch: { dailyBudget: 201 } })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateSettingsPatch({ domainSearch: { dailyBudget: 1.5 } })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateSettingsPatch({ domainSearch: { dailyBudget: '60' } })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateSettingsPatch({ domainSearch: { dailyBudget: null } })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateSettingsPatch({ domainSearch: {} })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateSettingsPatch({ domainSearch: null })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateSettingsPatch({ domainSearch: [] })), 'INVALID_INPUT')
  // 其它键（如 budget）整包拒绝
  assert.equal(codeOf(() => validateSettingsPatch({ domainSearch: { dailyBudget: 60, budget: 10 } })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateSettingsPatch({ domainSearch: { budget: 10 } })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateSettingsPatch({ domainSearch: { dailyBudget: 60 }, domainSearchBudget: { dailyBudget: 1 } })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateSettingsPatch({ domainSearchBudget: { dailyBudget: 10 } })), 'INVALID_INPUT')
  // 旧键校验保持
  assert.equal(codeOf(() => validateSettingsPatch({ rateLimitProfile: 'fast' })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateSettingsPatch({ autoSync: 'yes' })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateSettingsPatch({ uiPrefs: [] })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateSettingsPatch({ disabledSources: ['a', 'a'] })), 'INVALID_INPUT')
  assert.equal(codeOf(() => validateSettingsPatch(null)), 'INVALID_INPUT')
})

test('domainSearchBudgetOf：缺省/非法回退 60', () => {
  assert.deepEqual(domainSearchBudgetOf({ domainSearch: { dailyBudget: 120 } }), { dailyBudget: 120 })
  assert.deepEqual(domainSearchBudgetOf({}), { dailyBudget: 60 })
  assert.deepEqual(domainSearchBudgetOf(undefined), { dailyBudget: 60 })
  assert.deepEqual(domainSearchBudgetOf({ domainSearch: { dailyBudget: 0 } }), { dailyBudget: 60 })
  assert.deepEqual(domainSearchBudgetOf({ domainSearch: { dailyBudget: 201 } }), { dailyBudget: 60 })
  assert.deepEqual(domainSearchBudgetOf({ domainSearch: { dailyBudget: 2.5 } }), { dailyBudget: 60 })
})

// ---------- domain templates ----------

test('DOMAIN_TEMPLATES：≥12 项、结构完整、规则全部通过 parseSubscriptionRule', () => {
  assert.equal(Array.isArray(DOMAIN_TEMPLATES), true)
  assert.equal(DOMAIN_TEMPLATES.length >= 12, true)
  const names = new Set()
  for (const tpl of DOMAIN_TEMPLATES) {
    assert.deepEqual(Object.keys(tpl).sort(), ['keywords', 'name', 'platforms', 'rule'])
    assert.equal(typeof tpl.name, 'string')
    assert.equal(tpl.name.trim().length > 0, true)
    assert.equal(typeof tpl.rule, 'string')
    assert.equal(tpl.rule.trim().length > 0, true)
    assert.equal(Array.isArray(tpl.platforms) && tpl.platforms.length > 0, true)
    assert.equal(Array.isArray(tpl.keywords) && tpl.keywords.length > 0, true)
    names.add(tpl.name)
    // 规则语法必须能通过 parseSubscriptionRule
    const parsed = parseSubscriptionRule(tpl.rule)
    assert.equal(Array.isArray(parsed.any), true)
    assert.equal(Array.isArray(parsed.must), true)
    // 模板 keywords 与规则派生词（must+any 去重后，大小写不敏感）一致
    const derived = [...new Set([...parsed.must, ...parsed.any])].map((w) => w.toLowerCase()).sort()
    const kws = [...new Set(tpl.keywords.map((w) => String(w).toLowerCase()))].sort()
    assert.deepEqual(kws, derived, `${tpl.name} keywords 应由规则派生`)
  }
  assert.equal(names.size, DOMAIN_TEMPLATES.length)
})
