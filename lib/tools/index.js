// TopicBar Agent 工具（9 个工具：settings / profile / hot / search / read / library / topics / accounts / signals）。
import { toErrorEnvelope, TopicBarError } from '../domain/errors.js'
import { validateLibraryMeta } from '../domain/profile.js'

const MAX_RENDER_CHARS = 8000

const OUTPUT_SCHEMA = {
  type: 'object',
  properties: {
    ok: { type: 'boolean' },
    data: { type: 'object' },
    error: { type: 'object' },
  },
  required: ['ok'],
  additionalProperties: true,
}

function summarizeForRender(value) {
  const data = value?.data && typeof value.data === 'object' && !Array.isArray(value.data) ? value.data : null
  const summary = {}
  if (data) {
    for (const key of ['format', 'filename', 'mime', 'bytes', 'total', 'count', 'generated', 'affected', 'deleted', 'saved', 'materialId', 'schemaVersion', 'page', 'pageSize', 'hasMore']) {
      if (data[key] !== undefined) summary[key] = data[key]
    }
    if (Array.isArray(data.items)) summary.itemsCount = data.items.length
    if (Array.isArray(data.topics)) summary.topicsCount = data.topics.length
    if (Array.isArray(data.skipped)) summary.skippedCount = data.skipped.length
  }
  return summary
}

function renderValue(_args, value) {
  const text = JSON.stringify(value)
  if (text.length <= MAX_RENDER_CHARS) return [{ type: 'text', text }]
  // 超长时返回合法 JSON 摘要，禁止截断 JSON 字符串导致调用方解析失败。
  const payload = {
    ok: Boolean(value?.ok),
    truncated: true,
    originalLength: text.length,
    ...(value?.error ? { error: value.error } : {}),
    summary: summarizeForRender(value),
    hint: 'Result exceeded render limit; use structured output, narrower filters, pagination, or the HTTP download endpoint for large exports.',
  }
  return [{ type: 'text', text: JSON.stringify(payload) }]
}

function wrap(handler) {
  return async (args, exec) => {
    try { return await handler(args ?? {}, exec) } catch (error) { return toErrorEnvelope(error) }
  }
}

function pickMeta(args) {
  const out = {}
  if (args && Object.hasOwn(args, 'origin')) out.origin = args.origin
  if (args?.platform !== undefined) out.platform = args.platform
  if (args?.publishedAt !== undefined) out.publishedAt = args.publishedAt
  else if (args?.published_at !== undefined) out.publishedAt = args.published_at
  return out
}

function preValidateMeta(args) {
  if (args && Object.hasOwn(args, 'origin') && (args.origin === null || args.origin === '')) {
    throw new TopicBarError('INVALID_INPUT', "origin must be 'general' or 'own_article'")
  }
  const meta = pickMeta(args)
  if (!Object.keys(meta).length) return {}
  const validated = validateLibraryMeta(meta)
  const out = {}
  if (meta.origin !== undefined) out.origin = validated.origin
  if (meta.platform !== undefined) out.platform = validated.platform
  if (meta.publishedAt !== undefined) out.publishedAt = validated.publishedAt
  return out
}

function definedOnly(obj) {
  const out = {}
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined && v !== null) out[k] = v
  }
  return out
}

function domainFeedInput(args) {
  return definedOnly({
    domainId: args.domainId,
    state: args.state,
    limit: args.limit ?? args.pageSize,
    offset: args.offset ?? (args.page && args.pageSize ? (Number(args.page) - 1) * Number(args.pageSize) : undefined),
  })
}

function profileFieldsOf(args) {
  const out = {}
  for (const key of ['positioning', 'audience', 'notes', 'platforms']) {
    if (args[key] !== undefined) out[key] = args[key]
  }
  if (args.onboardingDone !== undefined) out.onboardingDone = args.onboardingDone
  else if (args.onboarding_done !== undefined) out.onboardingDone = args.onboarding_done
  return out
}

