// 评分：热点分 / 爆款分 / 选题分（0–100，可解释，纯函数）。

function clamp(n, lo = 0, hi = 100) {
  return Math.max(lo, Math.min(hi, n))
}

function round1(n) { return Math.round(n * 10) / 10 }

export function freshnessScore(publishedAt, now = Date.now()) {
  const t = typeof publishedAt === 'number' ? publishedAt : Date.parse(publishedAt)
  if (!Number.isFinite(t)) return 0
  const days = Math.max(0, (now - t) / 86400000)
  return round1(100 * Math.exp(-days / 3))
}

export function relevanceScore(keywords, text) {
  const kws = (keywords ?? []).map((x) => String(x).toLowerCase()).filter(Boolean)
  if (!kws.length) return 0
  const hay = String(text ?? '').toLowerCase()
  const hits = kws.filter((k) => hay.includes(k)).length
  return round1((hits / kws.length) * 100)
}

export function heatScore(stats = {}, rank) {
  const total = ['views', 'likes', 'comments', 'shares', 'favorites', 'danmaku']
    .reduce((s, k) => s + (Number(stats?.[k]) || 0), 0)
  let base = total > 0 ? 100 * Math.log1p(total) / Math.log1p(1_000_000) : 0
  if (typeof rank === 'number' && rank > 0) base += Math.max(0, 20 * (1 - Math.min(rank, 100) / 100))
  return round1(clamp(base))
}

export function competitionScore(sameKeywordCount) {
  return round1(clamp((Number(sameKeywordCount) || 0) * 10))
}

/** 四维加权：0.35 相关度 + 0.25 新鲜度 + 0.25 热度 + 0.15*(100-竞争度)。 */
export function scoreTopic({ relevance = 0, freshness = 0, heat = 0, competition = 0 } = {}) {
  const total = 0.35 * relevance + 0.25 * freshness + 0.25 * heat + 0.15 * (100 - competition)
  return {
    relevance: round1(relevance), freshness: round1(freshness), heat: round1(heat),
    competition: round1(competition), total: round1(total),
  }
}

/** 爆款分级：样本不足 > 数据偏低 > 比例档位。 */
export function classifyViral(interactions, sampleSize, median) {
  if (sampleSize < 5) return '样本不足'
  if (interactions < 20) return '数据偏低'
  const ratio = median > 0 ? interactions / median : 0
  if (ratio >= 8) return '现象级'
  if (ratio >= 4) return '爆款'
  if (ratio >= 2) return '潜力'
  return '普通'
}

export function rankScore(rank) {
  if (!Number.isFinite(rank) || rank < 1) return 0
  return round1(clamp(100 - (rank - 1) * 2))
}
