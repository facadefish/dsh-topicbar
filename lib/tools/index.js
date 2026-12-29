// TopicBar Agent 工具（8 个工具：settings / hot / search / read / library / topics / accounts / signals）。
import { toErrorEnvelope } from '../domain/errors.js'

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

export function createToolDefinitions({ services }) {
  const settingsTool = {
    name: 'topicbar_settings',
    description: '选题吧设置与诊断：get/set/health/export；diagnostics 聚合诊断；cleanup 清理缓存/日志（需 confirm）；backups 列出备份；backup 立即备份；restore 恢复备份（需 confirm）；export-all 全量 zip（小包返回 base64，大包建议走 HTTP /topicbar/api/export）；import 导入全量 zip（base64，仅空库）。',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['get', 'set', 'health', 'export', 'diagnostics', 'cleanup', 'backups', 'backup', 'restore', 'export-all', 'import'], description: '操作' },
        patch: {
          type: 'object',
          properties: {
            uiPrefs: { type: 'object', description: '运行期 UI 偏好' },
            rateLimitProfile: { type: 'string', enum: ['conservative', 'standard', 'loose'], description: '限速档' },
            disabledSources: { type: 'array', items: { type: 'string' }, description: '停用的来源 ID（热榜、搜索、读取均生效）' },
            autoSync: { type: 'boolean', description: '允许自动同步账号' },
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

  const hotTool = {
    name: 'topicbar_hot',
    description: '选题吧热榜：读取缓存条目；refresh=true 时先刷新公开热榜源再返回最新缓存。支持平台/来源/分类/关键词筛选与排序分页。',
    parameters: {
      type: 'object',
      properties: {
        platform: { type: 'string', description: '按平台筛选' },
        source: { type: 'string', description: '按来源 ID 筛选' },
        category: { type: 'string', description: '按来源分类筛选' },
        keyword: { type: 'string', description: '按标题关键词筛选' },
        sort: { type: 'string', enum: ['rank', 'latest', 'heat'], description: '排序：rank 榜单、latest 最新、heat 热度' },
        page: { type: 'integer', minimum: 1, description: '页码（默认 1）' },
        pageSize: { type: 'integer', minimum: 1, maximum: 100, description: '每页条数（默认 20）' },
        limit: { type: 'integer', minimum: 1, maximum: 100, description: '返回条数（默认 20）' },
        refresh: { type: 'boolean', description: '是否先刷新再读取' },
      },
      additionalProperties: false,
    },
    output: { schema: OUTPUT_SCHEMA, render: renderValue },
    execute: wrap(async (args) => {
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
      if (args.refresh) refresh = await services.hot.refresh({ platform: filters.platform, source: filters.source, force: true })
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
        limit: { type: 'integer', minimum: 1, maximum: 50, description: '每页条数（默认 10）' },
        page: { type: 'integer', minimum: 1, description: '页码（默认 1）' },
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
    description: '选题吧公开阅读：按 URL（或已存在的 itemId）读取公开文章/视频正文，可顺手收藏到素材库。',
    parameters: {
      type: 'object',
      properties: {
        url: { type: 'string', description: '要读取的公开 URL（与 itemId 二选一）' },
        itemId: { type: 'string', description: '已有条目 id（与 url 二选一）' },
        save: { type: 'boolean', description: '读后保存到素材库' },
      },
      additionalProperties: false,
    },
    output: { schema: OUTPUT_SCHEMA, render: renderValue },
    execute: wrap(async (args, exec) => {
      const data = await services.read.read({ url: args.url, itemId: args.itemId, save: args.save === true, signal: exec?.signal })
      return { ok: true, data }
    }),
  }

  const libraryTool = {
    name: 'topicbar_library',
    description: '选题吧素材库：action=list/search/get/create(save)/upload/tag/update/delete/bulk/export/stats。bulk 时通过 bulkAction 指定子动作（delete/tag/addTags/removeTags/setType）。删除默认保留零引用文件，cascade=true 才实际删除。',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'search', 'get', 'create', 'save', 'upload', 'tag', 'update', 'delete', 'bulk', 'export', 'stats'] },
        bulkAction: { type: 'string', enum: ['delete', 'tag', 'addTags', 'add_tags', 'removeTags', 'remove_tags', 'setType', 'set_type'], description: 'action=bulk 时的具体操作' },
        id: { type: 'string' }, ids: { type: 'array', items: { type: 'string' } },
        itemId: { type: 'string' }, url: { type: 'string' }, title: { type: 'string' }, text: { type: 'string' }, note: { type: 'string' },
        tags: { type: 'array', items: { type: 'string' } }, query: { type: 'string' }, q: { type: 'string' },
        type: { type: 'string' }, tag: { type: 'string' }, platform: { type: 'string' },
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
        tag: args.tag, type: args.type, platform: args.platform, from: args.from ?? args.dateFrom, to: args.to ?? args.dateTo,
        sort: args.sort, limit: args.limit, offset: args.offset,
      }) }
      if (action === 'get') return { ok: true, data: services.library.get(args.id ?? args.materialId) }
      if (action === 'stats') return { ok: true, data: { ...services.library.stats(), tags: services.library.listTags() } }
      if (action === 'create' || action === 'save') {
        if (args.url) {
          const readData = await services.read.read({
            url: args.url,
            save: true,
            ...(args.note !== undefined ? { note: args.note } : {}),
            ...(args.tags !== undefined ? { tags: args.tags } : {}),
          })
          return { ok: true, data: readData }
        }
        if (args.text !== undefined || args.textContent !== undefined) return { ok: true, data: services.library.createText(args) }
        if (args.itemId) return { ok: true, data: services.library.favoriteItem({ itemId: args.itemId, note: args.note ?? null, tags: args.tags ?? null }) }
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
    description: '选题吧选题看板：action=list/get/create/generate/update/status/evidence/evidence-update/evidence-delete/stats/export。创建必须带至少一条证据；由素材生成选题卡，每条带证据与四维评分。',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'get', 'create', 'generate', 'update', 'status', 'evidence', 'evidence-update', 'evidence-delete', 'stats', 'export'] },
        id: { type: 'string' }, evidenceId: { type: 'integer' }, title: { type: 'string' }, platform: { type: 'string' }, status: { type: 'string' },
        materialIds: { type: 'array', items: { type: 'string' } }, count: { type: 'integer' },
        keywords: { type: 'array', items: { type: 'string' } }, itemId: { type: 'string' }, materialId: { type: 'string' },
        quote: { type: 'string' }, angle: { type: 'string' }, audience: { type: 'string' }, rationale: { type: 'string' },
        tag: { type: 'string' }, from: { type: 'string' }, to: { type: 'string' },
        evidence: { type: 'array', items: { type: 'object', additionalProperties: true } },
        ids: { type: 'array', items: { type: 'string' } }, format: { type: 'string', enum: ['json', 'markdown', 'md', 'zip'] },
        limit: { type: 'integer' }, offset: { type: 'integer' },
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
    description: '选题吧账号与对标：action=list/get/add/update/sync/status/login/logout/remove/benchmark/refresh/works/snapshots。我的账号通过登录会话同步；对标账号用主页链接/handle 公开读取（无需登录）；登录只打开窗口，不读取凭据。',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'get', 'add', 'update', 'sync', 'status', 'login', 'logout', 'remove', 'benchmark', 'refresh', 'works', 'snapshots'] },
        id: { type: 'string' }, accountId: { type: 'string' }, platform: { type: 'string' }, url: { type: 'string' }, handle: { type: 'string' },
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
      return { ok: false, error: { code: 'INVALID_INPUT', message: `unknown action: ${action}` } }
    }),
  }

  const signalsTool = {
    name: 'topicbar_signals',
    description: '情报信号、关键词订阅推送收件箱、跨平台共振簇、升温趋势、采集质量报告、创作者反馈与三态偏好规则（加权/降权/硬屏蔽）以及附带灵感参考。',
    input: {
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
      if (a === 'feedback') return { ok: true, data: services.signals.recordSignal({ ...args, action: args.signalAction ?? args.feedbackAction }) }
      if (a === 'feedback_list') return { ok: true, data: services.signals.listSignals({ action: args.signalAction, limit: args.limit, offset: args.offset }) }
      if (a === 'delete_feedback') return { ok: true, data: services.signals.deleteSignal(args.id) }
      if (a === 'clear_feedback') return { ok: true, data: services.signals.clearSignals() }
      if (a === 'rules') return { ok: true, data: services.signals.listRules({ scope: args.scope, stance: args.stance }) }
      if (a === 'set_rule') return { ok: true, data: services.signals.upsertRule(args) }
      if (a === 'delete_rule') return { ok: true, data: services.signals.deleteRule(args.id) }
      return { ok: false, error: { code: 'INVALID_INPUT', message: `unknown action: ${a}` } }
    }),
  }

  return [settingsTool, hotTool, searchTool, readTool, libraryTool, topicsTool, accountsTool, signalsTool]
}