export function createToolDefinitions({ services }) {
  // 定位（profile）与旧 signals 别名共用的偏好/规则/反馈动作实现。
  const profileHumanActions = {
    preferences: () => services.signals.profile(),
    rules: (args) => services.signals.listRules({ scope: args.scope, stance: args.stance }),
    set_rule: (args) => services.signals.upsertRule(args),
    delete_rule: (args) => services.signals.deleteRule(args.id),
    feedback: (args) => services.signals.recordSignal({ ...args, action: args.signalAction ?? args.feedbackAction }),
    feedback_list: (args) => services.signals.listSignals({ action: args.signalAction, limit: args.limit, offset: args.offset }),
    delete_feedback: (args) => services.signals.deleteSignal(args.id),
    clear_feedback: () => services.signals.clearSignals(),
  }

  const settingsTool = {
    name: 'topicbar_settings',
    description: '选题吧设置与诊断：get/set/health/export/capabilities；set 只接受白名单字段（含 domainSearch.dailyBudget 1–200），未知字段整包拒绝；diagnostics 聚合诊断；cleanup 清理缓存/日志（需 confirm）；backups 列出备份；backup 立即备份；restore 恢复备份（需 confirm）；export-all 全量 zip（小包返回 base64，大包建议走 HTTP /topicbar/api/export）；import 导入全量 zip（base64，仅空库）。素材、定位与信号入口只服务选题，不创作。',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['get', 'set', 'health', 'export', 'capabilities', 'diagnostics', 'cleanup', 'backups', 'backup', 'restore', 'export-all', 'import'], description: '操作' },
        patch: {
          type: 'object',
          properties: {
            uiPrefs: { type: 'object', description: '运行期 UI 偏好' },
            rateLimitProfile: { type: 'string', enum: ['conservative', 'standard', 'loose'], description: '限速档' },
            disabledSources: { type: 'array', items: { type: 'string' }, description: '停用的来源 ID（热榜、搜索、读取均生效）' },
            autoSync: { type: 'boolean', description: '允许自动同步账号' },
            domainSearch: {
              type: 'object',
              properties: { dailyBudget: { type: 'integer', description: '领域自动搜索每日请求预算（1–200，默认 60）' } },
              additionalProperties: false,
              description: '领域自动搜索设置（仅 dailyBudget）',
            },
          },
          additionalProperties: false,
          description: 'set 时的运行期设置',
        },
        name: { type: 'string', description: 'restore 时的备份文件名' },
        confirm: { type: 'boolean', description: 'restore/cleanup 时必须为 true' },
        scope: { type: 'string', enum: ['cache', 'logs'], description: 'cleanup 的清理范围' },
        data: { type: 'string', description: 'import 时的 zip base64（仅空库）' },
      },
      required: ['action'],
      additionalProperties: false,
    },
    output: { schema: OUTPUT_SCHEMA, render: renderValue },
    execute: wrap(async (args) => {
      const action = args.action ?? 'get'
      if (action === 'get') return { ok: true, data: services.settings.get() }
      if (action === 'health') return { ok: true, data: services.settings.health() }
      if (action === 'export') return { ok: true, data: services.settings.export() }
      if (action === 'capabilities') return { ok: true, data: services.capabilities.list() }
      if (action === 'diagnostics') return { ok: true, data: services.diagnostics.get() }
      if (action === 'cleanup') return { ok: true, data: services.data.cleanup({ scope: args.scope, confirm: args.confirm }) }
      if (action === 'backups') return { ok: true, data: services.data.listBackups() }
      if (action === 'backup') return { ok: true, data: services.data.createBackup() }
      if (action === 'restore') return { ok: true, data: services.data.restoreBackup(args.name, { confirm: args.confirm }) }
      if (action === 'export-all') {
        const out = services.data.exportScope({ scope: 'all', format: 'zip' })
        return {
          ok: true,
          data: { format: 'zip', filename: out.filename, mime: out.mime, bytes: out.data.length, base64: out.data.toString('base64') },
        }
      }
      if (action === 'import') {
        if (typeof args.data !== 'string' || !args.data) return { ok: false, error: { code: 'INVALID_INPUT', message: 'import requires base64 data' } }
        const result = services.data.importArchive(Buffer.from(args.data, 'base64'))
        return { ok: true, data: result }
      }
      if (action === 'set') {
        const patch = args.patch ?? Object.fromEntries(Object.entries(args).filter(([k]) => k !== 'action'))
        return { ok: true, data: services.settings.set(patch) }
      }
      return { ok: false, error: { code: 'INVALID_INPUT', message: `unknown action: ${action}` } }
    }),
  }

  const profileTool = {
    name: 'topicbar_profile',
    description: '选题吧定位（只做选题、不创作）：创作者画像与引导、关注领域管理、领域未读与命中流转、领域模板、方向基线、偏好规则与行为反馈账本。action=get 返回画像/领域/未读/引导状态；update 更新画像；onboarding 完成引导；domains/unread/create_domain/update_domain/delete_domain/backfill_domain 管理领域；templates 查看领域模板；baseline 查看我的账号方向基线；preferences/rules/set_rule/delete_rule/feedback/feedback_list/delete_feedback/clear_feedback 管理偏好与行为账本。',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: [
            'get', 'update', 'domains', 'unread', 'create_domain', 'update_domain', 'delete_domain', 'backfill_domain',
            'templates', 'baseline', 'preferences', 'rules', 'set_rule', 'delete_rule',
            'feedback', 'feedback_list', 'delete_feedback', 'clear_feedback', 'onboarding',
          ],
        },
        id: { type: 'string' }, domainId: { type: 'string' }, subscriptionId: { type: 'string' },
        name: { type: 'string' }, rule: { type: 'string', description: 'TrendRadar 风格词组规则：普通词、+必须词、!/-排除词、双引号短语' },
        keyword: { type: 'string' },
        platforms: { type: 'array', items: { type: 'string' } },
        enabled: { type: 'boolean' }, autoSearch: { type: 'boolean' }, maxHitsPerRun: { type: 'integer' },
        backfill: { type: 'boolean' }, backfillLimit: { type: 'integer' },
        positioning: { type: 'string', description: '一句话定位' },
        audience: { type: 'string', description: '目标读者' },
        notes: { type: 'string' },
        onboardingDone: { type: 'boolean' }, done: { type: 'boolean' },
        domains: { type: 'array', items: { type: 'object', additionalProperties: true }, description: 'onboarding 勾选/创建的领域' },
        scope: { type: 'string' }, stance: { type: 'string', enum: ['boost', 'demote', 'hide'] },
        facet: { type: 'string', enum: ['keyword', 'author', 'tag', 'platform'] }, value: { type: 'string' },
        signalAction: { type: 'string', enum: ['save', 'adopt', 'edit', 'tag', 'dismiss', 'mark_used'] },
        topicId: { type: 'string' }, itemId: { type: 'string' }, materialId: { type: 'string' },
        note: { type: 'string' }, limit: { type: 'integer' }, offset: { type: 'integer' },
      },
      required: ['action'],
      additionalProperties: true,
    },
    output: { schema: OUTPUT_SCHEMA, render: renderValue },
    execute: wrap(async (args) => {
      const action = args.action
      if (action === 'get') return { ok: true, data: services.profile.get() }
      if (action === 'update') return { ok: true, data: services.profile.update(profileFieldsOf(args)) }
      if (action === 'domains') {
        return { ok: true, data: services.domains.listDomains(args.enabled === undefined ? {} : { enabled: Boolean(args.enabled) }) }
      }
      if (action === 'unread') return { ok: true, data: services.domains.unread(args.domainId ?? args.subscriptionId ?? null) }
      if (action === 'create_domain') {
        const rule = args.rule ?? args.keyword
        const name = (args.name !== undefined && args.name !== null && String(args.name).trim())
          || String(rule ?? '').trim().slice(0, 60)
        const input = definedOnly({
          name, rule, platforms: args.platforms, enabled: args.enabled, autoSearch: args.autoSearch,
          maxHitsPerRun: args.maxHitsPerRun, backfill: args.backfill, backfillLimit: args.backfillLimit,
        })
        return { ok: true, data: services.domains.createDomain(input) }
      }
      if (action === 'update_domain') {
        const input = definedOnly({
          name: args.name, rule: args.rule, platforms: args.platforms, keywords: args.keywords,
          enabled: args.enabled, autoSearch: args.autoSearch, maxHitsPerRun: args.maxHitsPerRun,
        })
        return { ok: true, data: services.domains.updateDomain(args.id ?? args.domainId, input) }
      }
      if (action === 'delete_domain') return { ok: true, data: services.domains.deleteDomain(args.id ?? args.domainId) }
      if (action === 'backfill_domain') {
        const id = args.id ?? args.domainId
        return { ok: true, data: services.domains.backfillDomain(id, args.limit !== undefined ? { limit: args.limit } : {}) }
      }
      if (action === 'templates') return { ok: true, data: { templates: services.profile.templates() } }
      if (action === 'baseline') return { ok: true, data: services.accounts.baseline() }
      if (action === 'onboarding') {
        const input = profileFieldsOf(args)
        if (args.domains !== undefined) input.domains = args.domains
        if (args.done !== undefined) input.done = args.done
        return { ok: true, data: services.profile.onboarding(input) }
      }
      if (Object.hasOwn(profileHumanActions, action)) return { ok: true, data: profileHumanActions[action](args) }
      return { ok: false, error: { code: 'INVALID_INPUT', message: `unknown action: ${action}` } }
    }),
  }

  const hotTool = {
    name: 'topicbar_hot',
    description: '选题吧热榜与领域流：读取缓存条目（platform/source/category/keyword/sort/page/pageSize/limit/refresh）；传 domainId 或 state 读取领域流（扁平条目含 domainId/domainName/domainRule）；action=refresh 等价 refresh=true；action=mark 标记领域命中状态（domainId+itemId+state，即 read/saved/dismissed，等价旧 mark_hit）。只做选题、不创作。',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'refresh', 'mark', 'domains', 'domain_feed', 'domain_unread', 'mark_domain_item'], description: '操作；省略等价 list（mark_domain_item 为 mark 别名）' },
        domainId: { type: 'string', description: '领域 id（读取领域流/标记命中）' },
        subscriptionId: { type: 'string', description: '旧订阅 id 别名（同 domainId）' },
        itemId: { type: 'string', description: 'mark 时要标记的条目 id' },
        enabled: { type: 'boolean' },
        state: { type: 'string', enum: ['unread', 'read', 'saved', 'dismissed'] },
        note: { type: 'string' },
        platform: { type: 'string', description: '按平台筛选' },
        source: { type: 'string', description: '按来源 ID 筛选' },
        category: { type: 'string', description: '按来源分类筛选' },
        keyword: { type: 'string', description: '按标题关键词筛选' },
        sort: { type: 'string', enum: ['rank', 'latest', 'heat'], description: '排序：rank 榜单、latest 最新、heat 热度' },
        page: { type: 'integer', description: '页码（默认 1，最小 1）' },
        pageSize: { type: 'integer', description: '每页条数（默认 20，范围 1-100）' },
        limit: { type: 'integer', description: '返回条数（默认 20，范围 1-100）' },
        offset: { type: 'integer', description: '领域流偏移' },
        refresh: { type: 'boolean', description: '是否先刷新再读取' },
      },
      additionalProperties: false,
    },
    output: { schema: OUTPUT_SCHEMA, render: renderValue },
    execute: wrap(async (args) => {
      const action = args.action ?? 'list'
      if (action === 'mark' || action === 'mark_domain_item') {
        return {
          ok: true,
          data: services.domains.markItem({
            domainId: args.domainId ?? args.subscriptionId,
            itemId: args.itemId,
            state: args.state,
            ...(args.note !== undefined ? { note: args.note } : {}),
          }),
        }
      }
      if (action === 'domains') {
        return { ok: true, data: services.domains.listDomains(args.enabled === undefined ? {} : { enabled: Boolean(args.enabled) }) }
      }
      if (action === 'domain_unread') return { ok: true, data: services.domains.unread(args.domainId ?? null) }
      if (action === 'domain_feed') return { ok: true, data: services.domains.listFeed(domainFeedInput(args)) }
      const hasDomainFilter = (args.domainId !== undefined && args.domainId !== null && args.domainId !== '')
        || (args.state !== undefined && args.state !== null && args.state !== '')
      if (action === 'list' && hasDomainFilter) return { ok: true, data: services.domains.listFeed(domainFeedInput(args)) }
      const filters = {
        platform: args.platform ?? null,
        source: args.source ?? null,
        category: args.category ?? null,
        keyword: args.keyword ?? null,
        sort: args.sort ?? 'rank',
        page: args.page ?? 1,
        pageSize: args.pageSize ?? args.limit ?? 20,
      }
      let refresh = null
      if (args.refresh || action === 'refresh') refresh = await services.hot.refresh({ platform: filters.platform, source: filters.source, force: true })
      const data = services.hot.list(filters)
      if (refresh) data.refreshResults = refresh.results
      return { ok: true, data }
    }),
  }

  const searchTool = {
    name: 'topicbar_search',
    description: '选题吧公开搜索：跨平台搜索公开内容，返回逐平台状态与分页结果（只读）。',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '搜索关键词（必填）' },
        platforms: { type: 'array', items: { type: 'string' }, description: '限定平台列表（可选）' },
        sort: { type: 'string', enum: ['relevance', 'latest', 'hot'], description: '排序' },
        limit: { type: 'integer', description: '每页条数（默认 10，范围 1-50）' },
        page: { type: 'integer', description: '页码（默认 1，最小 1）' },
      },
      required: ['query'],
      additionalProperties: false,
    },
    output: { schema: OUTPUT_SCHEMA, render: renderValue },
    execute: wrap(async (args, exec) => {
      const data = await services.search.search({
        query: args.query,
        platforms: args.platforms,
        sort: args.sort,
        limit: args.limit,
        page: args.page,
        signal: exec?.signal,
      })
      return { ok: true, data }
    }),
  }

  const readTool = {
    name: 'topicbar_read',
    description: '选题吧公开阅读：按 URL（或已存在的 itemId）读取公开文章/视频正文，可顺手收藏到素材库（默认 origin=general；可传 origin=own_article 标记为我的历史文章）。只做选题素材收集、不创作。',
    parameters: {
      type: 'object',
      properties: {
        url: { type: 'string', description: '要读取的公开 URL（与 itemId 二选一）' },
        itemId: { type: 'string', description: '已有条目 id（与 url 二选一）' },
        save: { type: 'boolean', description: '读后保存到素材库' },
        note: { type: 'string' },
        tags: { type: 'array', items: { type: 'string' } },
        origin: { type: 'string', enum: ['general', 'own_article'] },
        platform: { type: 'string' },
        publishedAt: { type: 'string' },
      },
      additionalProperties: false,
    },
    output: { schema: OUTPUT_SCHEMA, render: renderValue },
    execute: wrap(async (args, exec) => {
      const meta = preValidateMeta(args)
      const data = await services.read.read({ url: args.url, itemId: args.itemId, save: args.save === true, signal: exec?.signal })
      if (data && data.materialId && Object.keys(meta).length) {
        services.library.update(data.materialId, meta)
      }
      return { ok: true, data }
    }),
  }

  const libraryTool = {
    name: 'topicbar_library',
    description: '选题吧素材库（只做选题、不创作）：action=list/search/get/create(save)/upload/tag/update/delete/bulk/export/stats。bulk 时通过 bulkAction 指定子动作（delete/tag/addTags/removeTags/setType/set_origin）。新增可选增量参数 origin（general/own_article）/platform/publishedAt，list 可按 origin 过滤；旧调用不传保持原行为。删除默认保留零引用文件，cascade=true 才实际删除。素材只用于选题证据。',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'search', 'get', 'create', 'save', 'upload', 'tag', 'update', 'delete', 'bulk', 'export', 'stats'] },
        bulkAction: { type: 'string', enum: ['delete', 'tag', 'addTags', 'add_tags', 'removeTags', 'remove_tags', 'setType', 'set_type', 'set_origin', 'setOrigin'], description: 'action=bulk 时的具体操作' },
        id: { type: 'string' }, ids: { type: 'array', items: { type: 'string' } },
        itemId: { type: 'string' }, url: { type: 'string' }, title: { type: 'string' }, text: { type: 'string' }, note: { type: 'string' },
        tags: { type: 'array', items: { type: 'string' } }, query: { type: 'string' }, q: { type: 'string' },
        type: { type: 'string' }, tag: { type: 'string' }, platform: { type: 'string' },
        origin: { type: 'string', enum: ['general', 'own_article'], description: '素材来源：general 通用 / own_article 我的历史文章' },
        publishedAt: { type: 'string', description: '发布时间（ISO 日期）' },
        from: { type: 'string' }, to: { type: 'string' }, sort: { type: 'string' },
        cascade: { type: 'boolean' }, limit: { type: 'integer' }, offset: { type: 'integer' },
        format: { type: 'string', enum: ['json', 'markdown', 'md', 'zip'] }, data: { type: 'string' }, name: { type: 'string' },
      },
      required: ['action'],
      additionalProperties: true,
    },
    output: { schema: OUTPUT_SCHEMA, render: renderValue },
    execute: wrap(async (args) => {
      const action = args.action ?? 'list'
      if (action === 'list' || action === 'search') return { ok: true, data: services.library.list({
        q: args.q ?? args.query ?? (action === 'search' ? args.query : undefined),
        tag: args.tag, type: args.type, platform: args.platform, origin: args.origin,
        from: args.from ?? args.dateFrom, to: args.to ?? args.dateTo,
        sort: args.sort, limit: args.limit, offset: args.offset,
      }) }
      if (action === 'get') return { ok: true, data: services.library.get(args.id ?? args.materialId) }
      if (action === 'stats') return { ok: true, data: { ...services.library.stats(), tags: services.library.listTags() } }
      if (action === 'create' || action === 'save') {
        if (args.url) {
          const meta = preValidateMeta(args)
          const readData = await services.read.read({
            url: args.url,
            save: true,
            ...(args.note !== undefined ? { note: args.note } : {}),
            ...(args.tags !== undefined ? { tags: args.tags } : {}),
          })
          if (readData && readData.materialId && Object.keys(meta).length) {
            services.library.update(readData.materialId, meta)
          }
          return { ok: true, data: readData }
        }
        if (args.text !== undefined || args.textContent !== undefined) return { ok: true, data: services.library.createText(args) }
        if (args.itemId) {
          const meta = preValidateMeta(args)
          return { ok: true, data: services.library.favoriteItem({ itemId: args.itemId, note: args.note ?? null, tags: args.tags ?? null, ...meta }) }
        }
        return { ok: true, data: services.library.createText(args) }
      }
      if (action === 'upload') {
        let data = args.data
        if (typeof data === 'string') data = Buffer.from(data.replace(/^data:[^;]+;base64,/, ''), 'base64')
        return { ok: true, data: services.library.uploadFile({ ...args, data }) }
      }
      if (action === 'tag') return { ok: true, data: services.library.update(args.id ?? args.materialId, { tags: args.tags ?? [] }) }
      if (action === 'update') return { ok: true, data: services.library.update(args.id ?? args.materialId, args) }
      if (action === 'delete') return { ok: true, data: services.library.remove(args.id ?? args.materialId, { cascade: args.cascade === true }) }
      if (action === 'bulk') {
        return { ok: true, data: services.library.bulk({ ...args, action: args.bulkAction ?? args.subAction ?? '' }) }
      }
      if (action === 'export') {
        const out = services.export.exportMaterials(args)
        if (out.format === 'zip') {
          return { ok: true, data: { format: out.format, mime: out.mime, filename: out.filename, bytes: out.data.length, base64: out.data.toString('base64') } }
        }
        return { ok: true, data: out }
      }
      return { ok: false, error: { code: 'INVALID_INPUT', message: `unknown action: ${action}` } }
    }),
  }

  const topicsTool = {
    name: 'topicbar_topics',
    description: '选题吧选题看板（只做选题、不创作）：action=list/get/create/generate/update/status/delete/evidence/evidence-update/evidence-delete/stats/export/candidates/context/explain/rescore/methods/method。创建必须带至少一条证据；由素材生成选题卡，每条带证据与四维评分；generate 忽略 rationale；candidates 读候选池（windowHours/domainId/platform/includeUsed/limit）；context 读选题思考上下文；explain 解释评分与过期原因；rescore 重算评分；methods/method 读取选题方法技能正文；inspirations 为 candidates 别名。',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'get', 'create', 'generate', 'update', 'status', 'delete', 'evidence', 'evidence-update', 'evidence-delete', 'stats', 'export', 'candidates', 'context', 'explain', 'rescore', 'methods', 'method', 'inspirations'] },
        id: { type: 'string' }, evidenceId: { type: 'integer' }, title: { type: 'string' }, platform: { type: 'string' }, status: { type: 'string' },
        materialIds: { type: 'array', items: { type: 'string' } }, count: { type: 'integer' },
        keywords: { type: 'array', items: { type: 'string' } }, itemId: { type: 'string' }, materialId: { type: 'string' },
        quote: { type: 'string' }, angle: { type: 'string' }, audience: { type: 'string' }, rationale: { type: 'string' },
        tag: { type: 'string' }, from: { type: 'string' }, to: { type: 'string' },
        evidence: { type: 'array', items: { type: 'object', additionalProperties: true } },
        ids: { type: 'array', items: { type: 'string' } }, format: { type: 'string', enum: ['json', 'markdown', 'md', 'zip'] },
        limit: { type: 'integer' }, offset: { type: 'integer' },
        domainId: { type: 'string' }, name: { type: 'string', description: 'method 动作的技能名' },
        windowHours: { type: 'integer' }, includeUsed: { type: 'boolean' },
        candidateLimit: { type: 'integer' }, historyLimit: { type: 'integer' }, ownArticleLimit: { type: 'integer' },
        candidateOffset: { type: 'integer' }, includeExcerpt: { type: 'boolean' }, compact: { type: 'boolean' },
      },
      required: ['action'],
      additionalProperties: true,
    },
    output: { schema: OUTPUT_SCHEMA, render: renderValue },
    execute: wrap(async (args) => {
      const action = args.action ?? 'list'
      if (action === 'list') return { ok: true, data: services.topics.list(args) }
      if (action === 'get') return { ok: true, data: services.topics.get(args.id ?? args.topicId) }
      if (action === 'create') return { ok: true, data: services.topics.create(args) }
      if (action === 'generate') return { ok: true, data: services.topics.generate(args) }
      if (action === 'delete') return { ok: true, data: services.topics.delete(args.id ?? args.topicId) }
      if (action === 'candidates' || action === 'inspirations') {
        return { ok: true, data: services.topics.candidates(definedOnly({
          windowHours: args.windowHours, domainId: args.domainId, platform: args.platform,
          includeUsed: args.includeUsed, limit: args.limit,
        })) }
      }
      if (action === 'context') {
        return { ok: true, data: services.topics.context(definedOnly({
          windowHours: args.windowHours, candidateLimit: args.candidateLimit,
          historyLimit: args.historyLimit, ownArticleLimit: args.ownArticleLimit, domainId: args.domainId,
          candidateOffset: args.candidateOffset, includeExcerpt: args.includeExcerpt, compact: args.compact,
        })) }
      }
      if (action === 'explain') return { ok: true, data: services.topics.explain(args.id ?? args.topicId) }
      if (action === 'rescore') return { ok: true, data: services.topics.rescore(args.ids !== undefined ? { ids: args.ids } : {}) }
      if (action === 'methods') return { ok: true, data: { methods: services.topics.methods() } }
      if (action === 'method') return { ok: true, data: { method: services.topics.method(args.name) } }
      if (action === 'status' || action === 'update') return { ok: true, data: services.topics.update(args.id ?? args.topicId, args) }
      if (action === 'evidence-update') return { ok: true, data: services.topics.updateEvidence(args.id ?? args.topicId, args.evidenceId, args) }
      if (action === 'evidence-delete') return { ok: true, data: services.topics.removeEvidence(args.id ?? args.topicId, args.evidenceId) }
      if (action === 'evidence') {
        if (args.evidenceId !== undefined) return { ok: true, data: services.topics.updateEvidence(args.id ?? args.topicId, args.evidenceId, args) }
        return { ok: true, data: services.topics.addEvidence(args.id ?? args.topicId, args) }
      }
      if (action === 'stats') return { ok: true, data: services.topics.stats(args) }
      if (action === 'export') {
        const out = services.export.exportTopics(args)
        if (out.format === 'zip') {
          return { ok: true, data: { format: out.format, mime: out.mime, filename: out.filename, bytes: out.data.length, base64: out.data.toString('base64') } }
        }
        return { ok: true, data: out }
      }
      return { ok: false, error: { code: 'INVALID_INPUT', message: `unknown action: ${action}` } }
    }),
  }

  const accountsTool = {
    name: 'topicbar_accounts',
    description: '选题吧账号与对标（只做选题、不创作）：action=list/get/add/update/sync/status/login/logout/remove/benchmark/refresh/works/snapshots/discover/analyze/baseline。我的账号通过登录会话同步；对标账号用主页链接/handle 公开读取（无需登录）；登录只打开窗口，不读取凭据；discover 按平台与关键词找对标候选（支持 domainId 取词、keyword 显式查询、windowHours 时间窗、minWorks 最少作品数、includeUndated 纳入无时间条目；每平台每次调用只发 1 条查询；add=true 可自动添加可添加项）；analyze 拆解账号爆款主题；baseline 输出我的账号方向基线。',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'get', 'add', 'update', 'sync', 'status', 'login', 'logout', 'remove', 'benchmark', 'refresh', 'works', 'snapshots', 'discover', 'analyze', 'baseline'] },
        id: { type: 'string' }, accountId: { type: 'string' }, platform: { type: 'string' }, url: { type: 'string' }, handle: { type: 'string' },
        platforms: { type: 'array', items: { type: 'string' }, description: 'discover 的平台列表' },
        keywords: { type: 'array', items: { type: 'string' }, description: 'discover 的关键词列表（旧参数，等价拼成一条查询）' },
        domainId: { type: 'string', description: 'discover 的领域 id（决定取词与平台范围）' },
        keyword: { type: 'string', description: 'discover 的显式关键词（每平台每次调用只发 1 条查询）' },
        windowHours: { type: 'integer', description: 'discover 的时间窗（小时，默认 168）' },
        minWorks: { type: 'integer', description: 'discover 的最少作品数（默认 2）' },
        includeUndated: { type: 'boolean', description: 'discover 是否纳入无发布时间的条目' },
        add: { type: 'boolean', description: 'discover 时是否自动添加可添加的候选' },
        role: { type: 'string', enum: ['my', 'self', 'benchmark'] }, group: { type: 'string' },
        note: { type: 'string' }, autoSync: { type: 'boolean' },
        sort: { type: 'string', enum: ['latest', 'recent', 'published', 'hot', 'interactions', 'viral', 'likes', 'comments', 'shares'] },
        sortBy: { type: 'string', enum: ['latest', 'recent', 'published', 'hot', 'interactions', 'viral', 'likes', 'comments', 'shares'] },
        limit: { type: 'integer' }, offset: { type: 'integer' }, refresh: { type: 'boolean' },
      },
      required: ['action'],
      additionalProperties: false,
    },
    output: { schema: OUTPUT_SCHEMA, render: renderValue },
    execute: wrap(async (args) => {
      const action = args.action ?? 'list'
      if (action === 'list') return { ok: true, data: await services.accounts.list({ role: args.role, platform: args.platform, group: args.group }) }
      if (action === 'get') return { ok: true, data: services.accounts.get(args.id) }
      if (action === 'add') return { ok: true, data: await services.accounts.add(args) }
      if (action === 'update') return { ok: true, data: await services.accounts.update(args.id, args) }
      if (action === 'sync') return { ok: true, data: await services.accounts.sync({ id: args.id, accountId: args.accountId, platform: args.platform, limit: args.limit }) }
      if (action === 'status') {
        if (args.platform) return { ok: true, data: await services.accounts.status(args.platform) }
        return { ok: true, data: await services.accounts.status(null) }
      }
      if (action === 'login') return { ok: true, data: await services.accounts.login(args.platform) }
      if (action === 'logout') return { ok: true, data: await services.accounts.logout(args.platform) }
      if (action === 'remove') return { ok: true, data: await services.accounts.remove(args.id) }
      if (action === 'benchmark') return { ok: true, data: await services.accounts.benchmark({ group: args.group, refresh: args.refresh === true }) }
      if (action === 'refresh') return { ok: true, data: await services.accounts.refreshBenchmark(args.id, { limit: args.limit }) }
      if (action === 'works') return { ok: true, data: services.accounts.works(args.id, { sort: args.sort ?? args.sortBy, limit: args.limit, offset: args.offset }) }
      if (action === 'snapshots') return { ok: true, data: services.accounts.snapshots(args.id, { limit: args.limit }) }
      if (action === 'discover') return { ok: true, data: await services.accounts.discover({
        domainId: args.domainId ?? null,
        keyword: args.keyword ?? null,
        platforms: args.platforms ?? args.platform ?? null,
        keywords: args.keywords ?? null,
        windowHours: args.windowHours ?? undefined,
        minWorks: args.minWorks ?? undefined,
        limit: args.limit,
        includeUndated: args.includeUndated === true,
        add: args.add === true,
      }) }
      if (action === 'analyze') return { ok: true, data: await services.accounts.analyze(args.id ?? args.accountId, { refresh: args.refresh === true }) }
      if (action === 'baseline') return { ok: true, data: services.accounts.baseline() }
      return { ok: false, error: { code: 'INVALID_INPUT', message: `unknown action: ${action}` } }
    }),
  }

  const signalsTool = {
    name: 'topicbar_signals',
    description: '情报信号（只做选题、不创作）：clusters 跨平台共振簇、rising 升温趋势、quality 采集质量报告、suggestions 旧版灵感参考；旧订阅与收件箱动作（subscriptions/subscribe/update_subscription/unsubscribe/backfill/inbox/unread/mark_hit）保留别名并映射到领域（domains），新调用请用 topicbar_profile 的 domains/create_domain/update_domain/delete_domain/backfill_domain 与 topicbar_hot 的领域流/mark；偏好与反馈动作（profile/preferences/feedback*/rules/set_rule/delete_rule）保留别名，新调用请用 topicbar_profile。',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: [
            'subscriptions', 'subscribe', 'update_subscription', 'unsubscribe', 'backfill',
            'inbox', 'unread', 'mark_hit',
            'clusters', 'rising', 'quality', 'suggestions',
            'profile', 'feedback', 'feedback_list', 'delete_feedback', 'clear_feedback',
            'rules', 'set_rule', 'delete_rule',
          ],
        },
        id: { type: 'string' },
        subscriptionId: { type: 'string' },
        itemId: { type: 'string' },
        materialId: { type: 'string' },
        topicId: { type: 'string' },
        name: { type: 'string' },
        rule: { type: 'string', description: 'TrendRadar 风格词组规则：普通词、+必须词、!/-排除词、双引号短语' },
        keyword: { type: 'string' },
        platforms: { type: 'array', items: { type: 'string' } },
        enabled: { type: 'boolean' },
        maxHitsPerRun: { type: 'integer' },
        state: { type: 'string', enum: ['unread', 'read', 'saved', 'dismissed'] },
        windowHours: { type: 'integer' },
        minPlatforms: { type: 'integer' },
        platform: { type: 'string' },
        category: { type: 'string' },
        includeHidden: { type: 'boolean' },
        signalAction: { type: 'string', enum: ['save', 'adopt', 'edit', 'tag', 'dismiss', 'mark_used'] },
        facet: { type: 'string', enum: ['keyword', 'author', 'tag', 'platform'] },
        value: { type: 'string' },
        scope: { type: 'string' },
        stance: { type: 'string', enum: ['boost', 'demote', 'hide'] },
        note: { type: 'string' },
        limit: { type: 'integer' },
        offset: { type: 'integer' },
      },
      required: ['action'],
      additionalProperties: true,
    },
    output: { schema: OUTPUT_SCHEMA, render: renderValue },
    execute: wrap(async (args) => {
      const a = args.action
      if (a === 'subscriptions') return { ok: true, data: services.subscriptions.list({ enabledOnly: args.enabled === true }) }
      if (a === 'subscribe') return { ok: true, data: services.subscriptions.create(args) }
      if (a === 'update_subscription') return { ok: true, data: services.subscriptions.update(args.id ?? args.subscriptionId, args) }
      if (a === 'unsubscribe') return { ok: true, data: services.subscriptions.remove(args.id ?? args.subscriptionId) }
      if (a === 'backfill') return { ok: true, data: services.subscriptions.backfill(args.id ?? args.subscriptionId, args) }
      if (a === 'inbox') return { ok: true, data: services.subscriptions.inbox(args) }
      if (a === 'unread') return { ok: true, data: services.subscriptions.unreadCount(args) }
      if (a === 'mark_hit') return { ok: true, data: services.subscriptions.markHit(args) }
      if (a === 'clusters') return { ok: true, data: services.signals.clusters(args) }
      if (a === 'rising') return { ok: true, data: services.signals.rising(args) }
      if (a === 'quality') return { ok: true, data: services.signals.qualityReport() }
      if (a === 'suggestions') return { ok: true, data: services.signals.suggestions(args) }
      if (a === 'profile') return { ok: true, data: services.signals.profile() }
      if (Object.hasOwn(profileHumanActions, a)) return { ok: true, data: profileHumanActions[a](args) }
      return { ok: false, error: { code: 'INVALID_INPUT', message: `unknown action: ${a}` } }
    }),
  }

  return [settingsTool, profileTool, hotTool, searchTool, readTool, libraryTool, topicsTool, accountsTool, signalsTool]
}
