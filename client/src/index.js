// 选题吧 TopicBar — Client 源码（无 JSX，经 scripts/build-client.mjs 包成 __ModuleLoader__ 产物）。
const React = require('react')

const NS = 'topicbar'

const zh = {
  'meta.title': '选题吧',
  'app.offline': '当前处于离线状态：素材库、选题与导出仍可用；联网采集与搜索已暂停。',
  'topbar.searchPlaceholder': '搜索热点 / 关键词，回车搜索',
  'topbar.refresh': '刷新当前页',
  'topbar.settings': '设置',
  'nav.discover': '发现',
  'nav.search': '搜索',
  'nav.library': '素材',
  'nav.topics': '选题',
  'nav.benchmarks': '对标',
  'nav.accounts': '账号',
  'page.discover': '发现热点',
  'page.search': '搜索与阅读',
  'page.library': '素材',
  'page.topics': '选题',
  'page.benchmarks': '对标账号',
  'page.accounts': '我的账号',
  'page.settings': '设置',
  'search.formSubmit': '搜索',
  'search.placeholder': '输入关键词搜索公开内容',
  'search.platform': '平台',
  'search.allPlatforms': '全部平台',
  'search.sort.relevance': '相关度',
  'search.sort.latest': '最新',
  'search.sort.hot': '最热',
  'search.limit': '数量',
  'search.loading': '正在搜索…',
  'search.error': '搜索失败：',
  'search.empty': '没有找到结果。换一个关键词试试。',
  'search.resultCount': '共 {n} 条',
  'search.statusOk': '成功 {n}',
  'search.statusError': '失败',
  'search.needLogin': '需要登录',
  'search.loginLink': '去登录',
  'search.statusSkipped': '已跳过',
  'search.partial': '部分平台失败',
  'search.prev': '上一页',
  'search.next': '下一页',
  'search.page': '第 {p} 页',
  'search.read': '阅读',
  'search.pasteUrl': '粘贴链接',
  'search.pastePlaceholder': '粘贴文章或视频链接，回车读取',
  'search.openReader': '读取',
  'search.readError': '读取失败：',
  'search.readerTitle': '阅读',
  'search.close': '关闭',
  'search.author': '作者',
  'search.published': '发布时间',
  'search.fetched': '抓取时间',
  'search.viewOriginal': '查看原文',
  'search.merged': '同内容其他来源 {n} 条',
  'search.save': '收藏到素材库',
  'search.saved': '已收藏',
  'search.notePlaceholder': '备注（可选）',
  'search.tagsPlaceholder': '标签，用逗号分隔（可选）',
  'search.savedTags': '已保存标签：',
  'search.saveError': '收藏失败：',
  'search.noBody': '抓不到正文，已保存链接卡。',
  'library.title': '素材库',
  'library.subtitle': '收集素材、打标签，为选题做准备',
  'library.searchPlaceholder': '搜索素材标题或正文',
  'library.search': '搜索',
  'library.allTypes': '全部类型',
  'library.allTags': '全部标签',
  'library.type.text': '文本',
  'library.type.link': '链接',
  'library.type.file': '文件',
  'library.viewCards': '卡片',
  'library.viewList': '列表',
  'library.newText': '新建文本',
  'library.upload': '上传文件',
  'library.pasteUrl': '粘贴链接',
  'library.pastePlaceholder': '粘贴链接后读取并收藏',
  'library.selected': '已选 {n} 项',
  'library.bulkDelete': '批量删除',
  'library.bulkTag': '批量加标签',
  'library.cancel': '取消选择',
  'library.detail': '详情',
  'library.delete': '删除',
  'library.empty': '素材库还是空的。从搜索页收藏，或在上方新建文本/上传文件。',
  'library.loading': '正在加载素材…',
  'library.error': '加载失败：',
  'library.total': '共 {n} 条',
  'library.merged': '同内容其他收藏 {n} 条',
  'library.duplicate': '另有 {n} 条同内容',
  'library.titleField': '标题',
  'library.textField': '正文',
  'library.tagsField': '标签（逗号分隔）',
  'library.save': '保存',
  'library.uploading': '上传中…',
  'library.export': '导出素材',
  'library.note': '备注',
  'library.created': '创建时间',
  'library.tagPrompt': '输入标签（逗号分隔）',
  'library.bulkDone': '已处理 {n} 项',
  'library.platform': '平台',
  'library.allPlatforms': '全部平台',
  'library.dateFrom': '起始日期',
  'library.dateTo': '截止日期',
  'library.sort': '排序',
  'library.sort.created': '最新创建',
  'library.sort.updated': '最近更新',
  'library.sort.title': '标题排序',
  'library.sort.oldest': '最早创建',
  'library.bulkType': '改类型',
  'library.typePrompt': '输入目标类型（text / link / file）',
  'library.cascade': '同时删除文件',
  'library.cascadePrompt': '是否同时删除素材关联的物理文件？选择「取消」则只删除素材记录。',
  'library.deleteDone': '素材已删除',
  'library.uploadDetail': '上传附件',
  'library.assets': '附件',
  'library.typeField': '类型',
  'topics.title': '选题',
  'topics.subtitle': '素材 → 选题候选 → 证据与评分 → 状态流转',
  'topics.newPlaceholder': '输入选题标题，回车新建',
  'topics.new': '新建选题',
  'topics.generate': '从素材整理选题',
  'topics.generatePrompt': '素材 ID（逗号分隔；留空用最新素材）',
  'topics.generateDone': '已创建 {n} 条选题',
  'topics.empty': '暂无选题。可先新建，或从素材库整理。',
  'topics.loading': '正在加载选题…',
  'topics.error': '加载失败：',
  'topics.evidence': '证据',
  'topics.noEvidence': '暂无证据',
  'topics.score': '评分',
  'topics.dim.relevance': '相关度',
  'topics.dim.freshness': '新鲜度',
  'topics.dim.heat': '热度',
  'topics.dim.competition': '竞争度',
  'topics.status': '状态',
  'topics.stats': '复盘统计',
  'topics.total': '共 {n} 条',
  'topics.evidenceCount': '证据 {n} 条',
  'topics.status.idea': '灵感',
  'topics.status.researching': '调研中',
  'topics.status.ready': '可写',
  'topics.status.used': '已用',
  'topics.status.archived': '归档',
  'topics.exportJson': '导出 JSON',
  'topics.exportMarkdown': '导出 Markdown',
  'topics.exportZip': '导出 ZIP',
  'topics.filterPlatform': '平台',
  'topics.filterTag': '标签',
  'topics.allPlatforms': '全部平台',
  'topics.allTags': '全部标签',
  'topics.dateFrom': '起始日期',
  'topics.dateTo': '截止日期',
  'topics.selectEvidence': '选择证据素材（可多选）',
  'topics.evidenceQuote': '证据摘录（可选）',
  'topics.addEvidence': '补充证据',
  'topics.evidenceAdded': '证据已补充',
  'topics.needEvidence': '请至少选择一个素材作为证据',
  'topics.angle': '角度',
  'topics.audience': '受众',
  'topics.rationale': '理由',
  'topics.keywords': '关键词（逗号分隔）',
  'topics.edit': '编辑',
  'topics.save': '保存',
  'topics.coverage': '素材覆盖率 {n}%',
  'placeholder.soon': 'M1 骨架已就绪，该模块将在后续里程碑开放。',
  'discover.subtitle': '公开热榜，本地缓存，每 30 分钟自动刷新',
  'discover.refresh': '刷新热榜',
  'discover.refreshing': '正在刷新…',
  'discover.loading': '正在加载热榜…',
  'discover.empty': '暂无可显示的热榜。点击「刷新热榜」拉取公开数据。',
  'discover.error': '加载失败：',
  'discover.category': '分类',
  'discover.platform': '平台',
  'discover.all': '全部',
  'discover.sort': '排序',
  'discover.sort.rank': '榜单顺序',
  'discover.sort.latest': '最新发布',
  'discover.sort.heat': '热度优先',
  'discover.sources': '来源状态',
  'discover.total': '共 {n} 条',
  'discover.cooling': '冷却至 {t}',
  'discover.cooldownLeft': '冷却剩余 {s} 秒',
  'discover.favorite': '收藏',
  'discover.favorited': '已收藏',
  'discover.favoriteError': '收藏失败：',
  'discover.refreshError': '刷新失败：',
  'discover.failureTitle': '来源异常',
  'discover.retry': '重试',
  'discover.unknownError': '未知错误',
  'discover.prev': '上一页',
  'discover.next': '下一页',
  'discover.page': '第 {p} 页',
  'settings.title': '设置',
  'settings.health': '健康检查',
  'settings.loading': '加载中…',
  'settings.error': '无法读取设置：',
  'settings.sectionRuntime': '运行状态',
  'settings.version': '版本',
  'settings.db': '数据库',
  'settings.dbPath': '数据库路径',
  'settings.schema': 'Schema 版本',
  'settings.fts': '全文索引',
  'settings.node': 'Node 版本',
  'settings.uptime': '运行时长（秒）',
  'settings.sectionStorage': '存储',
  'settings.sectionCollect': '采集',
  'settings.sectionAccount': '账号',
  'settings.sectionUi': '界面',
  'settings.sectionDiagnostics': '诊断',
  'settings.refresh': '刷新',
  'settings.save': '保存设置',
  'settings.saved': '设置已保存',
  'settings.dataDir': '数据目录',
  'settings.dbSize': '数据库大小',
  'settings.files': '文件数',
  'settings.retention': '保留天数（只读）',
  'settings.retentionHint': '保留天数为 0 时不自动清理抓取缓存；日志保留 30 天。',
  'settings.backups': '备份',
  'settings.backupCreate': '立即备份',
  'settings.backupRestore': '恢复',
  'settings.backupEmpty': '暂无备份。',
  'settings.backupCreated': '已创建备份：{name}',
  'settings.backupRestored': '已恢复备份：{name}',
  'settings.restoreConfirm': '确认从备份 {name} 恢复？当前数据库将被替换。',
  'settings.exportAll': '全量导出',
  'settings.import': '导入',
  'settings.importHint': '仅空库可导入 zip 全量包；导入会替换当前数据。',
  'settings.importConfirm': '确认导入全量 zip 包？当前数据将被替换。',
  'settings.cleanup': '清理',
  'settings.cleanupCache': '清理缓存',
  'settings.cleanupLogs': '清理日志',
  'settings.cleanupConfirm': '确认清理抓取缓存？素材、选题与账号不会被删除。',
  'settings.cleanupLogsConfirm': '确认删除本地日志文件？',
  'settings.storageStatsTitle': '分层存储统计（只读）',
  'settings.storageStatsCache': '抓取缓存（可清理）',
  'settings.storageStatsCacheValue': '{rows} 条可清理记录（字节未知，删除行不等于磁盘释放）',
  'settings.storageStatsLogs': '日志文件（可清理）',
  'settings.storageStatsBackups': '本地备份（仅展示）',
  'settings.storageStatsBrowser': '浏览器会话目录（仅展示，不读内容）',
  'settings.storageStatsProtected': '受保护数据永不自动清理：素材、选题、证据、历史记录、账号、快照、领域命中。',
  'settings.storageStatsMissing': '未创建',
  'settings.storageStatsUnavailable': '暂不可用',
  'library.batchImport': '批量导入历史文章',
  'library.batchImporting': '批量导入中…',
  'library.batchImportDone': '已导入 {created} 篇，重复跳过 {dup}，冲突（普通素材）跳过 {conflict}，失败 {failed}',
  'library.batchImportDateHints': '时间来源提示 {n} 条',
  'library.batchImportClientSkipped': '客户端跳过非 UTF-8 或不可读文件 {n} 个',
  'methods.extendTitle': '个人选题规则扩展说明',
  'methods.extendBody': '插件只内置 3 个选题方法技能，不设第二技能市场或 save_skill。个人偏好、行业口径与历史选题纪律请写在「定位 → 备注」，或放入 DSH 原生用户技能目录。',
  'login.goAccounts': '前往账号页登录',
  'login.domainSkippedHint': '以下领域上次搜索因未登录跳过：{names}',
  'login.discoverNotLoggedInHint': '部分平台当前未登录：{platforms}。可前往账号页登录后重试。',
  'quick.title': '快捷面板（Ctrl+K / ⌘+K）',
  'quick.placeholder': '输入关键词做本地筛选/显式搜索，或粘贴链接显式读取收藏',
  'quick.localHint': '默认仅本地筛选；点击按钮或回车显式提交后才联网搜索或读取链接。',
  'quick.submitSearch': '显式联网搜索',
  'quick.submitRead': '读取并收藏链接',
  'quick.close': '关闭',
  'quick.localMatches': '本地命中（素材 {m} / 最近 5 条选题中 {t}）',
  'quick.dupUrl': '该链接已在素材库中（可打开素材库查看）',
  'settings.cleaned': '已清理：{n} 条',
  'settings.refreshInterval': '刷新间隔（分钟）',
  'settings.maxConcurrency': '并发数',
  'settings.rateLimit': '限速档位',
  'settings.rate.loose': '宽松',
  'settings.rate.standard': '标准',
  'settings.rate.conservative': '保守',
  'settings.sources': '来源开关',
  'settings.sourcesHint': '取消勾选后该来源不参与刷新。',
  'settings.cooldowns': '冷却中的平台',
  'settings.cooldownNone': '当前没有冷却中的平台。',
  'settings.release': '解除冷却',
  'settings.releaseConfirm': '确认解除 {platform} 的冷却？',
  'settings.released': '已解除冷却',
  'settings.autoSync': '自动同步已登录账号（每 30 分钟）',
  'settings.myAccounts': '我的账号',
  'settings.noAccounts': '暂无账号，请到账号页登录。',
  'settings.logout': '退出登录',
  'settings.logoutConfirm': '确认退出 {name} 的登录态？',
  'settings.clearLocal': '清除本地登录态',
  'settings.accountPool': '账号池（P1 规划中，当前关闭）',
  'settings.openAccounts': '打开账号页',
  'settings.theme': '主题跟随 DeepSeek Harness 明暗主题。',
  'settings.language': '语言：{lang}',
  'settings.langZh': '中文',
  'settings.langEn': 'English（骨架）',
  'settings.sourceHealth': '来源健康',
  'settings.totalSources': '来源总数',
  'settings.enabledSources': '已启用',
  'settings.failingSources': '异常来源',
  'settings.recentRuns': '最近抓取',
  'settings.recentErrors': '最近错误',
  'settings.logs': '最近日志',
  'settings.logFiles': '日志文件',
  'settings.noRuns': '暂无抓取记录。',
  'settings.events': '事件流',
  'settings.noEvents': '暂无系统事件。',
  'settings.runStatus': '状态',
  'settings.runSource': '来源',
  'settings.runCount': '条数',
  'settings.runTime': '时间',
  'settings.errorLogNone': '暂无错误日志。',
  'settings.savedAt': '操作完成',
  'settings.working': '处理中…',
  'platform.bilibili': 'B站',
  'platform.zhihu': '知乎',
  'platform.weibo': '微博',
  'platform.xiaohongshu': '小红书',
  'platform.douyin': '抖音',
  'platform.wechat': '公众号',
  'platform.x': 'X',
  'platform.kuaishou': '快手',
  'accounts.subtitle': '登录后同步资料与作品；每个平台使用独立浏览器配置，退出只清除该平台。',
  'accounts.loading': '正在加载账号…',
  'accounts.error': '加载账号失败：',
  'accounts.retry': '重试',
  'accounts.state.logged_in': '已登录',
  'accounts.state.logged_out': '未登录',
  'accounts.state.expired': '登录已失效',
  'accounts.state.failed': '检测失败',
  'accounts.state.pending': '等待登录',
  'accounts.state.unknown': '状态未知',
  'accounts.verified': '已认证',
  'accounts.followers': '粉丝',
  'accounts.works': '作品',
  'accounts.lastSync': '最近同步',
  'accounts.neverSynced': '尚未同步',
  'accounts.cooldown': '冷却剩余 {t}',
  'accounts.login': '登录',
  'accounts.relogin': '重新登录',
  'accounts.loggingIn': '等待登录中…',
  'accounts.loggingOut': '退出中…',
  'accounts.sync': '同步',
  'accounts.syncing': '同步中…',
  'accounts.logout': '退出登录',
  'accounts.loginHint': '已在独立浏览器窗口打开 {platform} 登录页。请在窗口中手动完成登录；检测成功后会同步账号并自动关闭窗口。插件不会读取你的密码或 Cookie。',
  'accounts.loginSuccess': '{platform} 登录成功，账号已同步。',
  'accounts.loginClosed': '登录窗口已关闭，尚未检测到登录态。',
  'accounts.loginFailed': '登录状态检测失败，请重新登录或稍后重试。',
  'accounts.loginTimeout': '等待登录超时，请重新点击登录。',
  'accounts.syncSuccess': '同步完成，作品 {n} 条。',
  'accounts.syncPartial': '已同步，但有 {n} 项失败。',
  'accounts.syncFailed': '同步失败：',
  'accounts.logoutConfirm': '确认退出 {platform} 登录？将关闭该平台浏览器并清除其本地登录配置，不影响其他平台。',
  'accounts.logoutSuccess': '已退出 {platform} 登录。',
  'accounts.actionError': '操作失败：',
  'accounts.noBrowser': '未检测到可用的系统 Chrome/Edge。账号登录/同步、微博/小红书公开对标与需要浏览器的作品读取暂不可用；公开热榜/搜索以及 B站/抖音/X 的公开资料仍可用。',
  'errors.offline': '当前网络离线，联网采集与搜索不可用；本地素材、选题与导出仍可用。',
  'errors.notLoggedIn': '登录已失效或尚未登录，请点击登录后重试。',
  'errors.rateLimited': '平台限流或触发风控，请稍后重试或降低同步频率。',
  'errors.platformLimited': '该平台暂不支持此公开能力，请改用登录态或其他平台。',
  'errors.network': '网络请求失败，请检查网络或代理后重试。',
  'errors.conflict': '该账号与现有记录冲突，请检查是否已添加为“我的账号”或对标账号。',
  'errors.notFound': '账号不存在或已被删除，请刷新列表。',
  'errors.invalidInput': '输入内容不符合要求，请检查后重试。',
  'errors.sourceDown': '上游平台暂时不可用，请稍后重试。',
  'errors.parseError': '平台返回内容无法解析，请稍后重试或刷新。',
  'accounts.noSync': '该平台不提供资料与作品同步。',
  'accounts.limitations': '平台限制',
  'accounts.partialErrors': '部分失败',
  'accounts.lastError': '最近错误',
  'accounts.empty': '还没有我的账号。请选择下方平台并点击「登录」。',
  'benchmarks.subtitle': '对标账号无需登录，通过平台公开入口读取资料与最近作品；实际条数以平台公开上限为准。',
  'benchmarks.add': '添加对标账号',
  'benchmarks.platform': '平台',
  'benchmarks.target': '主页链接或 handle',
  'benchmarks.targetPlaceholder': '输入公开主页链接或账号 ID',
  'benchmarks.group': '分组',
  'benchmarks.groupPlaceholder': '分组（可选，默认未分组）',
  'benchmarks.note': '备注',
  'benchmarks.notePlaceholder': '备注（可选）',
  'benchmarks.submit': '添加并读取',
  'benchmarks.adding': '正在读取公开资料…',
  'benchmarks.cancel': '取消',
  'benchmarks.addSuccess': '已添加对标账号。',
  'benchmarks.addError': '添加失败：',
  'benchmarks.loading': '正在加载对标账号…',
  'benchmarks.error': '加载失败：',
  'benchmarks.empty': '还没有对标账号。添加一个同赛道账号，查看资料、作品与爆款标记。',
  'benchmarks.emptyGroup': '该分组暂无账号。',
  'benchmarks.allGroups': '全部',
  'benchmarks.ungrouped': '未分组',
  'benchmarks.refresh': '刷新',
  'benchmarks.refreshing': '刷新中…',
  'benchmarks.refreshAll': '刷新全部',
  'benchmarks.refreshAllHint': '正在刷新全部对标账号（可能需要几分钟）…',
  'benchmarks.refreshSuccess': '刷新完成：成功 {ok}，失败 {fail}。',
  'benchmarks.refreshFailed': '刷新失败：',
  'benchmarks.remove': '移除',
  'benchmarks.removeConfirm': '确认移除对标账号「{name}」？已抓取的素材与快照不会被删除。',
  'benchmarks.removeSuccess': '已移除此对标账号。',
  'benchmarks.edit': '编辑分组/备注',
  'benchmarks.editTitle': '编辑分组与备注',
  'benchmarks.save': '保存',
  'benchmarks.saveSuccess': '已更新分组与备注。',
  'benchmarks.updateError': '更新失败：',
  'benchmarks.followers': '粉丝',
  'benchmarks.worksCount': '作品',
  'benchmarks.viralCount': '爆款',
  'benchmarks.lastSync': '最近同步',
  'benchmarks.limitations': '平台限制',
  'benchmarks.lastError': '最近错误',
  'benchmarks.works': '作品',
  'benchmarks.worksLoading': '正在加载作品…',
  'benchmarks.worksError': '作品加载失败：',
  'benchmarks.worksEmpty': '暂无作品；刷新后通过公开入口读取。',
  'benchmarks.worksTotal': '共 {n} 条作品',
  'benchmarks.sort': '排序',
  'benchmarks.sort.latest': '最新发布',
  'benchmarks.sort.hot': '互动量',
  'benchmarks.sort.likes': '点赞数',
  'benchmarks.sort.viral': '爆款等级',
  'benchmarks.snapshots': '粉丝/作品趋势',
  'benchmarks.snapshotsLoading': '正在加载趋势…',
  'benchmarks.snapshotsError': '趋势加载失败：',
  'benchmarks.snapshotsEmpty': '暂无快照；每次同步后会记录每日快照。',
  'benchmarks.seriesFollowers': '粉丝',
  'benchmarks.seriesPosts': '作品',
  'benchmarks.viralLabel': '爆款等级',
  'benchmarks.viral.sampleLow': '样本不足',
  'benchmarks.viral.dataLow': '数据偏低',
  'benchmarks.viral.normal': '普通',
  'benchmarks.viral.potential': '潜力',
  'benchmarks.viral.viral': '爆款',
  'benchmarks.viral.max': '现象级',
  'benchmarks.stats.likes': '赞 {n}',
  'benchmarks.stats.comments': '评 {n}',
  'benchmarks.stats.favorites': '收藏 {n}',
  'benchmarks.stats.shares': '转发 {n}',
  'benchmarks.stats.views': '浏览 {n}',
  'benchmarks.interactions': '互动 {n}',
  'benchmarks.targetHint.bilibili': '示例：https://space.bilibili.com/12345678 或数字 mid',
  'benchmarks.targetHint.weibo': '示例：https://weibo.com/u/1234567890 或数字 uid',
  'benchmarks.targetHint.douyin': '示例：https://www.douyin.com/user/<secUid> 或 secUid',
  'benchmarks.targetHint.x': '示例：https://x.com/handle 或 @handle',
  'benchmarks.targetHint.xiaohongshu': '需小红书公开主页 URL（含 xsec_token）：https://www.xiaohongshu.com/user/profile/<id>?...',
  'benchmarks.platformNote': '公开入口可用平台：B站、微博、抖音、X、小红书；知乎/公众号/快手暂无公开对标入口。',
  'benchmarks.openProfile': '打开主页',
  'benchmarks.updatedAt': '更新于 {t}',
  'benchmarks.chartScaleNote': '两条曲线各自按自身范围缩放，具体数值见上方标签。',
  'benchmarks.targetRequired': '请输入主页链接或 handle。',
  'benchmarks.untitled': '未命名作品',
  'nav.settings': '设置',
  'common.retry': '重试',
  'common.cancel': '取消',
  'common.close': '关闭',
  'guide.title': '三步开始用选题吧',
  'guide.step1': '在「发现」看公开热榜，或在「搜索」按关键词找素材。',
  'guide.step2': '把感兴趣的内容收藏到「素材库」，补标签和备注。',
  'guide.step3': '在「选题」从素材整理候选，补证据、评分并推进状态。',
  'guide.dismiss': '知道了',
  'search.emptyAction': '重新搜索',
  'search.failedTitle': '失败原因',
  'library.needTag': '请先输入要添加的标签。',
  'library.needContent': '请输入标题或正文。',
  'library.needType': '请选择目标类型。',
  'library.saved': '素材已保存',
  'library.pasteSubmit': '读取并收藏',
  'library.bulkTagPlaceholder': '标签（逗号分隔）',
  'library.bulkTypePlaceholder': '目标类型',
  'library.bulkDeleteConfirm': '确认删除选中的素材记录？',
  'library.deleteConfirm': '确认删除该素材？此操作不可撤销。',
  'library.deleteRecordsOnly': '仅删除记录',
  'library.deleteRecordsAndFiles': '同时删除文件',
  'topics.needTitle': '请输入选题标题。',
  'topics.created': '选题已创建',
  'topics.moved': '状态已更新',
  'topics.generateHint': '勾选素材作为选题来源（可多选）；不选则使用最新素材。',
  'nav.positioning': '定位',
  'page.positioning': '定位',
  'common.copy': '复制',
  'common.copied': '已复制',
  'common.copyFailed': '复制失败',
  'signals.rising.byMetric': '增速榜',
  'signals.rising.byRank': '排名跃升',
  'signals.rising.rise': '跃升 ',
  'signals.q.total': '来源总数',
  'signals.q.enabled': '已启用',
  'signals.q.healthy': '健康',
  'signals.q.failing': '失败',
  'signals.q.cooling': '冷却中',
  'signals.q.unrun': '未运行',
  'signals.q.fetched24h': '24 小时抓取',
  'signals.q.items': '条目',
  'signals.q.bodyRate': '正文覆盖率',
  'signals.q.multiRate': '多平台覆盖率',
  'signals.q.topFailing': '主要失败来源',
  'discover.signals.minPlatforms1': '单平台共振',
  'discover.signals.minPlatforms2': '跨平台共振',
  'common.cancel': '取消',
  'common.loading': '加载中…',
  'common.retry': '重试',
  'topics.materials': '素材',

  'discover.tab.domains': '领域',
  'discover.tab.hot': '热榜',
  'discover.tab.search': '搜索',
  'discover.tab.signals': '信号',
  'discover.signals.clusters': '共振',
  'discover.signals.rising': '升温',
  'discover.signals.quality': '采集质量',
  'signals.subtitle': '跨平台共振、升温话题与采集质量。',
  'signals.empty': '暂无信号',
  'signals.qualityTitle': '采集质量',
  'signals.qualityEmpty': '暂无运行记录',
  'signals.quality.errorRate': '错误率',
  'signals.quality.avgDuration': '平均耗时',
  'signals.quality.runs': '运行次数',
  'signals.quality.errors': '错误次数',
  'domains.title': '我的领域',
  'domains.subtitle': '按领域规则持续筛选内容，未读命中汇总到收件箱。',
  'domains.empty': '还没有领域，可从下方模板快速创建。',
  'domains.loading': '正在加载领域…',
  'domains.error': '领域加载失败',
  'domains.retry': '重试',
  'domains.createTitle': '新建领域',
  'domains.templatesTitle': '快捷模板',
  'domains.templatesEmpty': '暂无模板，可直接填写名称与规则创建。',
  'domains.name': '领域名称',
  'domains.namePh': '例如：AI 与科技',
  'domains.rule': '匹配规则',
  'domains.rulePh': '空格分隔关键词，! 前缀排除',
  'domains.platforms': '平台',
  'domains.platformsPh': '逗号分隔，留空表示全部平台',
  'domains.autoSearch': '自动搜索',
  'domains.enabled': '启用',
  'domains.enabledOff': '已停用',
  'domains.unread': '未读 {n}',
  'domains.unreadTotal': '未读合计：{n}',
  'domains.totalHits': '总命中 {n}',
  'domains.lastSearchedAt': '最近搜索',
  'domains.lastAttemptAt': '最近尝试',
  'domains.lastSearchStatus': '搜索状态',
  'domains.neverSearched': '尚未搜索',
  'domains.create': '创建领域',
  'domains.creating': '创建中…',
  'domains.created': '领域已创建',
  'domains.createError': '创建领域失败',
  'domains.edit': '编辑',
  'domains.editTitle': '编辑领域',
  'domains.save': '保存',
  'domains.saving': '保存中…',
  'domains.saved': '领域已保存',
  'domains.saveError': '保存领域失败',
  'domains.cancel': '取消',
  'domains.remove': '删除',
  'domains.removeConfirm': '删除领域「{name}」？领域内条目将不再展示，素材本身保留。',
  'domains.removed': '领域已删除',
  'domains.removeError': '删除领域失败',
  'domains.refresh': '立即搜索',
  'domains.refreshing': '搜索中…',
  'domains.refreshResult': '搜索完成：新增 {n} 条',
  'domains.refreshError': '立即搜索失败',
  'domains.backfill': '手动补扫',
  'domains.backfilling': '补扫中…',
  'domains.backfillResult': '补扫完成：扫描 {scanned}，命中 {matched}',
  'domains.backfillError': '补扫失败',
  'domains.feed': '收件箱',
  'domains.feedTitle': '领域收件箱',
  'domains.feedAll': '全部领域',
  'domains.feedEmpty': '暂无内容',
  'domains.feedLoading': '加载中…',
  'domains.feedError': '收件箱加载失败',
  'domains.filter.all': '全部',
  'domains.filter.unread': '未读',
  'domains.filter.read': '已读',
  'domains.filter.favorite': '已收藏',
  'domains.filter.ignored': '已忽略',
  'domains.state.unread': '未读',
  'domains.state.read': '已读',
  'domains.state.favorite': '已收藏',
  'domains.state.ignored': '已忽略',
  'domains.mark.read': '标记已读',
  'domains.mark.favorite': '收藏',
  'domains.mark.ignore': '忽略',
  'domains.mark.done': '已更新',
  'domains.markError': '更新状态失败',
  'domains.favorited': '已收藏为素材 · 素材 ID：{id}',
  'domains.favoritedNoId': '已收藏为素材',
  'domains.loadMore': '加载更多',
  'domains.feedDomain': '领域',
  'domains.status.ok': '正常',
  'domains.status.error': '失败',
  'domains.status.cooling': '冷却中',
  'domains.status.never': '未搜索',

  'library.origin': '来源类型',
  'library.origin.all': '全部',
  'library.origin.general': '一般素材',
  'library.origin.own': '我的历史文章',
  'library.origin.competitor': '竞品素材',
  'library.publishedAt': '发布时间',
  'library.platformPh': '如 bilibili、xiaohongshu、wechat',
  'library.bulk.origin': '设置来源',
  'library.bulk.setOrigin': '应用',
  'library.bulk.originDone': '已更新 {n} 条的来源',
  'library.bulk.originError': '设置来源失败',

  'topics.tab.candidates': '候选',
  'topics.tab.board': '看板',
  'topics.tab.methods': '方法',
  'topics.cand.title': '候选题',
  'topics.cand.loading': '正在加载候选…',
  'topics.cand.error': '候选加载失败',
  'topics.cand.empty': '暂无候选，可放宽时间窗或先在「发现」创建领域。',
  'topics.cand.retry': '重试',
  'topics.cand.window': '时间窗',
  'topics.cand.windowHours': '最近 {n} 小时',
  'topics.cand.domain': '领域',
  'topics.cand.platform': '平台',
  'topics.cand.allDomains': '全部领域',
  'topics.cand.allPlatforms': '全部平台',
  'topics.cand.includeUsed': '包含已用',
  'topics.cand.total': '共 {n} 条候选',
  'topics.cand.score': '评分',
  'topics.cand.sourceBonus': '来源加成',
  'topics.cand.reasons': '理由',
  'topics.cand.brief': '简报',
  'topics.cand.key': '关联 Key',
  'topics.cand.duplicate': '疑似重复：{title}',
  'topics.cand.add': '加入选题',
  'topics.cand.adding': '加入中…',
  'topics.cand.added': '已加入 {n} 条选题',
  'topics.cand.addError': '加入选题失败',
  'topics.cand.copyTitle': '复制标题',
  'topics.cand.ignore': '忽略',
  'topics.cand.ignored': '已忽略该候选',
  'topics.cand.ignoreError': '忽略失败',
  'topics.cand.pref.scoped': '范围偏好',
  'topics.cand.pref.boost': '偏好加权',
  'topics.cand.pref.demote': '偏好降权',
  'topics.cand.pref.hidden': '已隐藏',
  'topics.cand.evidenceCount': '证据 {n} 条',
  'topics.cand.platformCount': '平台 {n}',
  'topics.cand.itemCount': '条目 {n}',
  'topics.cand.bestRank': '最高排名 #{n}',
  'topics.kind.domain': '领域',
  'topics.kind.rising': '升温',
  'topics.kind.cluster': '共振',
  'topics.kind.benchmark': '对标',
  'topics.kind.material': '素材',
  'topics.ideation.title': '选题思考',
  'topics.ideation.open': '打开选题思考提示词',
  'topics.ideation.summary': '候选取样 {candidates} 条 · 历史选题 {history} 条 · 我的历史文章 {own} 条 · 领域空白 {gaps} 个',
  'topics.ideation.limits': '时间窗 {windowHours} 小时 · 候选上限 {candidateCap} 条 · 历史上限 {historyCap} 条 · 作品上限 {workCap} 篇',
  'topics.ideation.copy': '复制提示词',
  'topics.ideation.copied': '已复制提示词',
  'topics.ideation.copyFailed': '复制失败，请手动复制',
  'topics.ideation.raw': '查看原始上下文 JSON',
  'topics.ideation.hideRaw': '收起原始上下文 JSON',
  'topics.ideation.loading': '正在准备上下文…',
  'topics.ideation.error': '上下文加载失败',
  'topics.ideation.promptBody': '请使用选题技能 topicbar-topic-ideation 的方法：只能基于下列插件数据（热点与历史选题、我的历史文章）梳理候选题，不得编造或补写数据中没有的内容；逐条给出选题名、来源依据（热点/素材/对标作品）、领域/平台与评分理由，并标注重复或已用风险；只提出候选题建议，不得撰写正文，不自动建卡——经用户确认后由你调用 topicbar_topics 落卡。',
  'topics.ideation.gaps': '领域空白：{names}',
  'topics.ideation.noGaps': '各领域均有候选覆盖',
  'topics.ideation.overlaps': '重复/已用提醒 {n} 条',
  'topics.ideation.dataLabel': '上下文数据',
  'topics.board.explain': '查看拆解',
  'topics.board.hideExplain': '收起拆解',
  'topics.board.explainLoading': '正在计算拆解…',
  'topics.board.explainError': '拆解加载失败',
  'topics.board.stored': '已存评分 {score}',
  'topics.board.fresh': '当前重算 {score}',
  'topics.board.stale': '评分已过期，建议重算',
  'topics.board.version': '评分版本',
  'topics.board.briefSnapshot': '简报快照',
  'topics.board.reasons': '理由',
  'topics.board.recalc': '重算',
  'topics.board.recalcAll': '全部重算',
  'topics.board.recalcDone': '已重算 {n} 条',
  'topics.board.recalcError': '重算失败',
  'topics.board.delete': '删除',
  'topics.board.deleteConfirm': '删除选题「{title}」？',
  'topics.board.deleted': '选题已删除',
  'topics.board.deleteError': '删除选题失败',
  'topics.board.origin': '来源',
  'topics.board.usedAt': '已用于 {date}',
  'topics.board.domains': '领域',
  'topics.board.domainSource.domain': '领域命中',
  'topics.board.domainSource.profile': '画像平台',
  'topics.methods.title': '思考方法',
  'topics.methods.subtitle': '三个内置方法来沉淀候选、评审与对标分析。',
  'topics.methods.loading': '正在加载方法…',
  'topics.methods.error': '方法加载失败',
  'topics.methods.empty': '暂无方法',
  'topics.methods.back': '返回方法列表',
  'topics.methods.copyPrompt': '复制技能提示词',
  'topics.methods.copied': '已复制技能提示词',
  'topics.methods.copyFailed': '复制失败，请手动复制',
  'topics.methods.detailLoading': '正在加载方法正文…',
  'topics.methods.detailError': '方法正文加载失败',

  'benchmarks.tab.following': '已关注',
  'benchmarks.tab.discover': '找对标',
  'benchmarks.discover.title': '找对标',
  'benchmarks.discover.subtitle': '从作品数据中发现值得关注的作者，一键加入对标。',
  'benchmarks.discover.loading': '正在寻找对标…',
  'benchmarks.discover.error': '找对标失败',
  'benchmarks.discover.empty': '暂未发现合适作者，可调整关键词或平台。',
  'benchmarks.discover.retry': '重试',
  'benchmarks.discover.keywords': '关键词（可选）',
  'benchmarks.discover.limit': '数量',
  'benchmarks.discover.search': '开始寻找',
  'benchmarks.discover.add': '添加对标',
  'benchmarks.discover.adding': '添加中…',
  'benchmarks.discover.added': '已添加为对标',
  'benchmarks.discover.addError': '添加对标失败',
  'benchmarks.discover.needsUrl': '需补充主页链接',
  'benchmarks.discover.notAddable': '暂不可添加',
  'benchmarks.discover.works': '作品 {n} 篇',
  'benchmarks.discover.avg': '平均互动 {n}',
  'benchmarks.discover.reasons': '推荐理由',
  'benchmarks.discover.samples': '样例作品',
  'benchmarks.discover.status.ok': '正常',
  'benchmarks.discover.status.empty': '暂无数据',
  'benchmarks.discover.status.failed': '失败',
  'benchmarks.discover.status.not_logged_in': '未登录',
  'benchmarks.discover.status.cooling': '冷却中',
  'benchmarks.discover.status.unsupported': '不支持',
  'benchmarks.discover.platformStatus': '平台状态',
  'benchmarks.analyze.open': '分析',
  'benchmarks.analyze.refresh': '重新分析',
  'benchmarks.analyze.title': '账号分析',
  'benchmarks.analyze.loading': '正在分析…',
  'benchmarks.analyze.error': '账号分析失败',
  'benchmarks.analyze.cached': '缓存结果',
  'benchmarks.analyze.fresh': '最新分析',
  'benchmarks.analyze.sampleSize': '样本量 {n}',
  'benchmarks.analyze.sampleInsufficient': '样本量不足（{n} 篇），结论仅供参考',
  'benchmarks.analyze.avgMean': '平均互动 {n}',
  'benchmarks.analyze.avgMedian': '互动中位数 {n}',
  'benchmarks.analyze.viral': '爆款分布',
  'benchmarks.analyze.viralList': '爆款清单',
  'benchmarks.analyze.topTerms': '高频词',
  'benchmarks.analyze.clusters': '主题簇',
  'benchmarks.analyze.cadence': '更新节奏',
  'benchmarks.analyze.cadenceDetail': '平均间隔 {days} 天 · 共 {n} 篇',
  'benchmarks.analyze.cadenceNone': '更新节奏：暂无足够数据',
  'benchmarks.analyze.insights': '洞察',
  'benchmarks.analyze.none': '暂无可展示的分析结果',
  'benchmarks.analyze.works': '作品',
  'benchmarks.analyze.generatedAt': '分析时间',
  'benchmarks.baseline.title': '方向基线',
  'benchmarks.baseline.loading': '正在加载基线…',
  'benchmarks.baseline.empty': '暂无基线样本',
  'benchmarks.baseline.sample': '样本 {n} 篇',
  'benchmarks.baseline.avg': '平均互动 {n}',
  'benchmarks.baseline.terms': '高频词',
  'benchmarks.baseline.cadence': '更新节奏',
  'benchmarks.baseline.cadenceDays': '平均间隔 {days} 天',
  'benchmarks.baseline.cadenceNone': '更新节奏暂不可用',
  'benchmarks.baseline.accounts': '账号列表',
  'benchmarks.baseline.loadError': '基线加载失败',

  'accounts.baseline.title': '方向基线',
  'accounts.baseline.subtitle': '汇总已同步作品的互动与主题基线。',
  'accounts.baseline.sample': '样本量',
  'accounts.baseline.avg': '平均互动',
  'accounts.baseline.median': '互动中位数',
  'accounts.baseline.terms': '高频词',
  'accounts.baseline.cadence': '更新节奏',
  'accounts.baseline.cadenceDays': '平均间隔 {days} 天',
  'accounts.baseline.accounts': '纳入账号',
  'accounts.baseline.ownCount': '我的历史文章 {n} 篇',
  'accounts.baseline.empty': '暂无基线数据，先同步对标或导入我的历史文章。',
  'accounts.baseline.loading': '正在加载方向基线…',
  'accounts.baseline.error': '方向基线加载失败',

  'positioning.subtitle': '画像、领域、偏好规则与行为账本共同决定选题口径。',
  'positioning.profile.title': '账号画像',
  'positioning.profile.positioning': '定位',
  'positioning.profile.positioningPh': '一句话说明账号方向',
  'positioning.profile.audience': '受众',
  'positioning.profile.audiencePh': '目标读者或用户',
  'positioning.profile.platforms': '平台',
  'positioning.profile.platformsPh': '逗号分隔，如 bilibili, xiaohongshu',
  'positioning.profile.notes': '备注',
  'positioning.profile.notesPh': '禁忌、风格或其它说明',
  'positioning.profile.save': '保存画像',
  'positioning.profile.saving': '保存中…',
  'positioning.profile.saved': '画像已保存',
  'positioning.profile.error': '画像加载失败',
  'positioning.profile.saveError': '保存画像失败',
  'positioning.profile.loading': '正在加载画像…',
  'positioning.domains.title': '领域管理',
  'positioning.rules.title': '偏好规则',
  'positioning.rules.subtitle': '加权、降权或屏蔽特定作者、话题与关键词。',
  'positioning.rules.facet': '维度',
  'positioning.rules.facet.keyword': '关键词',
  'positioning.rules.facet.author': '作者',
  'positioning.rules.facet.tag': '标签',
  'positioning.rules.facet.platform': '平台',
  'positioning.rules.stance.boost': '加权',
  'positioning.rules.stance.demote': '降权',
  'positioning.rules.stance.hide': '屏蔽',
  'positioning.rules.rule': '规则词',
  'positioning.rules.rulePh': '如 +AI 或 -广告',
  'positioning.rules.scope': '范围（可选）',
  'positioning.rules.scopePh': '领域或平台，可留空',
  'positioning.rules.add': '新增规则',
  'positioning.rules.adding': '添加中…',
  'positioning.rules.added': '规则已添加',
  'positioning.rules.addError': '添加规则失败',
  'positioning.rules.remove': '删除',
  'positioning.rules.removed': '规则已删除',
  'positioning.rules.removeError': '删除规则失败',
  'positioning.rules.loadError': '规则加载失败',
  'positioning.rules.empty': '暂无偏好规则',
  'positioning.rules.loading': '正在加载规则…',
  'positioning.feedback.title': '行为账本',
  'positioning.feedback.subtitle': '记录你的喜欢、忽略与采纳动作，作为偏好依据。',
  'positioning.feedback.empty': '暂无行为记录',
  'positioning.feedback.loading': '正在加载行为记录…',
  'positioning.feedback.loadError': '行为记录加载失败',
  'positioning.feedback.clear': '清空记录',
  'positioning.feedback.clearConfirm': '清空全部行为记录？',
  'positioning.feedback.cleared': '已清空 {n} 条记录',
  'positioning.feedback.clearError': '清空失败',
  'positioning.feedback.item': '素材 {id}',
  'positioning.feedback.topic': '选题 {id}',
  'positioning.onboarding.open': '重新引导',
  'positioning.onboarding.title': '重新引导',
  'positioning.onboarding.desc': '三步重新设定画像并选择领域。',
  'positioning.onboarding.step.profile': '画像',
  'positioning.onboarding.step.platforms': '平台',
  'positioning.onboarding.step.domains': '领域',
  'positioning.onboarding.platformsPh': '逗号分隔平台 id',
  'positioning.onboarding.domains': '选择领域模板',
  'positioning.onboarding.noTemplates': '暂无模板，可直接创建领域。',
  'positioning.onboarding.next': '下一步',
  'positioning.onboarding.prev': '上一步',
  'positioning.onboarding.submit': '完成引导',
  'positioning.onboarding.submitting': '提交中…',
  'positioning.onboarding.done': '引导已保存',
  'positioning.onboarding.error': '提交引导失败',
  'positioning.onboarding.cancel': '取消',

  'settings.capabilities.title': '来源与能力',
  'settings.capabilities.loading': '正在加载能力视图…',
  'settings.capabilities.error': '能力视图加载失败',
  'settings.capabilities.sources': '来源列表',
  'settings.capabilities.platforms': '平台能力矩阵',
  'settings.capabilities.empty': '暂无来源',
  'settings.capabilities.source': '来源',
  'settings.capabilities.kind': '类型',
  'settings.capabilities.platform': '平台',
  'settings.capabilities.enabled': '启用',
  'settings.capabilities.health': '健康',
  'settings.capabilities.status.ok': '正常',
  'settings.capabilities.status.disabled': '已停用',
  'settings.capabilities.status.degraded': '降级',
  'settings.capabilities.status.cooling': '冷却中',
  'settings.capabilities.status.error': '异常',
  'settings.capabilities.cap.search': '搜索',
  'settings.capabilities.cap.read': '阅读',
  'settings.capabilities.cap.account': '账号',
  'settings.capabilities.cap.hot': '热榜',
  'settings.capabilities.cap.benchmark': '对标',
  'settings.capabilities.yes': '支持',
  'settings.capabilities.no': '不支持',
  'settings.capabilities.errCount': '错误 {n} 次',
  'settings.capabilities.lastError': '最近错误 {time}',
  'settings.capabilities.lastSuccess': '最近成功 {time}',
  'settings.capabilities.coolingUntil': '冷却至 {time}',
  'settings.capabilities.kind.hot': '热榜',
  'settings.capabilities.kind.search': '搜索',
  'settings.capabilities.kind.read': '阅读',
  'settings.capabilities.kind.account': '账号',
  'settings.capabilities.kind.benchmark': '对标',
  'settings.capabilities.auth.public': '公开',
  'settings.capabilities.auth.login': '需登录',
  'settings.capabilities.auth.none': '免登录',
  'settings.capabilities.cap.login': '登录',
  'settings.capabilities.cap.status': '状态',
  'settings.capabilities.cap.profile': '资料',
  'settings.capabilities.cap.works': '作品',
  'settings.capabilities.cap.favorites': '收藏',
  'library.origin.own_article': '我的历史文章',
  'library.originField': '来源类型',
  'library.originFilter': '全部来源',
  'library.platformField': '平台（可选）',
  'library.publishedAtField': '发布时间（可选，ISO）',
  'library.bulkOwn': '设为我的历史文章',
  'library.bulkGeneral': '设为一般素材',
  'settings.domainBudget': '领域搜索每日预算',
  'settings.domainBudgetHint': '1–200 的整数，限制领域自动搜索每天可执行次数。',
  'settings.domainBudgetInvalid': '每日预算需为 1–200 的整数',
  'settings.domainBudgetSaveError': '每日预算保存失败',
  'settings.domainBudgetSave': '保存预算',
  'settings.saveError': '设置保存失败',

  'accounts.tab.followed': '已关注',
  'accounts.tab.discover': '找对标',
  'accounts.baseline.retry': '重试',
  'accounts.analysis.analyze': '分析',
  'accounts.analysis.analyzing': '分析中…',
  'accounts.analysis.refresh': '强制刷新',
  'accounts.analysis.cached': '缓存',
  'accounts.analysis.fresh': '刚刚更新',
  'accounts.analysis.generatedAt': '分析时间',
  'accounts.analysis.sampleSize': '样本量',
  'accounts.analysis.insufficient': '样本不足（{n} 条），分析结果仅供参考',
  'accounts.analysis.workCount': '作品数 {n}',
  'accounts.analysis.median': '互动中位数',
  'accounts.analysis.mean': '互动均值',
  'accounts.analysis.max': '最高互动',
  'accounts.analysis.cadence': '更新节奏',
  'accounts.analysis.cadenceDays': '约 {days} 天一件',
  'accounts.analysis.cadenceNone': '样本不足，暂无节奏',
  'accounts.analysis.viral': '爆款分布',
  'accounts.analysis.topWorks': '爆款清单',
  'accounts.analysis.topTerms': '高频词',
  'accounts.analysis.topicClusters': '选题聚类',
  'accounts.analysis.insights': '洞察',
  'accounts.analysis.interactions': '互动',
  'accounts.analysis.error': '分析失败',
  'accounts.discover.subtitle': '按平台与关键词发现候选作者，确认后添加到对标',
  'accounts.discover.platforms': '平台',
  'accounts.discover.platformsPh': '如 xiaohongshu,bilibili（留空为全部）',
  'accounts.discover.keywords': '关键词',
  'accounts.discover.keywordsPh': '领域或题材关键词',
  'accounts.discover.limit': '数量',
  'accounts.discover.search': '搜索候选',
  'accounts.discover.searching': '搜索中…',
  'accounts.discover.loading': '加载中…',
  'accounts.discover.hint': '候选作者需公开可读，可一键添加为对标',
  'accounts.discover.status': '平台状态',
  'accounts.discover.status.cached': '缓存',
  'accounts.discover.status.ok': '正常',
  'accounts.discover.status.empty': '无结果',
  'accounts.discover.status.cooling': '冷却中',
  'accounts.discover.status.not_logged_in': '未登录',
  'accounts.discover.status.failed': '失败',
  'accounts.discover.status.unsupported': '不支持',
  'accounts.discover.empty': '暂无候选作者',
  'accounts.discover.error': '发现失败',
  'accounts.discover.reason': '推荐理由',
  'accounts.discover.sampleWorks': '样例作品',
  'accounts.discover.worksCount': '{n} 篇作品',
  'accounts.discover.add': '添加对标',
  'accounts.discover.adding': '添加中…',
  'accounts.discover.added': '已添加 {n} 个',
  'accounts.discover.addedOne': '已添加',
  'accounts.discover.addError': '添加失败',
  'accounts.discover.needsProfileUrl': '缺少主页链接，请手动补充',
  'accounts.discover.cannotAdd': '暂不支持一键添加',
  'accounts.discover.total': '共 {n} 个候选',
  'positioning.rules.stance': '立场',

  'footer.hint': '选题吧 · 本地优先',
}

const en = {
  'meta.title': 'TopicBar',
  'app.offline': 'Offline: library, topics, and export remain available; network collection and search are paused.',
  'topbar.searchPlaceholder': 'Search hot topics / keywords, press Enter',
  'topbar.refresh': 'Refresh current page',
  'topbar.settings': 'Settings',
  'nav.discover': 'Discover',
  'nav.search': 'Search',
  'nav.library': 'Library',
  'nav.topics': 'Topics',
  'nav.benchmarks': 'Benchmarks',
  'nav.accounts': 'Accounts',
  'page.discover': 'Discover',
  'page.search': 'Search & Read',
  'page.library': 'Library',
  'page.topics': 'Topics',
  'page.benchmarks': 'Benchmark Accounts',
  'page.accounts': 'My Accounts',
  'page.settings': 'Settings',
  'search.formSubmit': 'Search',
  'search.placeholder': 'Search public content by keyword',
  'search.platform': 'Platform',
  'search.allPlatforms': 'All platforms',
  'search.sort.relevance': 'Relevance',
  'search.sort.latest': 'Latest',
  'search.sort.hot': 'Hot',
  'search.limit': 'Limit',
  'search.loading': 'Searching…',
  'search.error': 'Search failed: ',
  'search.empty': 'No results. Try another keyword.',
  'search.resultCount': '{n} results',
  'search.statusOk': 'OK {n}',
  'search.statusError': 'failed',
  'search.needLogin': 'Login required',
  'search.loginLink': 'Go to login',
  'search.statusSkipped': 'skipped',
  'search.partial': 'Some platforms failed',
  'search.prev': 'Previous',
  'search.next': 'Next',
  'search.page': 'Page {p}',
  'search.read': 'Read',
  'search.pasteUrl': 'Paste link',
  'search.pastePlaceholder': 'Paste an article or video link, press Enter to read',
  'search.openReader': 'Read',
  'search.readError': 'Read failed: ',
  'search.readerTitle': 'Reader',
  'search.close': 'Close',
  'search.author': 'Author',
  'search.published': 'Published',
  'search.fetched': 'Fetched',
  'search.viewOriginal': 'Open original',
  'search.merged': '{n} other source(s) for this content',
  'search.save': 'Save to library',
  'search.saved': 'Saved',
  'search.notePlaceholder': 'Note (optional)',
  'search.tagsPlaceholder': 'Tags, comma separated (optional)',
  'search.savedTags': 'Saved tags: ',
  'search.saveError': 'Save failed: ',
  'search.noBody': 'No article text found; a link card was saved.',
  'library.title': 'Library',
  'library.subtitle': 'Collect materials, tag them, and prepare topics',
  'library.searchPlaceholder': 'Search material title or text',
  'library.search': 'Search',
  'library.allTypes': 'All types',
  'library.allTags': 'All tags',
  'library.type.text': 'Text',
  'library.type.link': 'Link',
  'library.type.file': 'File',
  'library.viewCards': 'Cards',
  'library.viewList': 'List',
  'library.newText': 'New text',
  'library.upload': 'Upload file',
  'library.pasteUrl': 'Paste link',
  'library.pastePlaceholder': 'Paste a link to read and save',
  'library.selected': '{n} selected',
  'library.bulkDelete': 'Delete selected',
  'library.bulkTag': 'Add tag',
  'library.cancel': 'Clear selection',
  'library.detail': 'Details',
  'library.delete': 'Delete',
  'library.empty': 'The library is empty. Save from Search, or create text / upload a file above.',
  'library.loading': 'Loading materials…',
  'library.error': 'Load failed: ',
  'library.total': '{n} items',
  'library.merged': '{n} other saved copy/copies of the same content',
  'library.duplicate': '{n} more same-content item(s)',
  'library.titleField': 'Title',
  'library.textField': 'Text',
  'library.tagsField': 'Tags (comma separated)',
  'library.save': 'Save',
  'library.uploading': 'Uploading…',
  'library.export': 'Export materials',
  'library.note': 'Note',
  'library.created': 'Created',
  'library.tagPrompt': 'Enter tags (comma separated)',
  'library.bulkDone': 'Processed {n} items',
  'library.platform': 'Platform',
  'library.allPlatforms': 'All platforms',
  'library.dateFrom': 'From',
  'library.dateTo': 'To',
  'library.sort': 'Sort',
  'library.sort.created': 'Newest',
  'library.sort.updated': 'Updated',
  'library.sort.title': 'Title',
  'library.sort.oldest': 'Oldest',
  'library.bulkType': 'Change type',
  'library.typePrompt': 'Target type (text / link / file)',
  'library.cascade': 'Delete files too',
  'library.cascadePrompt': 'Also delete the physical files attached to the selected materials? Choose Cancel to keep them.',
  'library.deleteDone': 'Material deleted',
  'library.uploadDetail': 'Upload attachment',
  'library.assets': 'Attachments',
  'library.typeField': 'Type',
  'topics.title': 'Topics',
  'topics.subtitle': 'Materials → topic candidates → evidence and scores → status flow',
  'topics.newPlaceholder': 'Enter a topic title and press Enter',
  'topics.new': 'New topic',
  'topics.generate': 'Organize topics from materials',
  'topics.generatePrompt': 'Material IDs (comma separated; blank = latest materials)',
  'topics.generateDone': 'Created {n} topics',
  'topics.empty': 'No topics yet. Create one or organize from materials.',
  'topics.loading': 'Loading topics…',
  'topics.error': 'Load failed: ',
  'topics.evidence': 'Evidence',
  'topics.noEvidence': 'No evidence',
  'topics.score': 'Score',
  'topics.dim.relevance': 'Relevance',
  'topics.dim.freshness': 'Freshness',
  'topics.dim.heat': 'Heat',
  'topics.dim.competition': 'Competition',
  'topics.status': 'Status',
  'topics.stats': 'Review stats',
  'topics.total': '{n} topics',
  'topics.evidenceCount': '{n} evidence',
  'topics.status.idea': 'Idea',
  'topics.status.researching': 'Researching',
  'topics.status.ready': 'Ready',
  'topics.status.used': 'Used',
  'topics.status.archived': 'Archived',
  'topics.exportJson': 'Export JSON',
  'topics.exportMarkdown': 'Export Markdown',
  'topics.exportZip': 'Export ZIP',
  'topics.filterPlatform': 'Platform',
  'topics.filterTag': 'Tag',
  'topics.allPlatforms': 'All platforms',
  'topics.allTags': 'All tags',
  'topics.dateFrom': 'From',
  'topics.dateTo': 'To',
  'topics.selectEvidence': 'Select evidence materials (multi-select)',
  'topics.evidenceQuote': 'Evidence quote (optional)',
  'topics.addEvidence': 'Add evidence',
  'topics.evidenceAdded': 'Evidence added',
  'topics.needEvidence': 'Select at least one material as evidence',
  'topics.angle': 'Angle',
  'topics.audience': 'Audience',
  'topics.rationale': 'Rationale',
  'topics.keywords': 'Keywords (comma separated)',
  'topics.edit': 'Edit',
  'topics.save': 'Save',
  'topics.coverage': 'Material coverage {n}%',
  'placeholder.soon': 'M1 skeleton is ready. This module arrives in a later milestone.',
  'discover.subtitle': 'Public hot lists, cached locally, auto-refreshed every 30 minutes',
  'discover.refresh': 'Refresh hot lists',
  'discover.refreshing': 'Refreshing…',
  'discover.loading': 'Loading hot lists…',
  'discover.empty': 'No hot items yet. Click "Refresh hot lists" to fetch public data.',
  'discover.error': 'Failed to load: ',
  'discover.category': 'Category',
  'discover.platform': 'Platform',
  'discover.all': 'All',
  'discover.sort': 'Sort',
  'discover.sort.rank': 'Rank',
  'discover.sort.latest': 'Latest',
  'discover.sort.heat': 'Heat',
  'discover.sources': 'Source status',
  'discover.total': '{n} items',
  'discover.cooling': 'Cooling until {t}',
  'discover.cooldownLeft': 'Cooling for {s}s',
  'discover.favorite': 'Save',
  'discover.favorited': 'Saved',
  'discover.favoriteError': 'Save failed: ',
  'discover.refreshError': 'Refresh failed: ',
  'discover.failureTitle': 'Source issues',
  'discover.retry': 'Retry',
  'discover.unknownError': 'Unknown error',
  'discover.prev': 'Previous',
  'discover.next': 'Next',
  'discover.page': 'Page {p}',
  'settings.title': 'Settings',
  'settings.health': 'Health',
  'settings.loading': 'Loading…',
  'settings.error': 'Cannot read settings: ',
  'settings.sectionRuntime': 'Runtime',
  'settings.version': 'Version',
  'settings.db': 'Database',
  'settings.dbPath': 'Database path',
  'settings.schema': 'Schema version',
  'settings.fts': 'Full-text index',
  'settings.node': 'Node version',
  'settings.uptime': 'Uptime (sec)',
  'settings.sectionStorage': 'Storage',
  'settings.sectionCollect': 'Collection',
  'settings.sectionAccount': 'Accounts',
  'settings.sectionUi': 'Appearance',
  'settings.sectionDiagnostics': 'Diagnostics',
  'settings.refresh': 'Refresh',
  'settings.save': 'Save settings',
  'settings.saved': 'Settings saved',
  'settings.dataDir': 'Data folder',
  'settings.dbSize': 'Database size',
  'settings.files': 'Files',
  'settings.retention': 'Retention days (read-only)',
  'settings.retentionHint': '0 disables automatic cache cleanup; logs are kept for 30 days.',
  'settings.backups': 'Backups',
  'settings.backupCreate': 'Back up now',
  'settings.backupRestore': 'Restore',
  'settings.backupEmpty': 'No backups yet.',
  'settings.backupCreated': 'Backup created: {name}',
  'settings.backupRestored': 'Backup restored: {name}',
  'settings.restoreConfirm': 'Restore backup {name}? The current database will be replaced.',
  'settings.exportAll': 'Full export',
  'settings.import': 'Import',
  'settings.importHint': 'A zip export can only be imported into an empty database and replaces current data.',
  'settings.importConfirm': 'Import the full zip package? Current data will be replaced.',
  'settings.cleanup': 'Cleanup',
  'settings.cleanupCache': 'Clean cache',
  'settings.cleanupLogs': 'Clean logs',
  'settings.cleanupConfirm': 'Clean cached fetch items? Materials, topics and accounts are kept.',
  'settings.cleanupLogsConfirm': 'Delete local log files?',
  'settings.storageStatsTitle': 'Tiered storage stats (read-only)',
  'settings.storageStatsCache': 'Fetch cache (cleanable)',
  'settings.storageStatsCacheValue': '{rows} cleanable rows (bytes unknown; deleting rows does not guarantee disk reclamation)',
  'settings.storageStatsLogs': 'Log files (cleanable)',
  'settings.storageStatsBackups': 'Local backups (read-only)',
  'settings.storageStatsBrowser': 'Browser profile directory (read-only, contents not read)',
  'settings.storageStatsProtected': 'Protected data is never auto-cleaned: materials, topics, evidence, history, accounts, snapshots, domain hits.',
  'settings.storageStatsMissing': 'Not created',
  'settings.storageStatsUnavailable': 'Unavailable',
  'library.batchImport': 'Batch import own articles',
  'library.batchImporting': 'Importing batch…',
  'library.batchImportDone': 'Created {created}, skipped dup {dup}, conflict (general) {conflict}, failed {failed}',
  'library.batchImportDateHints': '{n} date-source hint(s)',
  'library.batchImportClientSkipped': 'Skipped {n} non-UTF-8 or unreadable file(s) on client',
  'methods.extendTitle': 'Personal topic rule extensions',
  'methods.extendBody': 'TopicBar ships only 3 built-in topic skills with no second marketplace or save_skill. Put personal preferences and rules in Positioning -> Notes, or use the native DSH user skills directory.',
  'login.goAccounts': 'Open Accounts to sign in',
  'login.domainSkippedHint': 'Domains skipped last run (not logged in): {names}',
  'login.discoverNotLoggedInHint': 'Platforms not logged in: {platforms}. Sign in on the Accounts page and retry.',
  'quick.title': 'Quick palette (Ctrl+K / ⌘+K)',
  'quick.placeholder': 'Type keyword for local filter / explicit search, or paste URL to read & save',
  'quick.localHint': 'Local-only while typing; external search or URL read runs only on explicit submit.',
  'quick.submitSearch': 'Search online',
  'quick.submitRead': 'Read & save URL',
  'quick.close': 'Close',
  'quick.localMatches': 'Local matches (materials {m} / {t} in latest 5 topics)',
  'quick.dupUrl': 'This URL is already saved in the library.',
  'settings.cleaned': 'Cleaned: {n}',
  'settings.refreshInterval': 'Refresh interval (min)',
  'settings.maxConcurrency': 'Concurrency',
  'settings.rateLimit': 'Rate limit profile',
  'settings.rate.loose': 'Loose',
  'settings.rate.standard': 'Standard',
  'settings.rate.conservative': 'Conservative',
  'settings.sources': 'Source switches',
  'settings.sourcesHint': 'Unchecked sources are skipped on refresh.',
  'settings.cooldowns': 'Cooling-down platforms',
  'settings.cooldownNone': 'No platforms are cooling down.',
  'settings.release': 'Release',
  'settings.releaseConfirm': 'Release cooldown for {platform}?',
  'settings.released': 'Cooldown released',
  'settings.autoSync': 'Auto-sync signed-in accounts (every 30 min)',
  'settings.myAccounts': 'My accounts',
  'settings.noAccounts': 'No accounts yet. Sign in on the Accounts page.',
  'settings.logout': 'Sign out',
  'settings.logoutConfirm': 'Sign out {name}?',
  'settings.clearLocal': 'Clear local sign-in',
  'settings.accountPool': 'Account pool (P1, currently off)',
  'settings.openAccounts': 'Open Accounts',
  'settings.theme': 'Theme follows the DeepSeek Harness light/dark theme.',
  'settings.language': 'Language: {lang}',
  'settings.langZh': '中文',
  'settings.langEn': 'English',
  'settings.sourceHealth': 'Source health',
  'settings.totalSources': 'Total sources',
  'settings.enabledSources': 'Enabled',
  'settings.failingSources': 'Failing',
  'settings.recentRuns': 'Recent fetches',
  'settings.recentErrors': 'Recent errors',
  'settings.logs': 'Recent logs',
  'settings.logFiles': 'Log files',
  'settings.noRuns': 'No fetch runs yet.',
  'settings.events': 'Event stream',
  'settings.noEvents': 'No system events yet.',
  'settings.runStatus': 'Status',
  'settings.runSource': 'Source',
  'settings.runCount': 'Items',
  'settings.runTime': 'Time',
  'settings.errorLogNone': 'No error logs.',
  'settings.savedAt': 'Done',
  'settings.working': 'Working…',
  'platform.bilibili': 'Bilibili',
  'platform.zhihu': 'Zhihu',
  'platform.weibo': 'Weibo',
  'platform.xiaohongshu': 'Xiaohongshu',
  'platform.douyin': 'Douyin',
  'platform.wechat': 'WeChat',
  'platform.x': 'X',
  'platform.kuaishou': 'Kuaishou',
  'accounts.subtitle': 'Sign in to sync profiles and works. Each platform uses its own browser profile; logout only clears that platform.',
  'accounts.loading': 'Loading accounts…',
  'accounts.error': 'Failed to load accounts: ',
  'accounts.retry': 'Retry',
  'accounts.state.logged_in': 'Signed in',
  'accounts.state.logged_out': 'Signed out',
  'accounts.state.expired': 'Session expired',
  'accounts.state.failed': 'Check failed',
  'accounts.state.pending': 'Waiting for sign-in',
  'accounts.state.unknown': 'Unknown',
  'accounts.verified': 'Verified',
  'accounts.followers': 'Followers',
  'accounts.works': 'Works',
  'accounts.lastSync': 'Last synced',
  'accounts.neverSynced': 'Never synced',
  'accounts.cooldown': 'Cooldown {t}',
  'accounts.login': 'Sign in',
  'accounts.relogin': 'Sign in again',
  'accounts.loggingIn': 'Waiting for sign-in…',
  'accounts.loggingOut': 'Logging out…',
  'accounts.sync': 'Sync',
  'accounts.syncing': 'Syncing…',
  'accounts.logout': 'Log out',
  'accounts.loginHint': 'A separate browser window is open on the {platform} login page. Complete sign-in there; we will sync the account and close the window once detected. The plugin never reads your password or cookies.',
  'accounts.loginSuccess': 'Signed in to {platform}; account synced.',
  'accounts.loginClosed': 'The login window was closed before sign-in was detected.',
  'accounts.loginFailed': 'Could not determine the sign-in state. Please try signing in again.',
  'accounts.loginTimeout': 'Sign-in wait timed out. Please try again.',
  'accounts.syncSuccess': 'Sync complete: {n} works.',
  'accounts.syncPartial': 'Synced with {n} failed item(s).',
  'accounts.syncFailed': 'Sync failed: ',
  'accounts.logoutConfirm': 'Log out of {platform}? This closes its browser and clears only the local login profile for that platform.',
  'accounts.logoutSuccess': 'Logged out of {platform}.',
  'accounts.actionError': 'Action failed: ',
  'accounts.noBrowser': 'No usable system Chrome/Edge was detected. Account sign-in/sync, Weibo/Xiaohongshu public benchmarks and browser-based work lists are unavailable; public hot lists/search and public profiles for Bilibili/Douyin/X still work.',
  'errors.offline': 'The network is offline. Network collection and search are unavailable; local library, topics, and export still work.',
  'errors.notLoggedIn': 'Not signed in or the session expired. Sign in and try again.',
  'errors.rateLimited': 'The platform is rate-limiting or risk-controlled. Retry later or slow down syncs.',
  'errors.platformLimited': 'This public capability is not supported on this platform; use a signed-in account or another platform.',
  'errors.network': 'Network request failed. Check the network or proxy and retry.',
  'errors.conflict': 'This account conflicts with an existing record. Check whether it is already saved as your account or a benchmark.',
  'errors.notFound': 'The account does not exist or was removed. Refresh the list.',
  'errors.invalidInput': 'The input is invalid. Check it and try again.',
  'errors.sourceDown': 'The upstream platform is temporarily unavailable. Retry later.',
  'errors.parseError': 'The platform response could not be parsed. Retry or refresh later.',
  'accounts.noSync': 'Profile and works sync is not available for this platform.',
  'accounts.limitations': 'Platform limitations',
  'accounts.partialErrors': 'Partial failures',
  'accounts.lastError': 'Last error',
  'accounts.empty': 'No personal accounts yet. Pick a platform below and choose "Sign in".',
  'benchmarks.subtitle': 'Benchmark accounts need no login: profiles and recent works are read from public entry points. Counts are bounded by each platform.',
  'benchmarks.add': 'Add benchmark',
  'benchmarks.platform': 'Platform',
  'benchmarks.target': 'Profile URL or handle',
  'benchmarks.targetPlaceholder': 'Enter a public profile URL or account ID',
  'benchmarks.group': 'Group',
  'benchmarks.groupPlaceholder': 'Group (optional; ungrouped by default)',
  'benchmarks.note': 'Note',
  'benchmarks.notePlaceholder': 'Note (optional)',
  'benchmarks.submit': 'Add and read',
  'benchmarks.adding': 'Reading public profile…',
  'benchmarks.cancel': 'Cancel',
  'benchmarks.addSuccess': 'Benchmark account added.',
  'benchmarks.addError': 'Add failed: ',
  'benchmarks.loading': 'Loading benchmark accounts…',
  'benchmarks.error': 'Failed to load: ',
  'benchmarks.empty': 'No benchmark accounts yet. Add an account in the same niche to see profile, works and viral marks.',
  'benchmarks.emptyGroup': 'No accounts in this group.',
  'benchmarks.allGroups': 'All',
  'benchmarks.ungrouped': 'Ungrouped',
  'benchmarks.refresh': 'Refresh',
  'benchmarks.refreshing': 'Refreshing…',
  'benchmarks.refreshAll': 'Refresh all',
  'benchmarks.refreshAllHint': 'Refreshing all benchmark accounts (may take a few minutes)…',
  'benchmarks.refreshSuccess': 'Refresh done: {ok} succeeded, {fail} failed.',
  'benchmarks.refreshFailed': 'Refresh failed: ',
  'benchmarks.remove': 'Remove',
  'benchmarks.removeConfirm': 'Remove benchmark account "{name}"? Saved materials and snapshots are kept.',
  'benchmarks.removeSuccess': 'Benchmark account removed.',
  'benchmarks.edit': 'Edit group/note',
  'benchmarks.editTitle': 'Edit group and note',
  'benchmarks.save': 'Save',
  'benchmarks.saveSuccess': 'Group and note updated.',
  'benchmarks.updateError': 'Update failed: ',
  'benchmarks.followers': 'Followers',
  'benchmarks.worksCount': 'Works',
  'benchmarks.viralCount': 'Viral',
  'benchmarks.lastSync': 'Last synced',
  'benchmarks.limitations': 'Platform limitations',
  'benchmarks.lastError': 'Last error',
  'benchmarks.works': 'Works',
  'benchmarks.worksLoading': 'Loading works…',
  'benchmarks.worksError': 'Failed to load works: ',
  'benchmarks.worksEmpty': 'No works yet. Refresh to read the public profile.',
  'benchmarks.worksTotal': '{n} works',
  'benchmarks.sort': 'Sort',
  'benchmarks.sort.latest': 'Latest',
  'benchmarks.sort.hot': 'Interactions',
  'benchmarks.sort.likes': 'Likes',
  'benchmarks.sort.viral': 'Viral level',
  'benchmarks.snapshots': 'Followers / works trend',
  'benchmarks.snapshotsLoading': 'Loading trend…',
  'benchmarks.snapshotsError': 'Failed to load trend: ',
  'benchmarks.snapshotsEmpty': 'No snapshots yet; each sync records a daily snapshot.',
  'benchmarks.seriesFollowers': 'Followers',
  'benchmarks.seriesPosts': 'Works',
  'benchmarks.viralLabel': 'Viral level',
  'benchmarks.viral.sampleLow': 'Small sample',
  'benchmarks.viral.dataLow': 'Low data',
  'benchmarks.viral.normal': 'Normal',
  'benchmarks.viral.potential': 'Potential',
  'benchmarks.viral.viral': 'Viral',
  'benchmarks.viral.max': 'Breakout',
  'benchmarks.stats.likes': 'Likes {n}',
  'benchmarks.stats.comments': 'Comments {n}',
  'benchmarks.stats.favorites': 'Saves {n}',
  'benchmarks.stats.shares': 'Shares {n}',
  'benchmarks.stats.views': 'Views {n}',
  'benchmarks.interactions': 'Interactions {n}',
  'benchmarks.targetHint.bilibili': 'Example: https://space.bilibili.com/12345678 or a numeric mid',
  'benchmarks.targetHint.weibo': 'Example: https://weibo.com/u/1234567890 or a numeric uid',
  'benchmarks.targetHint.douyin': 'Example: https://www.douyin.com/user/<secUid> or secUid',
  'benchmarks.targetHint.x': 'Example: https://x.com/handle or @handle',
  'benchmarks.targetHint.xiaohongshu': 'Use a public Xiaohongshu profile URL (with xsec_token): https://www.xiaohongshu.com/user/profile/<id>?...',
  'benchmarks.platformNote': 'Public benchmark platforms: Bilibili, Weibo, Douyin, X, Xiaohongshu. Zhihu/WeChat/Kuaishou have no public benchmark entry.',
  'benchmarks.openProfile': 'Open profile',
  'benchmarks.updatedAt': 'Updated {t}',
  'benchmarks.chartScaleNote': 'Each line is scaled to its own range; exact values are shown in the labels above.',
  'benchmarks.targetRequired': 'Enter a profile URL or handle.',
  'benchmarks.untitled': 'Untitled work',
  'nav.settings': 'Settings',
  'common.retry': 'Retry',
  'common.cancel': 'Cancel',
  'common.close': 'Close',
  'guide.title': 'Three steps to start',
  'guide.step1': 'Browse public hot lists in Discover, or search by keyword in Search.',
  'guide.step2': 'Save interesting items to Library with tags and notes.',
  'guide.step3': 'Organize topic candidates from materials in Topics, add evidence and scores, then move status.',
  'guide.dismiss': 'Got it',
  'search.emptyAction': 'Search again',
  'search.failedTitle': 'Failure reasons',
  'library.needTag': 'Enter a tag first.',
  'library.needContent': 'Enter a title or text.',
  'library.needType': 'Choose a target type.',
  'library.saved': 'Material saved',
  'library.pasteSubmit': 'Read and save',
  'library.bulkTagPlaceholder': 'Tags (comma separated)',
  'library.bulkTypePlaceholder': 'Target type',
  'library.bulkDeleteConfirm': 'Delete the selected material records?',
  'library.deleteConfirm': 'Delete this material? This cannot be undone.',
  'library.deleteRecordsOnly': 'Delete records only',
  'library.deleteRecordsAndFiles': 'Delete records and files',
  'topics.needTitle': 'Enter a topic title.',
  'topics.created': 'Topic created',
  'topics.moved': 'Status updated',
  'topics.generateHint': 'Select materials as topic sources (multi-select); leave empty to use the latest materials.',
  'nav.positioning': 'Positioning',
  'page.positioning': 'Positioning',
  'common.copy': 'Copy',
  'common.copied': 'Copied',
  'common.copyFailed': 'Copy failed',
  'signals.rising.byMetric': 'Fastest rising',
  'signals.rising.byRank': 'Rank jump',
  'signals.rising.rise': 'Jump ',
  'signals.q.total': 'Total sources',
  'signals.q.enabled': 'Enabled',
  'signals.q.healthy': 'Healthy',
  'signals.q.failing': 'Failing',
  'signals.q.cooling': 'Cooling',
  'signals.q.unrun': 'Not run',
  'signals.q.fetched24h': 'Fetched (24h)',
  'signals.q.items': 'items',
  'signals.q.bodyRate': 'Body coverage',
  'signals.q.multiRate': 'Multi-platform coverage',
  'signals.q.topFailing': 'Top failing sources',
  'discover.signals.minPlatforms1': 'Single-platform cluster',
  'discover.signals.minPlatforms2': 'Cross-platform cluster',
  'common.cancel': 'Cancel',
  'common.loading': 'Loading…',
  'common.retry': 'Retry',
  'topics.materials': 'Materials',

  'discover.tab.domains': 'Domains',
  'discover.tab.hot': 'Hot',
  'discover.tab.search': 'Search',
  'discover.tab.signals': 'Signals',
  'discover.signals.clusters': 'Resonance',
  'discover.signals.rising': 'Rising',
  'discover.signals.quality': 'Collection quality',
  'signals.subtitle': 'Cross-platform resonance, rising topics and collection quality.',
  'signals.empty': 'No signals yet',
  'signals.qualityTitle': 'Collection quality',
  'signals.qualityEmpty': 'No runs recorded',
  'signals.quality.errorRate': 'Error rate',
  'signals.quality.avgDuration': 'Avg duration',
  'signals.quality.runs': 'Runs',
  'signals.quality.errors': 'Errors',
  'domains.title': 'My domains',
  'domains.subtitle': 'Keep filtering by domain rules; unread hits roll up into the inbox.',
  'domains.empty': 'No domains yet. Create one from a template below.',
  'domains.loading': 'Loading domains…',
  'domains.error': 'Failed to load domains',
  'domains.retry': 'Retry',
  'domains.createTitle': 'New domain',
  'domains.templatesTitle': 'Quick templates',
  'domains.templatesEmpty': 'No templates. Fill in a name and rule to create one.',
  'domains.name': 'Domain name',
  'domains.namePh': 'e.g. AI & Tech',
  'domains.rule': 'Match rule',
  'domains.rulePh': 'Space-separated terms, ! prefix excludes',
  'domains.platforms': 'Platforms',
  'domains.platformsPh': 'Comma separated, empty means all',
  'domains.autoSearch': 'Auto search',
  'domains.enabled': 'Enabled',
  'domains.enabledOff': 'Disabled',
  'domains.unread': 'Unread {n}',
  'domains.unreadTotal': 'Unread total: {n}',
  'domains.totalHits': 'Hits {n}',
  'domains.lastSearchedAt': 'Last searched',
  'domains.lastAttemptAt': 'Last attempt',
  'domains.lastSearchStatus': 'Search status',
  'domains.neverSearched': 'Never searched',
  'domains.create': 'Create domain',
  'domains.creating': 'Creating…',
  'domains.created': 'Domain created',
  'domains.createError': 'Failed to create domain',
  'domains.edit': 'Edit',
  'domains.editTitle': 'Edit domain',
  'domains.save': 'Save',
  'domains.saving': 'Saving…',
  'domains.saved': 'Domain saved',
  'domains.saveError': 'Failed to save domain',
  'domains.cancel': 'Cancel',
  'domains.remove': 'Delete',
  'domains.removeConfirm': 'Delete domain “{name}”? Hits stop showing, materials stay.',
  'domains.removed': 'Domain deleted',
  'domains.removeError': 'Failed to delete domain',
  'domains.refresh': 'Search now',
  'domains.refreshing': 'Searching…',
  'domains.refreshResult': 'Search done: {n} new hits',
  'domains.refreshError': 'Search now failed',
  'domains.backfill': 'Manual backfill',
  'domains.backfilling': 'Backfilling…',
  'domains.backfillResult': 'Backfill done: scanned {scanned}, matched {matched}',
  'domains.backfillError': 'Backfill failed',
  'domains.feed': 'Inbox',
  'domains.feedTitle': 'Domain inbox',
  'domains.feedAll': 'All domains',
  'domains.feedEmpty': 'Nothing here',
  'domains.feedLoading': 'Loading…',
  'domains.feedError': 'Failed to load inbox',
  'domains.filter.all': 'All',
  'domains.filter.unread': 'Unread',
  'domains.filter.read': 'Read',
  'domains.filter.favorite': 'Favorited',
  'domains.filter.ignored': 'Ignored',
  'domains.state.unread': 'Unread',
  'domains.state.read': 'Read',
  'domains.state.favorite': 'Favorited',
  'domains.state.ignored': 'Ignored',
  'domains.mark.read': 'Mark read',
  'domains.mark.favorite': 'Favorite',
  'domains.mark.ignore': 'Ignore',
  'domains.mark.done': 'Updated',
  'domains.markError': 'Failed to update state',
  'domains.favorited': 'Saved to materials · ID: {id}',
  'domains.favoritedNoId': 'Saved to materials',
  'domains.loadMore': 'Load more',
  'domains.feedDomain': 'Domain',
  'domains.status.ok': 'OK',
  'domains.status.error': 'Failed',
  'domains.status.cooling': 'Cooling',
  'domains.status.never': 'Not searched',

  'library.origin': 'Origin',
  'library.origin.all': 'All',
  'library.origin.general': 'General material',
  'library.origin.own': 'My past articles',
  'library.origin.competitor': 'Competitor material',
  'library.publishedAt': 'Published at',
  'library.platformPh': 'e.g. bilibili, xiaohongshu, wechat',
  'library.bulk.origin': 'Set origin',
  'library.bulk.setOrigin': 'Apply',
  'library.bulk.originDone': 'Updated origin for {n} items',
  'library.bulk.originError': 'Failed to set origin',

  'topics.tab.candidates': 'Candidates',
  'topics.tab.board': 'Board',
  'topics.tab.methods': 'Methods',
  'topics.cand.title': 'Candidate topics',
  'topics.cand.loading': 'Loading candidates…',
  'topics.cand.error': 'Failed to load candidates',
  'topics.cand.empty': 'No candidates. Widen the window or create a domain in Discover.',
  'topics.cand.retry': 'Retry',
  'topics.cand.window': 'Window',
  'topics.cand.windowHours': 'Last {n}h',
  'topics.cand.domain': 'Domain',
  'topics.cand.platform': 'Platform',
  'topics.cand.allDomains': 'All domains',
  'topics.cand.allPlatforms': 'All platforms',
  'topics.cand.includeUsed': 'Include used',
  'topics.cand.total': '{n} candidates',
  'topics.cand.score': 'Score',
  'topics.cand.sourceBonus': 'Source bonus',
  'topics.cand.reasons': 'Reasons',
  'topics.cand.brief': 'Brief',
  'topics.cand.key': 'Key',
  'topics.cand.duplicate': 'Possible duplicate: {title}',
  'topics.cand.add': 'Add to topics',
  'topics.cand.adding': 'Adding…',
  'topics.cand.added': 'Added {n} topic(s)',
  'topics.cand.addError': 'Failed to add topic',
  'topics.cand.copyTitle': 'Copy title',
  'topics.cand.ignore': 'Ignore',
  'topics.cand.ignored': 'Candidate ignored',
  'topics.cand.ignoreError': 'Failed to ignore',
  'topics.cand.pref.scoped': 'Scoped preference',
  'topics.cand.pref.boost': 'Preference boost',
  'topics.cand.pref.demote': 'Preference demotion',
  'topics.cand.pref.hidden': 'Hidden',
  'topics.cand.evidenceCount': '{n} evidence',
  'topics.cand.platformCount': 'Platforms {n}',
  'topics.cand.itemCount': 'Items {n}',
  'topics.cand.bestRank': 'Best rank #{n}',
  'topics.kind.domain': 'Domain',
  'topics.kind.rising': 'Rising',
  'topics.kind.cluster': 'Cluster',
  'topics.kind.benchmark': 'Benchmark',
  'topics.kind.material': 'Material',
  'topics.ideation.title': 'Topic ideation',
  'topics.ideation.open': 'Open ideation prompt',
  'topics.ideation.summary': 'Candidate sample {candidates} · past topics {history} · own articles {own} · domain gaps {gaps}',
  'topics.ideation.limits': 'Window {windowHours}h · candidate cap {candidateCap} · history cap {historyCap} · work cap {workCap}',
  'topics.ideation.copy': 'Copy prompt',
  'topics.ideation.copied': 'Prompt copied',
  'topics.ideation.copyFailed': 'Copy failed, copy manually',
  'topics.ideation.raw': 'Show raw context JSON',
  'topics.ideation.hideRaw': 'Hide raw context JSON',
  'topics.ideation.loading': 'Preparing context…',
  'topics.ideation.error': 'Failed to load context',
  'topics.ideation.promptBody': 'Use the topicbar-topic-ideation skill: organize candidate topics strictly from the plugin data below (hot items, history topics, and my own past articles); do not invent or pad facts beyond the data. For each, give a topic title, source evidence (hot item/material/benchmark work), domain/platform and score rationale, and flag duplicates or already-used risks. Only propose candidate topics — do not draft article bodies and do not create cards automatically; after the user confirms, call topicbar_topics to create them.',
  'topics.ideation.gaps': 'Domain gaps: {names}',
  'topics.ideation.noGaps': 'Every domain has candidate coverage',
  'topics.ideation.overlaps': '{n} duplicate/used warnings',
  'topics.ideation.dataLabel': 'Context data',
  'topics.board.explain': 'View breakdown',
  'topics.board.hideExplain': 'Hide breakdown',
  'topics.board.explainLoading': 'Computing breakdown…',
  'topics.board.explainError': 'Failed to load breakdown',
  'topics.board.stored': 'Stored score {score}',
  'topics.board.fresh': 'Fresh score {score}',
  'topics.board.stale': 'Score is stale, rescore recommended',
  'topics.board.version': 'Score version',
  'topics.board.briefSnapshot': 'Brief snapshot',
  'topics.board.reasons': 'Reasons',
  'topics.board.recalc': 'Rescore',
  'topics.board.recalcAll': 'Rescore all',
  'topics.board.recalcDone': 'Rescored {n} topic(s)',
  'topics.board.recalcError': 'Rescore failed',
  'topics.board.delete': 'Delete',
  'topics.board.deleteConfirm': 'Delete topic “{title}”?',
  'topics.board.deleted': 'Topic deleted',
  'topics.board.deleteError': 'Failed to delete topic',
  'topics.board.origin': 'Origin',
  'topics.board.usedAt': 'Used on {date}',
  'topics.board.domains': 'Domains',
  'topics.board.domainSource.domain': 'Domain hit',
  'topics.board.domainSource.profile': 'Profile platform',
  'topics.methods.title': 'Methods',
  'topics.methods.subtitle': 'Three built-in methods for candidates, review and benchmark analysis.',
  'topics.methods.loading': 'Loading methods…',
  'topics.methods.error': 'Failed to load methods',
  'topics.methods.empty': 'No methods',
  'topics.methods.back': 'Back to methods',
  'topics.methods.copyPrompt': 'Copy skill prompt',
  'topics.methods.copied': 'Skill prompt copied',
  'topics.methods.copyFailed': 'Copy failed, copy manually',
  'topics.methods.detailLoading': 'Loading method…',
  'topics.methods.detailError': 'Failed to load method',

  'benchmarks.tab.following': 'Following',
  'benchmarks.tab.discover': 'Find benchmarks',
  'benchmarks.discover.title': 'Find benchmarks',
  'benchmarks.discover.subtitle': 'Discover authors worth following from work data and add them in one click.',
  'benchmarks.discover.loading': 'Looking for benchmarks…',
  'benchmarks.discover.error': 'Failed to find benchmarks',
  'benchmarks.discover.empty': 'No suitable authors found. Adjust keywords or platforms.',
  'benchmarks.discover.retry': 'Retry',
  'benchmarks.discover.keywords': 'Keywords (optional)',
  'benchmarks.discover.limit': 'Limit',
  'benchmarks.discover.search': 'Search',
  'benchmarks.discover.add': 'Add benchmark',
  'benchmarks.discover.adding': 'Adding…',
  'benchmarks.discover.added': 'Added as benchmark',
  'benchmarks.discover.addError': 'Failed to add benchmark',
  'benchmarks.discover.needsUrl': 'Needs profile URL',
  'benchmarks.discover.notAddable': 'Not addable yet',
  'benchmarks.discover.works': '{n} works',
  'benchmarks.discover.avg': 'Avg interactions {n}',
  'benchmarks.discover.reasons': 'Why',
  'benchmarks.discover.samples': 'Sample works',
  'benchmarks.discover.status.ok': 'OK',
  'benchmarks.discover.status.empty': 'No data',
  'benchmarks.discover.status.failed': 'Failed',
  'benchmarks.discover.status.not_logged_in': 'Not logged in',
  'benchmarks.discover.status.cooling': 'Cooling',
  'benchmarks.discover.status.unsupported': 'Unsupported',
  'benchmarks.discover.platformStatus': 'Platform status',
  'benchmarks.analyze.open': 'Analyze',
  'benchmarks.analyze.refresh': 'Re-analyze',
  'benchmarks.analyze.title': 'Account analysis',
  'benchmarks.analyze.loading': 'Analyzing…',
  'benchmarks.analyze.error': 'Account analysis failed',
  'benchmarks.analyze.cached': 'Cached result',
  'benchmarks.analyze.fresh': 'Fresh analysis',
  'benchmarks.analyze.sampleSize': 'Sample size {n}',
  'benchmarks.analyze.sampleInsufficient': 'Small sample ({n} works); treat as indicative',
  'benchmarks.analyze.avgMean': 'Mean interactions {n}',
  'benchmarks.analyze.avgMedian': 'Median interactions {n}',
  'benchmarks.analyze.viral': 'Viral distribution',
  'benchmarks.analyze.viralList': 'Viral works',
  'benchmarks.analyze.topTerms': 'Top terms',
  'benchmarks.analyze.clusters': 'Topic clusters',
  'benchmarks.analyze.cadence': 'Cadence',
  'benchmarks.analyze.cadenceDetail': 'Avg interval {days}d · {n} works',
  'benchmarks.analyze.cadenceNone': 'Cadence: not enough data',
  'benchmarks.analyze.insights': 'Insights',
  'benchmarks.analyze.none': 'No analysis to show',
  'benchmarks.analyze.works': 'Works',
  'benchmarks.analyze.generatedAt': 'Analyzed at',
  'benchmarks.baseline.title': 'Direction baseline',
  'benchmarks.baseline.loading': 'Loading baseline…',
  'benchmarks.baseline.empty': 'No baseline sample',
  'benchmarks.baseline.sample': '{n} works',
  'benchmarks.baseline.avg': 'Avg interactions {n}',
  'benchmarks.baseline.terms': 'Top terms',
  'benchmarks.baseline.cadence': 'Cadence',
  'benchmarks.baseline.cadenceDays': 'Avg interval {days}d',
  'benchmarks.baseline.cadenceNone': 'Cadence unavailable',
  'benchmarks.baseline.accounts': 'Accounts',
  'benchmarks.baseline.loadError': 'Failed to load baseline',

  'accounts.baseline.title': 'Direction baseline',
  'accounts.baseline.subtitle': 'Aggregated interactions and themes from synced works.',
  'accounts.baseline.sample': 'Sample size',
  'accounts.baseline.avg': 'Avg interactions',
  'accounts.baseline.median': 'Median interactions',
  'accounts.baseline.terms': 'Top terms',
  'accounts.baseline.cadence': 'Cadence',
  'accounts.baseline.cadenceDays': 'Avg interval {days}d',
  'accounts.baseline.accounts': 'Accounts',
  'accounts.baseline.ownCount': 'My past articles: {n}',
  'accounts.baseline.empty': 'No baseline yet. Sync benchmarks or import past articles.',
  'accounts.baseline.loading': 'Loading direction baseline…',
  'accounts.baseline.error': 'Failed to load direction baseline',

  'positioning.subtitle': 'Profile, domains, preference rules and behavior ledger shape your topics.',
  'positioning.profile.title': 'Profile',
  'positioning.profile.positioning': 'Positioning',
  'positioning.profile.positioningPh': 'One sentence on your account direction',
  'positioning.profile.audience': 'Audience',
  'positioning.profile.audiencePh': 'Target readers or users',
  'positioning.profile.platforms': 'Platforms',
  'positioning.profile.platformsPh': 'Comma separated, e.g. bilibili, xiaohongshu',
  'positioning.profile.notes': 'Notes',
  'positioning.profile.notesPh': 'Taboos, style or other notes',
  'positioning.profile.save': 'Save profile',
  'positioning.profile.saving': 'Saving…',
  'positioning.profile.saved': 'Profile saved',
  'positioning.profile.error': 'Failed to load profile',
  'positioning.profile.saveError': 'Failed to save profile',
  'positioning.profile.loading': 'Loading profile…',
  'positioning.domains.title': 'Domains',
  'positioning.rules.title': 'Preference rules',
  'positioning.rules.subtitle': 'Boost, demote or hide specific authors, tags and keywords.',
  'positioning.rules.facet': 'Facet',
  'positioning.rules.facet.keyword': 'Keyword',
  'positioning.rules.facet.author': 'Author',
  'positioning.rules.facet.tag': 'Tag',
  'positioning.rules.facet.platform': 'Platform',
  'positioning.rules.stance.boost': 'Boost',
  'positioning.rules.stance.demote': 'Demote',
  'positioning.rules.stance.hide': 'Hide',
  'positioning.rules.rule': 'Rule terms',
  'positioning.rules.rulePh': 'e.g. +AI or -ads',
  'positioning.rules.scope': 'Scope (optional)',
  'positioning.rules.scopePh': 'Domain or platform, optional',
  'positioning.rules.add': 'Add rule',
  'positioning.rules.adding': 'Adding…',
  'positioning.rules.added': 'Rule added',
  'positioning.rules.addError': 'Failed to add rule',
  'positioning.rules.remove': 'Delete',
  'positioning.rules.removed': 'Rule deleted',
  'positioning.rules.removeError': 'Failed to delete rule',
  'positioning.rules.loadError': 'Failed to load rules',
  'positioning.rules.empty': 'No preference rules',
  'positioning.rules.loading': 'Loading rules…',
  'positioning.feedback.title': 'Behavior ledger',
  'positioning.feedback.subtitle': 'Your likes, ignores and adoptions feed preference signals.',
  'positioning.feedback.empty': 'No feedback yet',
  'positioning.feedback.loading': 'Loading feedback…',
  'positioning.feedback.loadError': 'Failed to load feedback',
  'positioning.feedback.clear': 'Clear ledger',
  'positioning.feedback.clearConfirm': 'Clear all feedback records?',
  'positioning.feedback.cleared': 'Cleared {n} record(s)',
  'positioning.feedback.clearError': 'Failed to clear',
  'positioning.feedback.item': 'Material {id}',
  'positioning.feedback.topic': 'Topic {id}',
  'positioning.onboarding.open': 'Re-onboard',
  'positioning.onboarding.title': 'Re-onboard',
  'positioning.onboarding.desc': 'Three steps to reset your profile and domains.',
  'positioning.onboarding.step.profile': 'Profile',
  'positioning.onboarding.step.platforms': 'Platforms',
  'positioning.onboarding.step.domains': 'Domains',
  'positioning.onboarding.platformsPh': 'Comma separated platform ids',
  'positioning.onboarding.domains': 'Pick domain templates',
  'positioning.onboarding.noTemplates': 'No templates; you can still create domains.',
  'positioning.onboarding.next': 'Next',
  'positioning.onboarding.prev': 'Back',
  'positioning.onboarding.submit': 'Finish onboarding',
  'positioning.onboarding.submitting': 'Submitting…',
  'positioning.onboarding.done': 'Onboarding saved',
  'positioning.onboarding.error': 'Failed to submit onboarding',
  'positioning.onboarding.cancel': 'Cancel',

  'settings.capabilities.title': 'Sources & capabilities',
  'settings.capabilities.loading': 'Loading capabilities…',
  'settings.capabilities.error': 'Failed to load capabilities',
  'settings.capabilities.sources': 'Sources',
  'settings.capabilities.platforms': 'Platform capability matrix',
  'settings.capabilities.empty': 'No sources',
  'settings.capabilities.source': 'Source',
  'settings.capabilities.kind': 'Kind',
  'settings.capabilities.platform': 'Platform',
  'settings.capabilities.enabled': 'Enabled',
  'settings.capabilities.health': 'Health',
  'settings.capabilities.status.ok': 'OK',
  'settings.capabilities.status.disabled': 'Disabled',
  'settings.capabilities.status.degraded': 'Degraded',
  'settings.capabilities.status.cooling': 'Cooling',
  'settings.capabilities.status.error': 'Error',
  'settings.capabilities.cap.search': 'Search',
  'settings.capabilities.cap.read': 'Read',
  'settings.capabilities.cap.account': 'Account',
  'settings.capabilities.cap.hot': 'Hot',
  'settings.capabilities.cap.benchmark': 'Benchmark',
  'settings.capabilities.yes': 'Yes',
  'settings.capabilities.no': 'No',
  'settings.capabilities.errCount': 'Errors {n}',
  'settings.capabilities.lastError': 'Last error {time}',
  'settings.capabilities.lastSuccess': 'Last success {time}',
  'settings.capabilities.coolingUntil': 'Cooling until {time}',
  'settings.capabilities.kind.hot': 'Hot',
  'settings.capabilities.kind.search': 'Search',
  'settings.capabilities.kind.read': 'Read',
  'settings.capabilities.kind.account': 'Account',
  'settings.capabilities.kind.benchmark': 'Benchmark',
  'settings.capabilities.auth.public': 'Public',
  'settings.capabilities.auth.login': 'Login required',
  'settings.capabilities.auth.none': 'No login',
  'settings.capabilities.cap.login': 'Login',
  'settings.capabilities.cap.status': 'Status',
  'settings.capabilities.cap.profile': 'Profile',
  'settings.capabilities.cap.works': 'Works',
  'settings.capabilities.cap.favorites': 'Favorites',
  'library.origin.own_article': 'My historical article',
  'library.originField': 'Origin',
  'library.originFilter': 'All origins',
  'library.platformField': 'Platform (optional)',
  'library.publishedAtField': 'Published at (optional, ISO)',
  'library.bulkOwn': 'Mark as my article',
  'library.bulkGeneral': 'Mark as general material',
  'settings.domainBudget': 'Daily domain search budget',
  'settings.domainBudgetHint': 'Integer 1–200 limiting automatic domain searches per day.',
  'settings.domainBudgetInvalid': 'Daily budget must be an integer from 1 to 200',
  'settings.domainBudgetSaveError': 'Failed to save daily budget',
  'settings.domainBudgetSave': 'Save budget',
  'settings.saveError': 'Failed to save settings',

  'accounts.tab.followed': 'Following',
  'accounts.tab.discover': 'Find',
  'accounts.baseline.retry': 'Retry',
  'accounts.analysis.analyze': 'Analyze',
  'accounts.analysis.analyzing': 'Analyzing…',
  'accounts.analysis.refresh': 'Force refresh',
  'accounts.analysis.cached': 'Cached',
  'accounts.analysis.fresh': 'Just updated',
  'accounts.analysis.generatedAt': 'Analyzed at',
  'accounts.analysis.sampleSize': 'Sample size',
  'accounts.analysis.insufficient': 'Small sample ({n} works); treat results with caution',
  'accounts.analysis.workCount': '{n} works',
  'accounts.analysis.median': 'Median interactions',
  'accounts.analysis.mean': 'Mean interactions',
  'accounts.analysis.max': 'Max interactions',
  'accounts.analysis.cadence': 'Cadence',
  'accounts.analysis.cadenceDays': 'About every {days} days',
  'accounts.analysis.cadenceNone': 'Too few samples for cadence',
  'accounts.analysis.viral': 'Viral distribution',
  'accounts.analysis.topWorks': 'Top works',
  'accounts.analysis.topTerms': 'Top terms',
  'accounts.analysis.topicClusters': 'Topic clusters',
  'accounts.analysis.insights': 'Insights',
  'accounts.analysis.interactions': 'Interactions',
  'accounts.analysis.error': 'Analysis failed',
  'accounts.discover.subtitle': 'Discover candidate authors by platform and keywords, then add them as benchmarks',
  'accounts.discover.platforms': 'Platforms',
  'accounts.discover.platformsPh': 'e.g. xiaohongshu,bilibili (empty for all)',
  'accounts.discover.keywords': 'Keywords',
  'accounts.discover.keywordsPh': 'Domain or topic keywords',
  'accounts.discover.limit': 'Limit',
  'accounts.discover.search': 'Search candidates',
  'accounts.discover.searching': 'Searching…',
  'accounts.discover.loading': 'Loading…',
  'accounts.discover.hint': 'Candidates need public profile data and can be added as benchmarks in one click',
  'accounts.discover.status': 'Platform status',
  'accounts.discover.status.cached': 'Cached',
  'accounts.discover.status.ok': 'OK',
  'accounts.discover.status.empty': 'Empty',
  'accounts.discover.status.cooling': 'Cooling',
  'accounts.discover.status.not_logged_in': 'Not logged in',
  'accounts.discover.status.failed': 'Failed',
  'accounts.discover.status.unsupported': 'Unsupported',
  'accounts.discover.empty': 'No candidate authors',
  'accounts.discover.error': 'Discovery failed',
  'accounts.discover.reason': 'Reason',
  'accounts.discover.sampleWorks': 'Sample works',
  'accounts.discover.worksCount': '{n} works',
  'accounts.discover.add': 'Add benchmark',
  'accounts.discover.adding': 'Adding…',
  'accounts.discover.added': 'Added {n}',
  'accounts.discover.addedOne': 'Added',
  'accounts.discover.addError': 'Failed to add',
  'accounts.discover.needsProfileUrl': 'Missing profile URL; add manually',
  'accounts.discover.cannotAdd': 'One-click add not supported',
  'accounts.discover.total': 'Total {n} candidates',
  'positioning.rules.stance': 'Stance',

  'footer.hint': 'TopicBar · local first',
}

const CSS = `
#dsh-topicbar-root { display:flex; flex-direction:column; height:100%; min-height:0; color:var(--dsw-alias-label-primary); background:var(--dsw-alias-bg-base); font: inherit; }
#dsh-topicbar-root .tb-topbar { display:flex; align-items:center; gap:12px; padding:10px 16px; border-bottom:1px solid var(--dsw-alias-separator-primary); background:var(--dsw-alias-bg-l1); }
#dsh-topicbar-root .tb-brand { font-size:18px; font-weight:600; white-space:nowrap; }
#dsh-topicbar-root .tb-search { flex:1; max-width:520px; height:32px; border:1px solid var(--dsw-alias-border-l2); border-radius:8px; background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-label-primary); padding:0 10px; outline:none; }
#dsh-topicbar-root .tb-search:focus { border-color:var(--dsw-alias-brand-primary); }
#dsh-topicbar-root .tb-btn { border:1px solid var(--dsw-alias-border-l2); background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-label-primary); border-radius:8px; height:32px; padding:0 10px; cursor:pointer; }
#dsh-topicbar-root .tb-btn:hover { background:var(--dsw-alias-interactive-bg-hover); }
#dsh-topicbar-root .tb-btn[data-active="true"] { border-color:var(--dsw-alias-brand-primary); background:var(--dsw-alias-interactive-bg-active); }
#dsh-topicbar-root .tb-btn[aria-busy="true"] { opacity:.7; }
#dsh-topicbar-root .tb-badge { display:inline-block; font-size:11px; border:1px solid var(--dsw-alias-border-l1); border-radius:999px; padding:1px 7px; color:var(--dsw-alias-label-secondary); white-space:nowrap; }
#dsh-topicbar-root .tb-login-link { color:var(--dsw-alias-brand-primary); }
#dsh-topicbar-root .tb-empty { border:1px dashed var(--dsw-alias-border-l2); border-radius:10px; padding:22px 18px; margin-top:12px; display:flex; flex-direction:column; align-items:center; gap:10px; text-align:center; color:var(--dsw-alias-label-secondary); }
#dsh-topicbar-root .tb-guide { margin-top:12px; }
#dsh-topicbar-root .tb-guide-steps { margin:8px 0; padding-left:20px; line-height:1.8; font-size:13px; color:var(--dsw-alias-label-secondary); }
#dsh-topicbar-root .tb-guide-actions { display:flex; gap:8px; align-items:center; margin-top:8px; }
#dsh-topicbar-root button:focus-visible, #dsh-topicbar-root a:focus-visible, #dsh-topicbar-root input:focus-visible, #dsh-topicbar-root select:focus-visible, #dsh-topicbar-root textarea:focus-visible { outline:2px solid var(--dsw-alias-brand-primary); outline-offset:2px; }
#dsh-topicbar-root .tb-body { display:flex; flex:1; min-height:0; }
#dsh-topicbar-root .tb-nav { width:190px; flex:none; border-right:1px solid var(--dsw-alias-separator-primary); background:var(--dsw-alias-bg-l1); padding:12px 8px; display:flex; flex-direction:column; gap:2px; }
#dsh-topicbar-root .tb-nav-item { display:flex; align-items:center; gap:8px; width:100%; text-align:left; border:0; background:transparent; color:var(--dsw-alias-label-secondary); padding:8px 10px; border-radius:8px; cursor:pointer; font-size:14px; }
#dsh-topicbar-root .tb-nav-item:hover { background:var(--dsw-alias-interactive-bg-hover); color:var(--dsw-alias-label-primary); }
#dsh-topicbar-root .tb-nav-item[data-active="true"] { background:var(--dsw-alias-interactive-bg-active); color:var(--dsw-alias-label-primary); font-weight:600; }
#dsh-topicbar-root .tb-content { flex:1; min-width:0; overflow:auto; padding:20px 28px; }
#dsh-topicbar-root .tb-page-title { margin:0 0 8px; font-size:20px; font-weight:600; }
#dsh-topicbar-root .tb-muted { color:var(--dsw-alias-label-secondary); }
#dsh-topicbar-root .tb-card { border:1px solid var(--dsw-alias-border-l1); background:var(--dsw-alias-card-fill); border-radius:10px; padding:16px; margin-top:12px; }
#dsh-topicbar-root .tb-kv { display:grid; grid-template-columns:160px 1fr; gap:6px 12px; font-size:13px; }
#dsh-topicbar-root .tb-kv dt { color:var(--dsw-alias-label-secondary); }
#dsh-topicbar-root .tb-kv dd { margin:0; word-break:break-all; }
#dsh-topicbar-root .tb-error { color:var(--dsw-alias-state-error-primary); }
#dsh-topicbar-root .tb-ok { color:var(--dsw-alias-state-success-primary); }
#dsh-topicbar-root .tb-toolbar { display:flex; flex-wrap:wrap; align-items:center; gap:10px; margin:14px 0 10px; }
#dsh-topicbar-root .tb-select { height:32px; border:1px solid var(--dsw-alias-border-l2); border-radius:8px; background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-label-primary); padding:0 8px; }
#dsh-topicbar-root .tb-sub { margin:4px 0 0; font-size:13px; }
#dsh-topicbar-root .tb-sourcebar { display:flex; flex-wrap:wrap; gap:6px; margin:8px 0 14px; }
#dsh-topicbar-root .tb-chip { font-size:12px; border:1px solid var(--dsw-alias-border-l1); border-radius:999px; padding:3px 9px; color:var(--dsw-alias-label-secondary); }
#dsh-topicbar-root .tb-chip[data-state="ok"] { color:var(--dsw-alias-state-success-primary); }
#dsh-topicbar-root .tb-chip[data-state="error"] { color:var(--dsw-alias-state-error-primary); }
#dsh-topicbar-root .tb-chip[data-state="cooling"] { color:var(--dsw-alias-state-warning-primary); }
#dsh-topicbar-root .tb-list { display:grid; gap:10px; }
#dsh-topicbar-root .tb-item { display:block; border:1px solid var(--dsw-alias-border-l1); background:var(--dsw-alias-card-fill); border-radius:10px; padding:12px 14px; color:inherit; text-decoration:none; }
#dsh-topicbar-root .tb-item:hover { border-color:var(--dsw-alias-brand-primary); }
#dsh-topicbar-root .tb-item-head { display:flex; align-items:baseline; gap:10px; }
#dsh-topicbar-root .tb-rank { color:var(--dsw-alias-brand-primary); font-weight:600; font-size:13px; min-width:24px; }
#dsh-topicbar-root .tb-item-title { font-weight:600; font-size:15px; }
#dsh-topicbar-root .tb-item-meta { margin-top:6px; font-size:12px; color:var(--dsw-alias-label-secondary); display:flex; flex-wrap:wrap; gap:10px; }
#dsh-topicbar-root .tb-item-summary { margin-top:6px; font-size:13px; color:var(--dsw-alias-label-secondary); line-height:1.5; }
#dsh-topicbar-root .tb-item-title a { color:inherit; text-decoration:none; }
#dsh-topicbar-root .tb-item-title a:hover { text-decoration:underline; }
#dsh-topicbar-root .tb-fav { margin-left:auto; height:26px; font-size:12px; }
#dsh-topicbar-root .tb-failures { display:grid; grid-template-columns:repeat(auto-fit,minmax(280px,1fr)); gap:10px; margin-bottom:12px; }
#dsh-topicbar-root .tb-failure { margin-top:0; border-color:var(--dsw-alias-state-warning-primary); }
#dsh-topicbar-root .tb-failure[data-state="error"] { border-color:var(--dsw-alias-state-error-primary); }
#dsh-topicbar-root .tb-failure-head { display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:6px; }
#dsh-topicbar-root .tb-failure-actions { margin-top:8px; }
#dsh-topicbar-root .tb-pager { display:flex; align-items:center; gap:12px; margin-top:16px; font-size:13px; }
#dsh-topicbar-root .tb-searchform { display:flex; flex-wrap:wrap; align-items:center; gap:8px; margin:12px 0 10px; }
#dsh-topicbar-root .tb-input { height:32px; border:1px solid var(--dsw-alias-border-l2); border-radius:8px; background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-label-primary); padding:0 10px; }
#dsh-topicbar-root .tb-search-input { flex:1; min-width:220px; }
#dsh-topicbar-root .tb-platforms { display:flex; flex-wrap:wrap; gap:6px; margin:6px 0; }
#dsh-topicbar-root .tb-plat-toggle { cursor:pointer; font-size:12px; border:1px solid var(--dsw-alias-border-l1); border-radius:999px; padding:3px 9px; background:transparent; color:var(--dsw-alias-label-secondary); }
#dsh-topicbar-root .tb-plat-toggle[data-active="true"] { border-color:var(--dsw-alias-brand-primary); color:var(--dsw-alias-label-primary); }
#dsh-topicbar-root .tb-result { display:grid; grid-template-columns:1fr 220px; gap:14px; }
#dsh-topicbar-root .tb-result-cover { width:220px; height:124px; object-fit:cover; border-radius:8px; }
#dsh-topicbar-root .tb-result-actions { margin-top:8px; display:flex; gap:8px; }
#dsh-topicbar-root .tb-drawer-overlay { position:fixed; inset:0; background:rgba(0,0,0,.35); z-index:9999; display:flex; justify-content:flex-end; }
#dsh-topicbar-root .tb-drawer { width:min(760px, 92vw); height:100%; overflow:auto; background:var(--dsw-alias-bg-base); border-left:1px solid var(--dsw-alias-border-l1); padding:24px 28px; box-sizing:border-box; }
#dsh-topicbar-root .tb-drawer-head { display:flex; align-items:flex-start; justify-content:space-between; gap:12px; }
#dsh-topicbar-root .tb-drawer h2 { margin:0 0 8px; font-size:20px; }
#dsh-topicbar-root .tb-drawer-meta { display:flex; flex-wrap:wrap; gap:10px; font-size:12px; color:var(--dsw-alias-label-secondary); margin:8px 0 14px; }
#dsh-topicbar-root .tb-md { font-size:14px; line-height:1.7; white-space:pre-wrap; word-break:break-word; }
#dsh-topicbar-root .tb-md h3 { font-size:16px; margin:14px 0 6px; }
#dsh-topicbar-root .tb-md p { margin:0 0 8px; }
#dsh-topicbar-root .tb-lib-bar { display:flex; flex-wrap:wrap; gap:8px; align-items:center; margin:10px 0; }
#dsh-topicbar-root .tb-lib-toolbar { display:flex; flex-wrap:wrap; gap:8px; align-items:center; margin:10px 0; }
#dsh-topicbar-root .tb-lib-cards { display:grid; grid-template-columns:repeat(auto-fill,minmax(260px,1fr)); gap:10px; }
#dsh-topicbar-root .tb-lib-card { cursor:pointer; text-align:left; }
#dsh-topicbar-root .tb-lib-row { display:grid; grid-template-columns:28px 1fr 100px 160px; gap:8px; align-items:center; padding:8px 4px; border-bottom:1px solid var(--dsw-alias-border-l1); font-size:13px; }
#dsh-topicbar-root .tb-lib-tag { display:inline-block; font-size:12px; border:1px solid var(--dsw-alias-border-l1); border-radius:999px; padding:1px 7px; margin:2px 3px 0 0; color:var(--dsw-alias-label-secondary); }
#dsh-topicbar-root .tb-lib-form { border:1px solid var(--dsw-alias-border-l1); border-radius:8px; padding:10px; margin:8px 0; display:flex; flex-wrap:wrap; gap:8px; align-items:center; }
#dsh-topicbar-root .tb-lib-form textarea { width:100%; min-height:84px; border:1px solid var(--dsw-alias-border-l2); border-radius:8px; background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-label-primary); padding:8px; }
#dsh-topicbar-root .tb-board-wrap { max-width:100%; padding-bottom:4px; }
#dsh-topicbar-root .tb-board { display:grid; grid-template-columns:repeat(auto-fit, minmax(200px, 1fr)); gap:8px; align-items:start; margin-top:10px; min-width:0; }
#dsh-topicbar-root .tb-col { background:var(--dsw-alias-bg-l1); border-radius:8px; padding:8px; min-height:120px; }
#dsh-topicbar-root .tb-col h3 { font-size:13px; margin:0 0 6px; }
#dsh-topicbar-root .tb-topic { display:block; width:100%; text-align:left; border:1px solid var(--dsw-alias-border-l1); background:var(--dsw-alias-card-fill); border-radius:8px; padding:8px; margin-bottom:6px; color:inherit; }
#dsh-topicbar-root .tb-topic-title { font-size:13px; font-weight:600; }
#dsh-topicbar-root .tb-topic-meta { font-size:12px; color:var(--dsw-alias-label-secondary); margin-top:3px; }
#dsh-topicbar-root .tb-topic-evidence { font-size:12px; border-left:2px solid var(--dsw-alias-brand-primary); padding-left:6px; margin:4px 0; }
#dsh-topicbar-root .tb-btn:disabled { opacity:.55; cursor:not-allowed; }
#dsh-topicbar-root .tb-account-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(300px,1fr)); gap:12px; margin-top:14px; align-items:start; }
#dsh-topicbar-root .tb-account-card { margin-top:0; min-width:0; display:flex; flex-direction:column; gap:9px; }
#dsh-topicbar-root .tb-account-head { display:flex; align-items:flex-start; gap:10px; min-width:0; }
#dsh-topicbar-root .tb-avatar { width:40px; height:40px; border-radius:50%; flex:none; object-fit:cover; border:1px solid var(--dsw-alias-border-l1); background:var(--dsw-alias-bg-l1); display:inline-flex; align-items:center; justify-content:center; font-weight:600; color:var(--dsw-alias-label-secondary); overflow:hidden; }
#dsh-topicbar-root .tb-avatar img { width:100%; height:100%; object-fit:cover; display:block; }
#dsh-topicbar-root .tb-account-info { flex:1; min-width:0; }
#dsh-topicbar-root .tb-account-name { font-size:15px; font-weight:600; overflow-wrap:anywhere; }
#dsh-topicbar-root .tb-account-handle { font-size:12px; color:var(--dsw-alias-label-secondary); overflow-wrap:anywhere; margin-top:2px; }
#dsh-topicbar-root .tb-account-bio { font-size:13px; color:var(--dsw-alias-label-secondary); line-height:1.5; overflow-wrap:anywhere; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; }
#dsh-topicbar-root .tb-account-stats { display:flex; flex-wrap:wrap; gap:14px; }
#dsh-topicbar-root .tb-account-stat { min-width:58px; }
#dsh-topicbar-root .tb-account-stat b { display:block; font-size:17px; line-height:1.2; }
#dsh-topicbar-root .tb-account-stat span { font-size:11px; color:var(--dsw-alias-label-secondary); }
#dsh-topicbar-root .tb-account-rows { display:flex; flex-direction:column; gap:4px; font-size:12px; color:var(--dsw-alias-label-secondary); overflow-wrap:anywhere; }
#dsh-topicbar-root .tb-account-note { font-size:12px; color:var(--dsw-alias-label-secondary); border-left:2px solid var(--dsw-alias-border-l2); padding-left:7px; overflow-wrap:anywhere; white-space:pre-wrap; }
#dsh-topicbar-root .tb-account-actions { display:flex; flex-wrap:wrap; gap:8px; align-items:center; margin-top:2px; }
#dsh-topicbar-root .tb-chip[data-state="pending"] { color:var(--dsw-alias-state-warning-primary); }
#dsh-topicbar-root .tb-notice { margin-top:10px; font-size:13px; border:1px solid var(--dsw-alias-border-l1); border-radius:8px; padding:8px 10px; background:var(--dsw-alias-bg-l1); overflow-wrap:anywhere; }
#dsh-topicbar-root .tb-offline { margin:8px 16px 0; padding:7px 11px; font-size:12px; border:1px solid var(--dsw-alias-state-warning-primary); border-radius:8px; color:var(--dsw-alias-state-warning-primary); background:var(--dsw-alias-bg-l1); overflow-wrap:anywhere; }
#dsh-topicbar-root .tb-merged { margin-top:8px; font-size:12px; border-top:1px dashed var(--dsw-alias-border-l1); padding-top:7px; display:flex; flex-direction:column; gap:4px; }
#dsh-topicbar-root .tb-merged-item { overflow-wrap:anywhere; }
#dsh-topicbar-root .tb-bench-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(420px,1fr)); gap:12px; margin-top:12px; align-items:start; }
#dsh-topicbar-root .tb-bench-card { margin-top:0; min-width:0; display:flex; flex-direction:column; gap:10px; }
#dsh-topicbar-root .tb-bench-head { display:flex; align-items:flex-start; gap:10px; min-width:0; }
#dsh-topicbar-root .tb-bench-title { font-size:15px; font-weight:600; overflow-wrap:anywhere; }
#dsh-topicbar-root .tb-bench-title a { color:inherit; text-decoration:none; }
#dsh-topicbar-root .tb-bench-title a:hover { text-decoration:underline; }
#dsh-topicbar-root .tb-bench-actions { display:flex; flex-wrap:wrap; gap:8px; align-items:center; }
#dsh-topicbar-root .tb-edit-form { border:1px solid var(--dsw-alias-border-l1); border-radius:8px; padding:10px; display:flex; flex-direction:column; gap:8px; }
#dsh-topicbar-root .tb-edit-form input { width:100%; box-sizing:border-box; }
#dsh-topicbar-root .tb-group-tabs { display:flex; flex-wrap:wrap; gap:6px; margin-top:12px; }
#dsh-topicbar-root .tb-group-tab { cursor:pointer; border:1px solid var(--dsw-alias-border-l1); border-radius:999px; padding:4px 11px; background:transparent; color:var(--dsw-alias-label-secondary); font-size:12px; }
#dsh-topicbar-root .tb-group-tab[data-active="true"] { border-color:var(--dsw-alias-brand-primary); color:var(--dsw-alias-label-primary); font-weight:600; }
#dsh-topicbar-root .tb-add-form { border:1px solid var(--dsw-alias-border-l1); border-radius:10px; padding:12px; margin-top:12px; display:flex; flex-direction:column; gap:10px; background:var(--dsw-alias-bg-l1); }
#dsh-topicbar-root .tb-add-form-row { display:flex; flex-wrap:wrap; gap:8px; align-items:flex-end; }
#dsh-topicbar-root .tb-field { display:flex; flex-direction:column; gap:4px; min-width:140px; flex:1; }
#dsh-topicbar-root .tb-field > span { font-size:12px; color:var(--dsw-alias-label-secondary); }
#dsh-topicbar-root .tb-field input, #dsh-topicbar-root .tb-field select { width:100%; box-sizing:border-box; }
#dsh-topicbar-root .tb-works { border-top:1px solid var(--dsw-alias-border-l1); padding-top:9px; }
#dsh-topicbar-root .tb-works-head { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:8px; }
#dsh-topicbar-root .tb-works-title { font-size:13px; font-weight:600; }
#dsh-topicbar-root .tb-work-list { display:flex; flex-direction:column; gap:7px; margin-top:8px; }
#dsh-topicbar-root .tb-work { border:1px solid var(--dsw-alias-border-l1); border-radius:8px; padding:8px 9px; min-width:0; }
#dsh-topicbar-root .tb-work-head { display:flex; align-items:flex-start; gap:8px; justify-content:space-between; }
#dsh-topicbar-root .tb-work-title { font-size:13px; font-weight:600; overflow-wrap:anywhere; min-width:0; }
#dsh-topicbar-root .tb-work-title a { color:inherit; text-decoration:none; }
#dsh-topicbar-root .tb-work-title a:hover { text-decoration:underline; }
#dsh-topicbar-root .tb-work-meta { display:flex; flex-wrap:wrap; gap:8px; margin-top:5px; font-size:11px; color:var(--dsw-alias-label-secondary); overflow-wrap:anywhere; }
#dsh-topicbar-root .tb-viral { flex:none; font-size:11px; font-weight:600; border-radius:999px; padding:2px 8px; border:1px solid var(--dsw-alias-border-l1); white-space:nowrap; }
#dsh-topicbar-root .tb-viral[data-level="max"] { color:var(--dsw-alias-state-error-primary); border-color:var(--dsw-alias-state-error-primary); }
#dsh-topicbar-root .tb-viral[data-level="viral"] { color:var(--dsw-alias-state-warning-primary); border-color:var(--dsw-alias-state-warning-primary); }
#dsh-topicbar-root .tb-viral[data-level="potential"] { color:var(--dsw-alias-brand-primary); border-color:var(--dsw-alias-brand-primary); }
#dsh-topicbar-root .tb-viral[data-level="normal"], #dsh-topicbar-root .tb-viral[data-level="low"], #dsh-topicbar-root .tb-viral[data-level="insufficient"] { color:var(--dsw-alias-label-secondary); }
#dsh-topicbar-root .tb-chart { margin-top:2px; min-width:0; }
#dsh-topicbar-root .tb-chart svg { width:100%; height:auto; display:block; }
#dsh-topicbar-root .tb-chart-legend { display:flex; flex-wrap:wrap; gap:12px; font-size:12px; color:var(--dsw-alias-label-secondary); margin:4px 0 2px; }
#dsh-topicbar-root .tb-chart-legend i { display:inline-block; width:14px; height:2px; vertical-align:middle; margin-right:5px; }
#dsh-topicbar-root .tb-section-title { font-size:13px; font-weight:600; margin:14px 0 4px; }
#dsh-topicbar-root .tb-add-toggle { margin-top:12px; }
#dsh-topicbar-root .tb-settings-section { margin-top:14px; }
#dsh-topicbar-root .tb-settings-section:first-child { margin-top:0; }
#dsh-topicbar-root .tb-settings-section h3 { margin:0 0 8px; font-size:14px; }
#dsh-topicbar-root .tb-settings-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(220px,1fr)); gap:10px 18px; align-items:end; }
#dsh-topicbar-root .tb-settings-row { display:flex; flex-direction:column; gap:4px; font-size:13px; }
#dsh-topicbar-root .tb-settings-row > span { color:var(--dsw-alias-label-secondary); font-size:12px; }
#dsh-topicbar-root .tb-settings-source-list { display:grid; grid-template-columns:repeat(auto-fit,minmax(220px,1fr)); gap:2px 12px; max-height:220px; overflow:auto; border:1px solid var(--dsw-alias-border-l1); border-radius:8px; padding:8px; margin-top:6px; }
#dsh-topicbar-root .tb-settings-source { display:flex; gap:7px; align-items:center; font-size:12px; min-width:0; }
#dsh-topicbar-root .tb-settings-source span { overflow-wrap:anywhere; }
#dsh-topicbar-root .tb-settings-source em { color:var(--dsw-alias-label-secondary); font-style:normal; font-size:11px; margin-left:auto; white-space:nowrap; }
#dsh-topicbar-root .tb-settings-actions { display:flex; flex-wrap:wrap; gap:8px; align-items:center; margin-top:10px; }
#dsh-topicbar-root .tb-settings-list { display:flex; flex-direction:column; gap:6px; }
#dsh-topicbar-root .tb-settings-item { border:1px solid var(--dsw-alias-border-l1); border-radius:8px; padding:7px 9px; display:flex; flex-wrap:wrap; gap:8px 12px; align-items:center; font-size:12px; min-width:0; }
#dsh-topicbar-root .tb-settings-item > .tb-settings-grow { flex:1; min-width:0; overflow-wrap:anywhere; }
#dsh-topicbar-root .tb-log { max-height:220px; overflow:auto; border:1px solid var(--dsw-alias-border-l1); border-radius:8px; padding:8px; font-size:11px; line-height:1.5; white-space:pre-wrap; overflow-wrap:anywhere; background:var(--dsw-alias-bg-l1); margin-top:6px; }
#dsh-topicbar-root .tb-run-table { width:100%; border-collapse:collapse; font-size:12px; }
#dsh-topicbar-root .tb-run-table th, #dsh-topicbar-root .tb-run-table td { text-align:left; padding:5px 8px; border-bottom:1px solid var(--dsw-alias-border-l1); vertical-align:top; }
#dsh-topicbar-root .tb-run-table th { color:var(--dsw-alias-label-secondary); font-weight:500; white-space:nowrap; }
#dsh-topicbar-root .tb-run-table-wrap { overflow-x:auto; border:1px solid var(--dsw-alias-border-l1); border-radius:8px; }
#dsh-topicbar-root .tb-tabs { display:flex; gap:4px; flex-wrap:wrap; border-bottom:1px solid var(--dsw-alias-separator-primary); margin:8px 0 12px; }
#dsh-topicbar-root .tb-tab { appearance:none; border:0; background:transparent; color:var(--dsw-alias-label-secondary); font:inherit; font-size:13px; padding:7px 12px; border-bottom:2px solid transparent; cursor:pointer; border-radius:0; }
#dsh-topicbar-root .tb-tab:hover { color:var(--dsw-alias-label-primary); }
#dsh-topicbar-root .tb-tab[aria-selected="true"] { color:var(--dsw-alias-label-primary); border-bottom-color:var(--dsw-alias-brand-primary, #4f7cff); font-weight:600; }
#dsh-topicbar-root .tb-chip { display:inline-flex; align-items:center; gap:4px; padding:1px 7px; border-radius:999px; font-size:11px; line-height:1.6; border:1px solid var(--dsw-alias-border-l1); background:var(--dsw-alias-bg-l1); color:var(--dsw-alias-label-secondary); white-space:nowrap; }
#dsh-topicbar-root .tb-chip[data-tone="accent"] { color:var(--dsw-alias-brand-primary, #4f7cff); border-color:var(--dsw-alias-brand-primary, #4f7cff); }
#dsh-topicbar-root .tb-chip[data-origin="own"] { color:#2f7d4f; border-color:#2f7d4f; }
#dsh-topicbar-root .tb-chip[data-origin="own_article"] { color:#2f7d4f; border-color:#2f7d4f; }
#dsh-topicbar-root .tb-chip[data-origin="competitor"] { color:#a35a12; border-color:#a35a12; }
#dsh-topicbar-root .tb-chip[data-tone="danger"] { color:#b42318; border-color:#b42318; }
#dsh-topicbar-root .tb-domain-list, #dsh-topicbar-root .tb-cand-list, #dsh-topicbar-root .tb-method-list, #dsh-topicbar-root .tb-bench-discover { display:flex; flex-direction:column; gap:10px; }
#dsh-topicbar-root .tb-domain-card { border:1px solid var(--dsw-alias-border-l1); border-radius:10px; padding:10px 12px; display:flex; flex-direction:column; gap:6px; }
#dsh-topicbar-root .tb-domain-head { display:flex; flex-wrap:wrap; gap:6px 10px; align-items:center; justify-content:space-between; }
#dsh-topicbar-root .tb-domain-name { font-weight:600; font-size:13px; overflow-wrap:anywhere; }
#dsh-topicbar-root .tb-domain-meta { display:flex; flex-wrap:wrap; gap:4px 10px; font-size:12px; color:var(--dsw-alias-label-secondary); }
#dsh-topicbar-root .tb-domain-actions, #dsh-topicbar-root .tb-cand-actions, #dsh-topicbar-root .tb-explain-actions { display:flex; flex-wrap:wrap; gap:6px; align-items:center; }
#dsh-topicbar-root .tb-domain-rule { font-size:12px; overflow-wrap:anywhere; }
#dsh-topicbar-root .tb-domain-templates { display:flex; flex-wrap:wrap; gap:6px; margin:6px 0; }
#dsh-topicbar-root .tb-template-btn { appearance:none; border:1px dashed var(--dsw-alias-border-l1); background:var(--dsw-alias-bg-l1); color:var(--dsw-alias-label-primary); font:inherit; font-size:12px; padding:4px 9px; border-radius:999px; cursor:pointer; }
#dsh-topicbar-root .tb-form-grid { display:grid; grid-template-columns:repeat(auto-fit, minmax(200px, 1fr)); gap:8px 12px; }
#dsh-topicbar-root .tb-feed-item { border:1px solid var(--dsw-alias-border-l1); border-radius:8px; padding:8px 10px; display:flex; flex-direction:column; gap:4px; }
#dsh-topicbar-root .tb-feed-title { font-size:13px; font-weight:500; overflow-wrap:anywhere; text-decoration:none; color:inherit; }
#dsh-topicbar-root .tb-feed-title:hover { text-decoration:underline; }
#dsh-topicbar-root .tb-cand-card { border:1px solid var(--dsw-alias-border-l1); border-radius:10px; padding:10px 12px; display:flex; flex-direction:column; gap:6px; }
#dsh-topicbar-root .tb-cand-card[data-duplicate="true"] { opacity:.62; border-style:dashed; }
#dsh-topicbar-root .tb-cand-head { display:flex; flex-wrap:wrap; gap:6px 10px; align-items:baseline; justify-content:space-between; }
#dsh-topicbar-root .tb-cand-title { font-weight:600; font-size:13px; overflow-wrap:anywhere; color:inherit; text-decoration:none; }
#dsh-topicbar-root .tb-cand-title:hover { text-decoration:underline; }
#dsh-topicbar-root .tb-cand-score { font-size:12px; font-weight:600; color:var(--dsw-alias-label-primary); white-space:nowrap; }
#dsh-topicbar-root .tb-cand-meta { display:flex; flex-wrap:wrap; gap:4px 6px; align-items:center; font-size:12px; color:var(--dsw-alias-label-secondary); }
#dsh-topicbar-root .tb-cand-reasons { margin:4px 0 0; padding-left:18px; font-size:12px; color:var(--dsw-alias-label-secondary); }
#dsh-topicbar-root .tb-cand-brief { font-size:12px; color:var(--dsw-alias-label-secondary); overflow-wrap:anywhere; }
#dsh-topicbar-root .tb-cand-key { font-family:ui-monospace, SFMono-Regular, Menlo, monospace; font-size:11px; color:var(--dsw-alias-label-secondary); overflow-wrap:anywhere; }
#dsh-topicbar-root .tb-explain { border-top:1px dashed var(--dsw-alias-border-l1); margin-top:6px; padding-top:6px; display:flex; flex-direction:column; gap:4px; font-size:12px; }
#dsh-topicbar-root .tb-breakdown { display:flex; flex-wrap:wrap; gap:4px 8px; font-size:12px; }
#dsh-topicbar-root .tb-method-card { border:1px solid var(--dsw-alias-border-l1); border-radius:10px; padding:10px 12px; display:flex; flex-direction:column; gap:6px; }
#dsh-topicbar-root .tb-method-detail { border:1px solid var(--dsw-alias-border-l1); border-radius:10px; padding:12px; font-size:13px; overflow-wrap:anywhere; }
#dsh-topicbar-root .tb-ideation { border:1px solid var(--dsw-alias-border-l1); border-radius:10px; padding:10px 12px; display:flex; flex-direction:column; gap:6px; }
#dsh-topicbar-root .tb-prompt-box { font-family:ui-monospace, SFMono-Regular, Menlo, monospace; font-size:11px; line-height:1.5; white-space:pre-wrap; overflow-wrap:anywhere; max-height:260px; overflow:auto; background:var(--dsw-alias-bg-l1); border:1px solid var(--dsw-alias-border-l1); border-radius:8px; padding:8px; }
#dsh-topicbar-root .tb-raw-json { font-family:ui-monospace, SFMono-Regular, Menlo, monospace; font-size:11px; line-height:1.45; white-space:pre-wrap; overflow-wrap:anywhere; max-height:240px; overflow:auto; background:var(--dsw-alias-bg-l1); border:1px solid var(--dsw-alias-border-l1); border-radius:8px; padding:8px; }
#dsh-topicbar-root .tb-analyze-box { border-top:1px dashed var(--dsw-alias-border-l1); margin-top:8px; padding-top:8px; display:flex; flex-direction:column; gap:6px; font-size:12px; }
#dsh-topicbar-root .tb-analyze-grid { display:grid; grid-template-columns:repeat(auto-fit, minmax(160px, 1fr)); gap:6px 12px; }
#dsh-topicbar-root .tb-discover-card { border:1px solid var(--dsw-alias-border-l1); border-radius:10px; padding:10px 12px; display:flex; flex-direction:column; gap:6px; }
#dsh-topicbar-root .tb-discover-head { display:flex; flex-wrap:wrap; gap:6px 10px; align-items:baseline; justify-content:space-between; }
#dsh-topicbar-root .tb-discover-name { font-weight:600; font-size:13px; overflow-wrap:anywhere; }
#dsh-topicbar-root .tb-baseline { border:1px solid var(--dsw-alias-border-l1); border-radius:10px; padding:10px 12px; display:flex; flex-direction:column; gap:6px; margin:10px 0; }
#dsh-topicbar-root .tb-baseline-grid { display:grid; grid-template-columns:repeat(auto-fit, minmax(150px, 1fr)); gap:6px 12px; font-size:12px; }
#dsh-topicbar-root .tb-pos-grid { display:grid; grid-template-columns:repeat(auto-fit, minmax(280px, 1fr)); gap:12px; align-items:start; }
#dsh-topicbar-root .tb-rules-list, #dsh-topicbar-root .tb-feedback-list { display:flex; flex-direction:column; gap:6px; }
#dsh-topicbar-root .tb-rule-item { border:1px solid var(--dsw-alias-border-l1); border-radius:8px; padding:6px 9px; display:flex; flex-wrap:wrap; gap:6px 10px; align-items:center; font-size:12px; }
#dsh-topicbar-root .tb-cap-table { width:100%; border-collapse:collapse; font-size:12px; }
#dsh-topicbar-root .tb-cap-table th, #dsh-topicbar-root .tb-cap-table td { text-align:left; padding:5px 8px; border-bottom:1px solid var(--dsw-alias-border-l1); vertical-align:top; }
#dsh-topicbar-root .tb-cap-table th { color:var(--dsw-alias-label-secondary); font-weight:500; white-space:nowrap; }
#dsh-topicbar-root .tb-cap-table-wrap { overflow-x:auto; border:1px solid var(--dsw-alias-border-l1); border-radius:8px; }
#dsh-topicbar-root .tb-copied { color:var(--dsw-alias-label-secondary); font-size:12px; }
#dsh-topicbar-root .tb-metrics { display:grid; grid-template-columns:repeat(auto-fit, minmax(140px, 1fr)); gap:8px 12px; margin:6px 0; }
#dsh-topicbar-root .tb-metric-label { font-size:12px; color:var(--dsw-alias-label-secondary); }
#dsh-topicbar-root .tb-metric-value { font-size:14px; font-weight:600; overflow-wrap:anywhere; }
#dsh-topicbar-root .tb-chip-row { display:flex; flex-wrap:wrap; gap:6px; margin:4px 0; }
#dsh-topicbar-root .tb-account-analysis { margin-top:8px; border-top:1px dashed var(--dsw-alias-border-l1); padding-top:8px; }
#dsh-topicbar-root .tb-analysis-result { display:flex; flex-direction:column; gap:6px; margin-top:6px; }
#dsh-topicbar-root .tb-domain-row { border:1px solid var(--dsw-alias-border-l1); border-radius:10px; padding:10px 12px; display:flex; flex-direction:column; gap:6px; margin-top:8px; }
#dsh-topicbar-root .tb-btn-danger { color:#b42318; border-color:#b42318; }
#dsh-topicbar-root .tb-warn { color:#a35a12; font-size:12px; }
#dsh-topicbar-root .tb-chip-kind { font-size:11px; }
#dsh-topicbar-root .tb-chip-domain { font-size:11px; }
#dsh-topicbar-root .tb-ideation-raw, #dsh-topicbar-root .tb-onboarding { margin-top:8px; }
#dsh-topicbar-root .tb-json { font-family:ui-monospace, SFMono-Regular, Menlo, monospace; font-size:11px; line-height:1.45; white-space:pre-wrap; overflow-wrap:anywhere; max-height:240px; overflow:auto; background:var(--dsw-alias-bg-l1); border:1px solid var(--dsw-alias-border-l1); border-radius:8px; padding:8px; }
#dsh-topicbar-root .tb-checkbox, #dsh-topicbar-root .tb-checkbox-list { display:inline-flex; align-items:center; gap:6px; font-size:13px; }
#dsh-topicbar-root .tb-checkbox-list { display:flex; flex-wrap:wrap; gap:6px 12px; }
#dsh-topicbar-root .tb-method-doc { border:1px solid var(--dsw-alias-border-l1); border-radius:10px; padding:12px; font-size:13px; overflow-wrap:anywhere; }
#dsh-topicbar-root .tb-method-item { border:1px solid var(--dsw-alias-border-l1); border-radius:10px; padding:10px 12px; display:flex; flex-direction:column; gap:6px; }
#dsh-topicbar-root .tb-steps { margin:0; padding-left:18px; font-size:12px; color:var(--dsw-alias-label-secondary); }
@media (max-width: 600px) {
  #dsh-topicbar-root .tb-topbar { flex-wrap:wrap; gap:8px; padding:8px 10px; }
  #dsh-topicbar-root .tb-brand { flex:1 1 auto; font-size:16px; }
  #dsh-topicbar-root .tb-search { order:3; flex:1 1 100%; width:100%; max-width:none; min-width:0; box-sizing:border-box; }
  #dsh-topicbar-root .tb-body { flex-direction:column; }
  #dsh-topicbar-root .tb-nav { width:100%; flex-direction:row; overflow-x:auto; border-right:0; border-bottom:1px solid var(--dsw-alias-separator-primary); padding:6px 8px; gap:4px; box-sizing:border-box; }
  #dsh-topicbar-root .tb-nav-item { width:auto; flex:none; white-space:nowrap; padding:6px 10px; }
  #dsh-topicbar-root .tb-content { padding:14px 12px; }
  #dsh-topicbar-root .tb-account-grid, #dsh-topicbar-root .tb-bench-grid, #dsh-topicbar-root .tb-result, #dsh-topicbar-root .tb-lib-cards, #dsh-topicbar-root .tb-failures, #dsh-topicbar-root .tb-settings-grid, #dsh-topicbar-root .tb-settings-source-list { grid-template-columns:1fr; }
  #dsh-topicbar-root .tb-result-cover { width:100%; height:auto; max-height:200px; }
  #dsh-topicbar-root .tb-lib-row { grid-template-columns:24px minmax(0,1fr); }
  #dsh-topicbar-root .tb-lib-row > :nth-child(n+3) { display:none; }
  #dsh-topicbar-root .tb-search-input, #dsh-topicbar-root .tb-searchform .tb-input { min-width:0; flex:1 1 100%; width:100%; box-sizing:border-box; }
  #dsh-topicbar-root .tb-searchform .tb-select { max-width:100%; }
  #dsh-topicbar-root .tb-drawer { width:100%; max-width:100vw; padding:16px; }
  #dsh-topicbar-root .tb-drawer-head h2, #dsh-topicbar-root .tb-work-title, #dsh-topicbar-root .tb-account-name { overflow-wrap:anywhere; }
  #dsh-topicbar-root .tb-field { min-width:100%; }
  #dsh-topicbar-root .tb-add-form-row { align-items:stretch; }
  #dsh-topicbar-root .tb-kv { grid-template-columns:1fr; }
}
`

const NAV_ITEMS = [
  ['discover', 'nav.discover', 'M4'],
  ['library', 'nav.library', 'M4'],
  ['topics', 'nav.topics', 'M4'],
  ['benchmarks', 'nav.benchmarks', 'M5'],
  ['accounts', 'nav.accounts', 'M5'],
  ['positioning', 'nav.positioning', 'M3'],
  ['settings', 'nav.settings', 'M6'],
]

const LIBRARY_PLATFORMS = ['bilibili', 'v2ex', 'juejin', 'youtube', 'github', 'hackernews', 'bluesky', 'mastodon', 'xueqiu', 'wechat', 'sspai', 'telegram', 'web']

function TopicBarIcon(props) {
  const size = props && typeof props.size === 'number' ? props.size : 18
  return React.createElement('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': 'true' },
    React.createElement('path', { d: 'M4 5.5h16v3H4zM4 10.5h10v3H4zM4 15.5h7v3H4z', fill: 'currentColor' }),
    React.createElement('circle', { cx: 18.5, cy: 16.5, r: 2.5, stroke: 'currentColor', strokeWidth: 1.8 }),
  )
}

function useLocaleTick(ctx) {
  const [, setTick] = React.useState(0)
  React.useEffect(() => {
    return ctx.locale.subscribe(() => setTick((x) => x + 1))
  }, [ctx])
}

function TopBar(props) {
  const { t, page, setPage, query, setQuery, onRefresh, onSettings } = props
  const onKey = (e) => { if (e.key === 'Enter' && props.onSearch) props.onSearch() }
  return React.createElement('div', { className: 'tb-topbar' },
    React.createElement('span', { className: 'tb-brand' }, t('meta.title')),
    React.createElement('input', { className: 'tb-search', 'aria-label': t('topbar.searchPlaceholder'), placeholder: t('topbar.searchPlaceholder'), value: query, onChange: (e) => setQuery(e.target.value), onKeyDown: onKey }),
    React.createElement('button', { className: 'tb-btn', type: 'button', 'aria-label': t('topbar.refresh'), onClick: onRefresh }, '⟳'),
    React.createElement('button', { className: 'tb-btn', type: 'button', 'aria-label': t('topbar.settings'), onClick: onSettings }, '⚙'),
  )
}

function formatText(text, vars) {
  return String(text).replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k])))
}

function useDialogFocus(active, onClose) {
  const dialogRef = React.useRef(null)
  const closeRef = React.useRef(onClose)
  closeRef.current = onClose
  React.useEffect(() => {
    if (!active) return
    const dialog = dialogRef.current
    if (!dialog) return
    const previous = document.activeElement
    const focusable = () => Array.from(dialog.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')).filter((el) => !el.hasAttribute('hidden') && el.getAttribute('aria-hidden') !== 'true' && (el.offsetWidth > 0 || el.offsetHeight > 0 || el.getClientRects().length > 0))
    if (!dialog.hasAttribute('tabindex')) dialog.setAttribute('tabindex', '-1')
    const first = focusable()[0]
    if (first) first.focus(); else dialog.focus()
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); closeRef.current(); return }
      if (e.key !== 'Tab') return
      const list = focusable()
      if (!list.length) { e.preventDefault(); dialog.focus(); return }
      const firstEl = list[0]
      const lastEl = list[list.length - 1]
      const current = document.activeElement
      if (e.shiftKey && (current === firstEl || current === dialog || !dialog.contains(current))) { e.preventDefault(); lastEl.focus() }
      else if (!e.shiftKey && (current === lastEl || !dialog.contains(current))) { e.preventDefault(); firstEl.focus() }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      if (previous && typeof previous.focus === 'function' && document.contains(previous)) previous.focus()
    }
  }, [active])
  return dialogRef
}

function sourceState(s) {
  if (s.coolingUntil && Date.parse(s.coolingUntil) > Date.now()) return ['cooling', 'cooling']
  if (s.lastErrorAt && (!s.lastSuccessAt || Date.parse(s.lastErrorAt) > Date.parse(s.lastSuccessAt))) return ['error', 'error']
  if (s.lastSuccessAt) return ['ok', 'ok']
  return ['idle', 'idle']
}

function itemStats(item) {
  let stats = {}
  try { stats = item.stats_json ? JSON.parse(item.stats_json) : {} } catch { stats = {} }
  const parts = []
  if (stats.views !== undefined && stats.views !== null) parts.push('浏览 ' + stats.views)
  if (stats.likes !== undefined && stats.likes !== null) parts.push('赞 ' + stats.likes)
  if (stats.hot !== undefined && stats.hot !== null) parts.push(String(stats.hot))
  return parts
}

function itemSummaryText(item) {
  const s = item && item.summary ? String(item.summary) : ''
  return s.length > 180 ? s.slice(0, 180) + '…' : s
}

function itemTimeText(item) {
  const value = item && (item.published_at || item.fetched_at || item.last_seen_at)
  if (!value) return ''
  const ms = Date.parse(value)
  return Number.isFinite(ms) ? new Date(ms).toLocaleString() : String(value)
}

const TB_ACCOUNT_PLATFORMS = ['bilibili', 'zhihu', 'weibo', 'xiaohongshu', 'douyin', 'wechat', 'x', 'kuaishou']
const TB_BENCHMARK_ADDABLE = ['bilibili', 'weibo', 'douyin', 'x', 'xiaohongshu']
const TB_ERROR_I18N = Object.freeze({
  NOT_LOGGED_IN: 'errors.notLoggedIn',
  RATE_LIMITED: 'errors.rateLimited',
  BROWSER_UNAVAILABLE: 'accounts.noBrowser',
  PLATFORM_LIMITED: 'errors.platformLimited',
  NETWORK_ERROR: 'errors.network',
  CONFLICT: 'errors.conflict',
  NOT_FOUND: 'errors.notFound',
  INVALID_INPUT: 'errors.invalidInput',
  SOURCE_DOWN: 'errors.sourceDown',
  PARSE_ERROR: 'errors.parseError',
  LOGIN_TIMEOUT: 'accounts.loginTimeout',
  OFFLINE: 'errors.offline',
})
const TB_VIRAL_META = Object.freeze({
  '样本不足': ['benchmarks.viral.sampleLow', 'insufficient'],
  '数据偏低': ['benchmarks.viral.dataLow', 'low'],
  '普通': ['benchmarks.viral.normal', 'normal'],
  '潜力': ['benchmarks.viral.potential', 'potential'],
  '爆款': ['benchmarks.viral.viral', 'viral'],
  '现象级': ['benchmarks.viral.max', 'max'],
})

function tbApi(path, options) {
  const opts = options || {}
  const init = {
    credentials: 'same-origin',
    method: opts.method || 'GET',
    headers: Object.assign({}, opts.headers || {}),
  }
  if (opts.body !== undefined) {
    init.body = JSON.stringify(opts.body)
    if (!init.headers['Content-Type']) init.headers['Content-Type'] = 'application/json'
  }
  if (opts.signal) init.signal = opts.signal
  return fetch('/topicbar/api' + path, init).then(async (res) => {
    let payload = null
    try { payload = await res.json() } catch { payload = null }
    if (!payload || payload.ok !== true) {
      const info = payload && payload.error ? payload.error : {}
      const error = new Error(info.message || ('HTTP ' + res.status))
      error.code = info.code || ('HTTP_' + res.status)
      error.details = info.details || null
      throw error
    }
    return payload.data
  })
}

// 页面列表与“刷新全部”共用同一个最新请求闸门：新的请求会中止并作废旧请求，
// 避免先发出的长请求晚到后覆盖新状态，或旧请求在 finally 中错误地清理加载态。
function tbCreateRequestGate() {
  let seq = 0
  let controller = null
  return {
    begin() {
      if (controller) controller.abort()
      const id = ++seq
      controller = new AbortController()
      return {
        signal: controller.signal,
        isCurrent() { return id === seq },
      }
    },
    cancel() {
      seq += 1
      if (controller) {
        controller.abort()
        controller = null
      }
    },
  }
}

function tbErrorText(t, error, prefixKey) {
  const e = error || {}
  const prefix = prefixKey ? t(prefixKey) : ''
  const key = e.code && TB_ERROR_I18N[e.code]
  if (key) {
    const hint = t(key)
    const message = String(e.message || '')
    const detail = message && message !== hint && !message.includes(hint) ? ' · ' + message : ''
    return prefix + '[' + e.code + '] ' + hint + detail
  }
  return prefix + (e.code ? '[' + e.code + '] ' : '') + String(e.message || e)
}

function tbFormatDate(value) {
  if (!value) return '—'
  const ms = Date.parse(value)
  return Number.isFinite(ms) ? new Date(ms).toLocaleString() : String(value)
}

function tbFormatNumber(value) {
  if (value === null || value === undefined || value === '') return '—'
  const n = Number(value)
  return Number.isFinite(n) ? n.toLocaleString() : String(value)
}

function tbFormatBytes(value) {
  const n = Number(value)
  if (!Number.isFinite(n) || n < 0) return '—'
  if (n < 1024) return n + ' B'
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB'
  if (n < 1024 * 1024 * 1024) return (n / (1024 * 1024)).toFixed(1) + ' MB'
  return (n / (1024 * 1024 * 1024)).toFixed(2) + ' GB'
}

function tbCopyText(text) {
  return new Promise((resolve, reject) => {
    let clip = null
    try { clip = typeof navigator !== 'undefined' ? navigator.clipboard : null } catch { clip = null }
    if (!clip || typeof clip.writeText !== 'function') {
      reject(new Error('clipboard unavailable'))
      return
    }
    clip.writeText(String(text == null ? '' : text)).then(() => resolve(true), (err) => reject(err || new Error('copy failed')))
  })
}

function tbDupTopicTitle(dup) {
  if (!dup) return ''
  if (typeof dup === 'string') return dup
  return dup.title || dup.topicTitle || dup.name || dup.id || dup.topicId || ''
}

function tbDupTopicId(dup) {
  if (!dup) return ''
  if (typeof dup === 'string') return dup
  return dup.id || dup.topicId || ''
}

function tbExtractTemplates(payload) {
  if (Array.isArray(payload)) return payload.filter((x) => x && typeof x === 'object' && (x.name || x.rule))
  if (payload && typeof payload === 'object') {
    if (Array.isArray(payload.templates)) return payload.templates.filter((x) => x && typeof x === 'object' && (x.name || x.rule))
    if (payload.data && typeof payload.data === 'object' && Array.isArray(payload.data.templates)) return payload.data.templates.filter((x) => x && typeof x === 'object' && (x.name || x.rule))
    if (payload.profile && typeof payload.profile === 'object' && Array.isArray(payload.profile.templates)) return payload.profile.templates.filter((x) => x && typeof x === 'object' && (x.name || x.rule))
  }
  return []
}

function tbCountOf(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0
  if (Array.isArray(value)) return value.length
  if (value && typeof value === 'object') {
    if (typeof value.count === 'number') return value.count
    if (Array.isArray(value.items)) return value.items.length
    if (Array.isArray(value.topics)) return value.topics.length
    if (Array.isArray(value.candidates)) return value.candidates.length
  }
  return 0
}

function tbListOf(value, keys) {
  if (Array.isArray(value)) return value
  if (value && typeof value === 'object') {
    for (const key of keys) {
      if (Array.isArray(value[key])) return value[key]
    }
  }
  return []
}

function tbBuildIdeationPrompt(t, ctx) {
  const data = ctx && typeof ctx === 'object' ? ctx : {}
  const profile = data.profile && typeof data.profile === 'object' ? data.profile : {}
  const limits = data.limits && typeof data.limits === 'object' ? data.limits : {}
  const candidates = tbListOf(data.hot, ['candidates', 'items'])
  const ownCount = tbCountOf(data.ownArticles)
  const gaps = tbListOf(data.gaps, ['items', 'domains', 'gaps'])
  const overlaps = tbListOf(data.overlaps, ['items'])
  const lines = []
  lines.push(t('topics.ideation.promptBody'))
  lines.push('')
  lines.push('- ' + formatText(t('topics.ideation.summary'), {
    candidates: tbCountOf(data.hot),
    history: tbCountOf(data.history),
    own: ownCount,
    gaps: gaps.length,
  }))
  if (typeof limits.windowHours === 'number') {
    lines.push('- ' + formatText(t('topics.ideation.limits'), {
      windowHours: limits.windowHours,
      candidateCap: limits.candidateCap ?? '—',
      historyCap: limits.historyCap ?? '—',
      workCap: limits.workCap ?? '—',
    }))
  }
  if (profile.positioning) lines.push('- ' + t('positioning.profile.positioning') + ': ' + String(profile.positioning))
  if (profile.audience) lines.push('- ' + t('positioning.profile.audience') + ': ' + String(profile.audience))
  if (Array.isArray(profile.platforms) && profile.platforms.length) lines.push('- ' + t('positioning.profile.platforms') + ': ' + profile.platforms.join(', '))
  if (gaps.length) lines.push('- ' + formatText(t('topics.ideation.gaps'), { names: gaps.map((g) => (typeof g === 'string' ? g : (g.name || g.id || ''))).filter(Boolean).join('、') }))
  else lines.push('- ' + t('topics.ideation.noGaps'))
  if (overlaps.length) lines.push('- ' + formatText(t('topics.ideation.overlaps'), { n: overlaps.length }))
  if (candidates.length) {
    lines.push('')
    candidates.slice(0, 30).forEach((c, idx) => {
      if (!c || typeof c !== 'object') return
      const kinds = Array.isArray(c.kinds) ? c.kinds.join('/') : ''
      const score = c.scorePreview && typeof c.scorePreview.total === 'number' ? ' · ' + c.scorePreview.total : ''
      lines.push((idx + 1) + '. [' + (kinds || '—') + '] ' + (c.title || '') + (c.platform ? ' (' + c.platform + ')' : '') + score + (c.duplicateOfTopic ? ' ⚠ ' + formatText(t('topics.cand.duplicate'), { title: tbDupTopicTitle(c.duplicateOfTopic) }) : ''))
    })
  }
  lines.push('')
  lines.push(t('topics.ideation.dataLabel') + ':')
  lines.push(JSON.stringify(data))
  return lines.join('\n')
}

function tbCooldownText(until, now) {
  const ms = Date.parse(until || '')
  if (!Number.isFinite(ms) || ms <= now) return ''
  const total = Math.max(0, Math.ceil((ms - now) / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  return [h, m, s].map((x) => String(x).padStart(2, '0')).join(':')
}

function useTbNow(enabled) {
  const [now, setNow] = React.useState(() => Date.now())
  React.useEffect(() => {
    if (!enabled) return undefined
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [enabled])
  return now
}

function tbPlatformName(t, platform) {
  const key = 'platform.' + platform
  const label = t(key)
  return label === key ? String(platform || '') : label
}

function tbViralInfo(level) {
  const found = TB_VIRAL_META[level]
  return found ? { key: found[0], tone: found[1] } : { key: null, tone: 'normal' }
}

function tbViralLabel(t, level) {
  const info = tbViralInfo(level)
  return info.key ? t(info.key) : String(level || '')
}

function tbStatsParts(t, stats) {
  const parts = []
  const s = stats || {}
  for (const key of ['views', 'likes', 'comments', 'favorites', 'shares']) {
    const value = s[key]
    if (value === null || value === undefined || value === '') continue
    parts.push(formatText(t('benchmarks.stats.' + key), { n: tbFormatNumber(value) }))
  }
  return parts
}

function AccountCard(props) {
  const { t, platform, account, session, busy, now, notice, error, browserIssue, onLogin, onSync, onLogout } = props
  const platformName = tbPlatformName(t, platform)
  const failed = Boolean(session && session.state === 'failed')
  const pending = Boolean(session && !failed && session.running && session.windowOpen && !session.loggedIn)
  const sessionState = session && (session.loggedIn ? 'logged_in' : (pending ? 'pending' : session.state))
  const state = sessionState || (account ? account.loginState : 'logged_out') || 'logged_out'
  const safeState = ['logged_in', 'logged_out', 'expired', 'failed', 'pending', 'unknown'].includes(state) ? state : 'unknown'
  const loggedIn = Boolean(account) && safeState === 'logged_in'
  const busyAction = busy || ''
  const chipTone = safeState === 'logged_in' ? 'ok' : (safeState === 'pending' ? 'pending' : (safeState === 'expired' || safeState === 'failed' ? 'error' : undefined))
  const noSync = platform === 'kuaishou' || platform === 'wechat' || Boolean(account && account.capabilities && !(account.capabilities.profile || account.capabilities.works))
  const profile = (account && account.profile) || {}
  const avatar = (account && (account.avatarUrl || account.avatarPath)) || ''
  const displayName = account ? (account.displayName || account.handle || account.nativeId || platformName) : t('accounts.state.logged_out')
  const cooldown = account ? tbCooldownText(account.cooldownUntil, now) : ''
  const limitations = account && Array.isArray(account.limitations) ? account.limitations : []
  const partialErrors = account && Array.isArray(account.partialErrors) ? account.partialErrors : []
  const errorText = error ? tbErrorText(t, error, 'accounts.actionError') : ''
  const lastError = account && account.lastError ? tbErrorText(t, account.lastError) : ''
  const syncDisabled = busyAction !== '' || Boolean(cooldown)
  return React.createElement('div', { className: 'tb-card tb-account-card', 'data-platform': platform, 'data-state': safeState },
    React.createElement('div', { className: 'tb-account-head' },
      React.createElement('div', { className: 'tb-avatar', 'aria-hidden': 'true' },
        avatar ? React.createElement('img', { src: avatar, alt: '' }) : platformName.slice(0, 1)),
      React.createElement('div', { className: 'tb-account-info' },
        React.createElement('div', { className: 'tb-account-name' }, platformName,
          profile.verified ? React.createElement('span', { className: 'tb-chip', style: { marginLeft: '6px' } }, t('accounts.verified')) : null),
        React.createElement('div', { className: 'tb-account-handle' }, displayName, account && account.handle && account.handle !== displayName ? ' · @' + account.handle : ''),
      ),
      React.createElement('span', { className: 'tb-chip', 'data-state': chipTone }, t('accounts.state.' + safeState)),
    ),
    profile.bio ? React.createElement('div', { className: 'tb-account-bio' }, profile.bio) : null,
    account ? React.createElement('div', { className: 'tb-account-stats' },
      React.createElement('div', { className: 'tb-account-stat' }, React.createElement('b', null, tbFormatNumber(profile.followers)), React.createElement('span', null, t('accounts.followers'))),
      React.createElement('div', { className: 'tb-account-stat' }, React.createElement('b', null, tbFormatNumber(profile.worksCount !== null && profile.worksCount !== undefined ? profile.worksCount : account.worksSynced)), React.createElement('span', null, t('accounts.works'))),
    ) : null,
    React.createElement('div', { className: 'tb-account-rows' },
      React.createElement('span', null, t('accounts.lastSync') + ': ' + (account && account.lastSyncAt ? tbFormatDate(account.lastSyncAt) : t('accounts.neverSynced'))),
      cooldown ? React.createElement('span', { className: 'tb-error' }, formatText(t('accounts.cooldown'), { t: cooldown })) : null,
      noSync ? React.createElement('span', null, t('accounts.noSync')) : null,
      account && account.profile && account.profile.profileUrl
        ? React.createElement('a', { href: account.profile.profileUrl, target: '_blank', rel: 'noreferrer' }, t('benchmarks.openProfile'))
        : null,
      limitations.length ? React.createElement('span', null, t('accounts.limitations') + ': ' + limitations.join('；')) : null,
      partialErrors.length ? React.createElement('span', null, t('accounts.partialErrors') + ': ' + partialErrors.map((x) => tbErrorText(t, x)).join('；')) : null,
      lastError ? React.createElement('span', { className: 'tb-error' }, t('accounts.lastError') + ': ' + lastError) : null,
    ),
    account && account.note ? React.createElement('div', { className: 'tb-account-note' }, account.note) : null,
    pending ? React.createElement('div', { className: 'tb-notice' }, formatText(t('accounts.loginHint'), { platform: platformName })) : null,
    notice ? React.createElement('div', { className: 'tb-notice tb-ok' }, notice) : null,
    errorText ? React.createElement('div', { className: 'tb-notice tb-error' }, errorText) : null,
    browserIssue ? React.createElement('div', { className: 'tb-notice tb-error' }, t('accounts.noBrowser')) : null,
    account && account.id ? React.createElement(AccountAnalysisPanel, { t, account }) : null,
    React.createElement('div', { className: 'tb-account-actions' },
      loggedIn ? [
        !noSync ? React.createElement('button', { key: 'sync', className: 'tb-btn', disabled: syncDisabled, onClick: onSync, 'data-action': 'sync' },
          busyAction === 'sync' ? t('accounts.syncing') : t('accounts.sync')) : null,
        React.createElement('button', { key: 'logout', className: 'tb-btn', disabled: busyAction !== '', onClick: onLogout, 'data-action': 'logout' },
          busyAction === 'logout' ? t('accounts.loggingOut') : t('accounts.logout')),
      ] : [
        React.createElement('button', { key: 'login', className: 'tb-btn', disabled: busyAction !== '' || pending, onClick: onLogin, 'data-action': 'login' },
          pending ? t('accounts.loggingIn') : (busyAction === 'login' ? t('accounts.loggingIn') : (safeState === 'expired' || safeState === 'failed' ? t('accounts.relogin') : t('accounts.login')))),
      ],
    ),
  )
}

function MyAccountsPanel(props) {
  const { t, refreshKey } = props
  const [accounts, setAccounts] = React.useState([])
  const [loading, setLoading] = React.useState(true)
  const [loadError, setLoadError] = React.useState(null)
  const [sessions, setSessions] = React.useState({})
  const [busy, setBusy] = React.useState({})
  const [notices, setNotices] = React.useState({})
  const [errors, setErrors] = React.useState({})
  const [browserIssue, setBrowserIssue] = React.useState(false)
  const alive = React.useRef(true)
  const pollTimers = React.useRef(new Map())
  const pollControllers = React.useRef(new Map())
  const loadGate = React.useRef(null)
  if (!loadGate.current) loadGate.current = tbCreateRequestGate()
  const tRef = React.useRef(t)
  tRef.current = t
  const load = React.useCallback(async () => {
    const request = loadGate.current.begin()
    try {
      const data = await tbApi('/accounts?role=my', { signal: request.signal })
      if (!alive.current || !request.isCurrent()) return
      setAccounts(Array.isArray(data.items) ? data.items : [])
      setLoadError(null)
    } catch (error) {
      if (!alive.current || !request.isCurrent() || (error && error.name === 'AbortError')) return
      setLoadError(error)
    } finally {
      if (alive.current && request.isCurrent()) setLoading(false)
    }
  }, [])

  React.useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      if (loadGate.current) loadGate.current.cancel()
      for (const controller of pollControllers.current.values()) controller.abort()
      pollControllers.current.clear()
      for (const timer of pollTimers.current.values()) clearTimeout(timer)
      pollTimers.current.clear()
    }
  }, [])

  React.useEffect(() => {
    setLoading(true)
    load()
  }, [refreshKey, load])

  function stopPoll(platform) {
    const timer = pollTimers.current.get(platform)
    if (timer) clearTimeout(timer)
    pollTimers.current.delete(platform)
    const controller = pollControllers.current.get(platform)
    if (controller) controller.abort()
    pollControllers.current.delete(platform)
  }

  function endSession(platform, patch) {
    setSessions((prev) => ({ ...prev, [platform]: { ...(prev[platform] || {}), ...patch, running: false, windowOpen: false } }))
  }

  function startPoll(platform, startedAt) {
    stopPoll(platform)
    const platformName = tbPlatformName(tRef.current, platform)
    const deadline = startedAt || Date.now()
    const schedule = () => {
      if (!alive.current) return
      pollTimers.current.set(platform, setTimeout(tick, 1600))
    }
    const tick = async () => {
      if (!alive.current) return
      // 页面隐藏时暂停轮询，不发送新的状态请求；恢复可见后由下一轮继续。
      if (typeof document !== 'undefined' && document.hidden) {
        schedule()
        return
      }
      const controller = new AbortController()
      pollControllers.current.set(platform, controller)
      try {
        const status = await tbApi('/account-sessions/' + encodeURIComponent(platform) + '/status', { signal: controller.signal })
        if (!alive.current) return
        setSessions((prev) => ({ ...prev, [platform]: status }))
        if (status.loggedIn) {
          stopPoll(platform)
          setErrors((prev) => { const next = { ...prev }; delete next[platform]; return next })
          setNotices((prev) => ({ ...prev, [platform]: formatText(tRef.current('accounts.loginSuccess'), { platform: platformName }) }))
          await load()
          return
        }
        if (status.state === 'failed') {
          stopPoll(platform)
          endSession(platform, { ...status, loggedIn: false })
          setErrors((prev) => ({ ...prev, [platform]: { code: 'LOGIN_FAILED', message: status.reason || tRef.current('accounts.loginFailed') } }))
          await load()
          return
        }
        if (!status.running && !status.windowOpen) {
          stopPoll(platform)
          setNotices((prev) => ({ ...prev, [platform]: tRef.current('accounts.loginClosed') }))
          return
        }
      } catch (error) {
        if (!alive.current) return
        if (error && error.name === 'AbortError') return
        stopPoll(platform)
        endSession(platform, { loggedIn: false })
        setErrors((prev) => ({ ...prev, [platform]: error }))
        if (error && error.code === 'BROWSER_UNAVAILABLE') setBrowserIssue(true)
        return
      } finally {
        if (pollControllers.current.get(platform) === controller) pollControllers.current.delete(platform)
      }
      if (Date.now() - deadline > 300000) {
        stopPoll(platform)
        endSession(platform, { loggedIn: false })
        setErrors((prev) => ({ ...prev, [platform]: { code: 'LOGIN_TIMEOUT', message: tRef.current('accounts.loginTimeout') } }))
        return
      }
      schedule()
    }
    schedule()
  }

  async function withBusy(platform, action, fn) {
    setBusy((prev) => ({ ...prev, [platform]: action }))
    setErrors((prev) => { const next = { ...prev }; delete next[platform]; return next })
    setNotices((prev) => { const next = { ...prev }; delete next[platform]; return next })
    try {
      await fn()
    } catch (error) {
      if (!alive.current) return
      setErrors((prev) => ({ ...prev, [platform]: error }))
      if (error && error.code === 'BROWSER_UNAVAILABLE') setBrowserIssue(true)
    } finally {
      if (alive.current) setBusy((prev) => { const next = { ...prev }; delete next[platform]; return next })
    }
  }

  function handleLogin(platform) {
    return withBusy(platform, 'login', async () => {
      const result = await tbApi('/account-sessions/' + encodeURIComponent(platform) + '/login', { method: 'POST', body: {} })
      if (!alive.current) return
      setSessions((prev) => ({ ...prev, [platform]: result }))
      if (result && result.loggedIn) {
        setNotices((prev) => ({ ...prev, [platform]: formatText(tRef.current('accounts.loginSuccess'), { platform: tbPlatformName(tRef.current, platform) }) }))
        setBrowserIssue(false)
        await load()
        return
      }
      if (result && result.running) {
        setBrowserIssue(false)
        startPoll(platform)
      } else {
        setNotices((prev) => ({ ...prev, [platform]: tRef.current('accounts.loginClosed') }))
      }
    })
  }

  function handleSync(platform, account) {
    if (!account) return
    return withBusy(platform, 'sync', async () => {
      try {
        const result = await tbApi('/accounts/' + encodeURIComponent(account.id) + '/sync', { method: 'POST', body: {} })
        if (!alive.current) return
        await load()
        if (!alive.current) return
        const count = result && result.synced && typeof result.synced.worksCount === 'number' ? result.synced.worksCount : 0
        const partial = result && Array.isArray(result.partialErrors) ? result.partialErrors.length : 0
        let text = formatText(tRef.current('accounts.syncSuccess'), { n: count })
        if (partial > 0) text += ' ' + formatText(tRef.current('accounts.syncPartial'), { n: partial })
        setNotices((prev) => ({ ...prev, [platform]: text }))
      } catch (error) {
        await load()
        throw error
      }
    })
  }

  function handleLogout(platform) {
    const platformName = tbPlatformName(t, platform)
    if (!window.confirm(formatText(t('accounts.logoutConfirm'), { platform: platformName }))) return
    stopPoll(platform)
    return withBusy(platform, 'logout', async () => {
      await tbApi('/account-sessions/' + encodeURIComponent(platform) + '/logout', { method: 'POST', body: {} })
      if (!alive.current) return
      setSessions((prev) => { const next = { ...prev }; delete next[platform]; return next })
      await load()
      setNotices((prev) => ({ ...prev, [platform]: formatText(tRef.current('accounts.logoutSuccess'), { platform: platformName }) }))
    })
  }

  const byPlatform = {}
  for (const account of accounts) {
    if (!byPlatform[account.platform]) byPlatform[account.platform] = account
  }
  const anyEndpoint = Object.values(byPlatform).some((a) => a && a.cooldownUntil && Date.parse(a.cooldownUntil) > Date.now())
  const now = useTbNow(anyEndpoint)
  const showGrid = !loading || accounts.length > 0
  return React.createElement('div', { 'data-topicbar-panel': 'accounts' },
    browserIssue ? React.createElement('div', { className: 'tb-card tb-error', 'data-testid': 'accounts-browser-issue' }, t('accounts.noBrowser')) : null,
    loadError ? React.createElement('div', { className: 'tb-card' },
      React.createElement('div', { className: 'tb-error' }, tbErrorText(t, loadError, 'accounts.error')),
      React.createElement('div', { className: 'tb-account-actions' },
        React.createElement('button', { className: 'tb-btn', onClick: () => { setLoading(true); load() } }, t('accounts.retry'))),
    ) : null,
    loading ? React.createElement('div', { className: 'tb-muted tb-sub' }, t('accounts.loading')) : null,
    !loading && !loadError && accounts.length === 0 ? React.createElement('div', { className: 'tb-muted tb-sub' }, t('accounts.empty')) : null,
    showGrid ? React.createElement('div', { className: 'tb-account-grid' },
      TB_ACCOUNT_PLATFORMS.map((platform) => React.createElement(AccountCard, {
        key: platform,
        t,
        platform,
        account: byPlatform[platform] || null,
        session: sessions[platform] || null,
        busy: busy[platform] || '',
        now,
        notice: notices[platform] || '',
        error: errors[platform] || null,
        browserIssue,
        onLogin: () => handleLogin(platform),
        onSync: () => handleSync(platform, byPlatform[platform]),
        onLogout: () => handleLogout(platform),
      })),
    ) : null,
  )
}

function BenchmarkTrendChart(props) {
  const { t, snapshots } = props
  const points = (Array.isArray(snapshots) ? snapshots : [])
    .map((s) => ({
      at: s && (s.capturedAt || s.captured_at) || '',
      followers: s && s.followers !== null && s.followers !== undefined && s.followers !== '' ? Number(s.followers) : null,
      posts: s && s.posts !== null && s.posts !== undefined && s.posts !== '' ? Number(s.posts) : null,
    }))
    .filter((s) => s.at && Number.isFinite(Date.parse(s.at)) && (Number.isFinite(s.followers) || Number.isFinite(s.posts)))
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
    .slice(-30)
  if (!points.length) return React.createElement('div', { className: 'tb-muted tb-sub' }, t('benchmarks.snapshotsEmpty'))

  const W = 560
  const H = 150
  const left = 16
  const right = 16
  const top = 12
  const bottom = 24
  const plotH = H - top - bottom
  const xFor = (i) => (points.length > 1 ? left + (i * (W - left - right)) / (points.length - 1) : W / 2)
  const lineFor = (key) => {
    const values = points.map((p) => p[key]).filter((v) => v !== null)
    if (!values.length) return null
    const min = Math.min(...values)
    const max = Math.max(...values)
    return points.map((p, i) => {
      if (p[key] === null) return null
      const y = max === min ? top + plotH / 2 : top + (1 - (p[key] - min) / (max - min)) * plotH
      return { x: xFor(i), y, v: p[key] }
    }).filter(Boolean)
  }
  const lastValue = (key) => {
    for (let i = points.length - 1; i >= 0; i--) if (points[i][key] !== null) return points[i][key]
    return null
  }
  const series = [
    { key: 'followers', label: t('benchmarks.seriesFollowers'), color: 'var(--dsw-alias-brand-primary)', line: lineFor('followers') },
    { key: 'posts', label: t('benchmarks.seriesPosts'), color: 'var(--dsw-alias-state-warning-primary)', line: lineFor('posts') },
  ]
  const firstDate = new Date(points[0].at).toLocaleDateString()
  const lastDate = new Date(points[points.length - 1].at).toLocaleDateString()
  return React.createElement('div', { className: 'tb-chart' },
    React.createElement('div', { className: 'tb-chart-legend' },
      series.map((s) => React.createElement('span', { key: s.key },
        React.createElement('i', { style: { background: s.color } }),
        s.label + ' ' + tbFormatNumber(lastValue(s.key))),
      ),
    ),
    React.createElement('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': t('benchmarks.snapshots'), 'data-testid': 'benchmark-chart' },
      [top, top + plotH / 2, top + plotH].map((y, idx) => React.createElement('line', {
        key: 'grid-' + idx, x1: left, y1: y, x2: W - right, y2: y,
        stroke: 'var(--dsw-alias-border-l1)', strokeWidth: '1', strokeDasharray: '3 4',
      })),
      series.map((s) => s.line ? React.createElement('g', { key: s.key },
        s.line.length > 1 ? React.createElement('polyline', {
          points: s.line.map((p) => p.x.toFixed(1) + ',' + p.y.toFixed(1)).join(' '),
          fill: 'none', stroke: s.color, strokeWidth: '2', strokeLinejoin: 'round', strokeLinecap: 'round',
        }) : null,
        s.line.map((p, i) => React.createElement('circle', { key: s.key + '-dot-' + i, cx: p.x, cy: p.y, r: '2.5', fill: s.color })),
      ) : null),
      React.createElement('text', { x: left, y: H - 6, fontSize: '11', fill: 'var(--dsw-alias-label-secondary)' }, firstDate),
      React.createElement('text', { x: W - right, y: H - 6, fontSize: '11', fill: 'var(--dsw-alias-label-secondary)', textAnchor: 'end' }, lastDate),
    ),
    React.createElement('div', { className: 'tb-muted', style: { fontSize: '11px', marginTop: '2px' } }, t('benchmarks.chartScaleNote')),
    React.createElement('div', { className: 'tb-muted', style: { fontSize: '11px' } }, formatText(t('benchmarks.updatedAt'), { t: tbFormatDate(points[points.length - 1].at) })),
  )
}

function BenchmarkCard(props) {
  const { t, account, onChanged, onRemoved } = props
  const [sort, setSort] = React.useState('latest')
  const [works, setWorks] = React.useState([])
  const [worksTotal, setWorksTotal] = React.useState(0)
  const [worksLoading, setWorksLoading] = React.useState(true)
  const [worksError, setWorksError] = React.useState(null)
  const [snapshots, setSnapshots] = React.useState([])
  const [snapshotsLoading, setSnapshotsLoading] = React.useState(true)
  const [snapshotsError, setSnapshotsError] = React.useState(null)
  const [editOpen, setEditOpen] = React.useState(false)
  const [editGroup, setEditGroup] = React.useState(account.group || '')
  const [editNote, setEditNote] = React.useState(account.note || '')
  const [busy, setBusy] = React.useState('')
  const [error, setError] = React.useState(null)
  const [notice, setNotice] = React.useState('')
  const alive = React.useRef(true)
  const version = String(account.lastSyncAt || '') + '|' + String(account.syncedAt || '') + '|' + String(account.lastError ? account.lastError.at : '')

  React.useEffect(() => {
    alive.current = true
    return () => { alive.current = false }
  }, [])

  React.useEffect(() => {
    let cancelled = false
    const controller = new AbortController()
    setSnapshotsLoading(true)
    setSnapshotsError(null)
    tbApi('/accounts/' + encodeURIComponent(account.id) + '/snapshots?limit=20', { signal: controller.signal })
      .then((data) => { if (!cancelled) setSnapshots(Array.isArray(data.items) ? data.items : []) })
      .catch((err) => { if (!cancelled && !(err && err.name === 'AbortError')) setSnapshotsError(err) })
      .finally(() => { if (!cancelled) setSnapshotsLoading(false) })
    return () => { cancelled = true; controller.abort() }
  }, [account.id, version])

  React.useEffect(() => {
    let cancelled = false
    const controller = new AbortController()
    setWorksLoading(true)
    setWorksError(null)
    tbApi('/accounts/' + encodeURIComponent(account.id) + '/works?sort=' + encodeURIComponent(sort) + '&limit=20', { signal: controller.signal })
      .then((data) => {
        if (cancelled) return
        setWorks(Array.isArray(data.items) ? data.items : [])
        setWorksTotal(typeof data.total === 'number' ? data.total : 0)
      })
      .catch((err) => { if (!cancelled && !(err && err.name === 'AbortError')) setWorksError(err) })
      .finally(() => { if (!cancelled) setWorksLoading(false) })
    return () => { cancelled = true; controller.abort() }
  }, [account.id, version, sort])

  const platformName = tbPlatformName(t, account.platform)
  const profile = account.profile || {}
  const displayName = account.displayName || account.handle || account.nativeId || platformName
  const avatar = account.avatarUrl || account.avatarPath || ''
  const limitations = Array.isArray(account.limitations) ? account.limitations : []
  const partialErrors = Array.isArray(account.partialErrors) ? account.partialErrors : []
  const viralCount = works.filter((w) => w.viralLevel === '爆款' || w.viralLevel === '现象级').length
  const lastError = account.lastError ? tbErrorText(t, account.lastError) : ''
  const errorText = error ? tbErrorText(t, error) : ''

  async function handleRefresh() {
    setBusy('refresh')
    setError(null)
    setNotice('')
    try {
      const result = await tbApi('/benchmark/' + encodeURIComponent(account.id) + '/refresh', { method: 'POST', body: { limit: 20 } })
      if (!alive.current) return
      const count = result && result.benchmark && typeof result.benchmark.worksCount === 'number' ? result.benchmark.worksCount : 0
      const partial = result && Array.isArray(result.partialErrors) ? result.partialErrors.length : 0
      let text = formatText(t('accounts.syncSuccess'), { n: count })
      if (partial > 0) text += ' ' + formatText(t('accounts.syncPartial'), { n: partial })
      setNotice(text)
      if (typeof onChanged === 'function') await onChanged()
    } catch (err) {
      if (alive.current) setError(err)
    } finally {
      if (alive.current) setBusy('')
    }
  }

  function openEdit() {
    setEditGroup(account.group || '')
    setEditNote(account.note || '')
    setEditOpen(true)
    setError(null)
    setNotice('')
  }

  async function saveEdit(event) {
    if (event) event.preventDefault()
    setBusy('edit')
    setError(null)
    setNotice('')
    try {
      await tbApi('/accounts/' + encodeURIComponent(account.id), {
        method: 'PATCH',
        body: { group: editGroup.trim() || null, note: editNote.trim() || null },
      })
      if (!alive.current) return
      setEditOpen(false)
      setNotice(t('benchmarks.saveSuccess'))
      if (typeof onChanged === 'function') await onChanged()
    } catch (err) {
      if (alive.current) setError(err)
    } finally {
      if (alive.current) setBusy('')
    }
  }

  async function handleRemove() {
    if (!window.confirm(formatText(t('benchmarks.removeConfirm'), { name: displayName }))) return
    setBusy('remove')
    setError(null)
    setNotice('')
    try {
      await tbApi('/accounts/' + encodeURIComponent(account.id), { method: 'DELETE' })
      if (alive.current && typeof onRemoved === 'function') await onRemoved()
    } catch (err) {
      if (alive.current) setError(err)
    } finally {
      if (alive.current) setBusy('')
    }
  }

  const worksTitle = t('benchmarks.works') + (worksTotal > 0 ? ' · ' + formatText(t('benchmarks.worksTotal'), { n: worksTotal }) : '')
  return React.createElement('div', { className: 'tb-card tb-bench-card', 'data-account-id': account.id, 'data-platform': account.platform },
    React.createElement('div', { className: 'tb-bench-head' },
      React.createElement('div', { className: 'tb-avatar', 'aria-hidden': 'true' },
        avatar ? React.createElement('img', { src: avatar, alt: '' }) : platformName.slice(0, 1)),
      React.createElement('div', { style: { minWidth: 0, flex: 1 } },
        React.createElement('div', { className: 'tb-bench-title' },
          profile.profileUrl
            ? React.createElement('a', { href: profile.profileUrl, target: '_blank', rel: 'noreferrer' }, platformName + ' · ' + displayName)
            : platformName + ' · ' + displayName,
          account.group ? React.createElement('span', { className: 'tb-chip', style: { marginLeft: '6px' } }, account.group) : null,
          profile.verified ? React.createElement('span', { className: 'tb-chip', style: { marginLeft: '6px' } }, t('accounts.verified')) : null,
        ),
        React.createElement('div', { className: 'tb-account-handle' }, account.handle && account.handle !== displayName ? '@' + account.handle : ''),
        profile.bio ? React.createElement('div', { className: 'tb-account-bio' }, profile.bio) : null,
      ),
      React.createElement('div', { className: 'tb-bench-actions' },
        React.createElement('button', { className: 'tb-btn', disabled: busy !== '', onClick: handleRefresh, 'data-action': 'refresh' },
          busy === 'refresh' ? t('benchmarks.refreshing') : t('benchmarks.refresh')),
        React.createElement('button', { className: 'tb-btn', disabled: busy !== '', onClick: openEdit, 'data-action': 'edit' }, t('benchmarks.edit')),
        React.createElement('button', { className: 'tb-btn', disabled: busy !== '', onClick: handleRemove, 'data-action': 'remove' },
          busy === 'remove' ? t('benchmarks.remove') + '…' : t('benchmarks.remove')),
      ),
    ),
    React.createElement('div', { className: 'tb-account-stats' },
      React.createElement('div', { className: 'tb-account-stat' }, React.createElement('b', null, tbFormatNumber(profile.followers)), React.createElement('span', null, t('benchmarks.followers'))),
      React.createElement('div', { className: 'tb-account-stat' }, React.createElement('b', null, tbFormatNumber(profile.worksCount !== null && profile.worksCount !== undefined ? profile.worksCount : account.worksSynced)), React.createElement('span', null, t('benchmarks.worksCount'))),
      React.createElement('div', { className: 'tb-account-stat' }, React.createElement('b', null, worksLoading ? '—' : String(viralCount)), React.createElement('span', null, t('benchmarks.viralCount'))),
    ),
    React.createElement('div', { className: 'tb-account-rows' },
      React.createElement('span', null, t('benchmarks.lastSync') + ': ' + (account.lastSyncAt || account.syncedAt ? tbFormatDate(account.lastSyncAt || account.syncedAt) : t('accounts.neverSynced'))),
      limitations.length ? React.createElement('span', null, t('benchmarks.limitations') + ': ' + limitations.join('；')) : null,
      partialErrors.length ? React.createElement('span', null, t('accounts.partialErrors') + ': ' + partialErrors.map((x) => tbErrorText(t, x)).join('；')) : null,
      lastError ? React.createElement('span', { className: 'tb-error' }, t('benchmarks.lastError') + ': ' + lastError) : null,
      account.note ? React.createElement('span', null, account.note) : null,
    ),
    notice ? React.createElement('div', { className: 'tb-notice tb-ok' }, notice) : null,
    errorText ? React.createElement('div', { className: 'tb-notice tb-error' }, errorText) : null,
    editOpen ? React.createElement('form', { className: 'tb-edit-form', onSubmit: saveEdit },
      React.createElement('div', { className: 'tb-works-title' }, t('benchmarks.editTitle')),
      React.createElement('label', { className: 'tb-field' }, React.createElement('span', null, t('benchmarks.group')),
        React.createElement('input', { className: 'tb-input', value: editGroup, onChange: (e) => setEditGroup(e.target.value), placeholder: t('benchmarks.groupPlaceholder') })),
      React.createElement('label', { className: 'tb-field' }, React.createElement('span', null, t('benchmarks.note')),
        React.createElement('input', { className: 'tb-input', value: editNote, onChange: (e) => setEditNote(e.target.value), placeholder: t('benchmarks.notePlaceholder') })),
      React.createElement('div', { className: 'tb-account-actions' },
        React.createElement('button', { className: 'tb-btn', type: 'submit', disabled: busy !== '' }, busy === 'edit' ? t('benchmarks.save') + '…' : t('benchmarks.save')),
        React.createElement('button', { className: 'tb-btn', type: 'button', disabled: busy !== '', onClick: () => setEditOpen(false) }, t('benchmarks.cancel')),
      ),
    ) : null,
    React.createElement('div', { className: 'tb-section-title' }, t('benchmarks.snapshots')),
    snapshotsLoading ? React.createElement('div', { className: 'tb-muted tb-sub' }, t('benchmarks.snapshotsLoading'))
      : snapshotsError ? React.createElement('div', { className: 'tb-error tb-sub' }, tbErrorText(t, snapshotsError, 'benchmarks.snapshotsError'))
        : React.createElement(BenchmarkTrendChart, { t, snapshots }),
    React.createElement('div', { className: 'tb-works' },
      React.createElement('div', { className: 'tb-works-head' },
        React.createElement('span', { className: 'tb-works-title' }, worksTitle),
        React.createElement('select', { className: 'tb-select', value: sort, onChange: (e) => setSort(e.target.value), 'aria-label': t('benchmarks.sort') },
          [['latest', 'benchmarks.sort.latest'], ['hot', 'benchmarks.sort.hot'], ['likes', 'benchmarks.sort.likes'], ['viral', 'benchmarks.sort.viral']].map(([value, key]) =>
            React.createElement('option', { key: value, value }, t(key))),
        ),
      ),
      worksLoading ? React.createElement('div', { className: 'tb-muted tb-sub' }, t('benchmarks.worksLoading'))
        : worksError ? React.createElement('div', { className: 'tb-error tb-sub' }, tbErrorText(t, worksError, 'benchmarks.worksError'))
          : works.length === 0 ? React.createElement('div', { className: 'tb-muted tb-sub' }, t('benchmarks.worksEmpty'))
            : React.createElement('div', { className: 'tb-work-list' },
              works.map((work) => {
                const viral = tbViralInfo(work.viralLevel)
                const meta = []
                if (work.publishedAt) meta.push(tbFormatDate(work.publishedAt))
                if (work.interactions !== null && work.interactions !== undefined) meta.push(formatText(t('benchmarks.interactions'), { n: tbFormatNumber(work.interactions) }))
                meta.push(...tbStatsParts(t, work.stats || {}))
                return React.createElement('div', { className: 'tb-work', key: work.id },
                  React.createElement('div', { className: 'tb-work-head' },
                    React.createElement('div', { className: 'tb-work-title' },
                      work.url ? React.createElement('a', { href: work.url, target: '_blank', rel: 'noreferrer' }, work.title || t('benchmarks.untitled')) : (work.title || t('benchmarks.untitled'))),
                    work.viralLevel ? React.createElement('span', { className: 'tb-viral', 'data-level': viral.tone }, tbViralLabel(t, work.viralLevel)) : null,
                  ),
                  React.createElement('div', { className: 'tb-work-meta' }, meta.map((m, i) => React.createElement('span', { key: i }, m))),
                )
              }),
            ),
    ),
  )
}

function BenchmarksPanel(props) {
  const { t, refreshKey } = props
  const [accounts, setAccounts] = React.useState([])
  const [loading, setLoading] = React.useState(true)
  const [loadError, setLoadError] = React.useState(null)
  const [groupFilter, setGroupFilter] = React.useState('all')
  const [addOpen, setAddOpen] = React.useState(false)
  const [platform, setPlatform] = React.useState(TB_BENCHMARK_ADDABLE[0])
  const [target, setTarget] = React.useState('')
  const [group, setGroup] = React.useState('')
  const [note, setNote] = React.useState('')
  const [adding, setAdding] = React.useState(false)
  const [addError, setAddError] = React.useState(null)
  const [notice, setNotice] = React.useState('')
  const [allError, setAllError] = React.useState(null)
  const [busyAll, setBusyAll] = React.useState(false)
  const alive = React.useRef(true)
  const loadGate = React.useRef(null)
  if (!loadGate.current) loadGate.current = tbCreateRequestGate()
  const load = React.useCallback(async () => {
    const request = loadGate.current.begin()
    // 普通列表加载接管后，旧的“刷新全部”不再处于进行中。
    setBusyAll(false)
    try {
      const data = await tbApi('/benchmark', { signal: request.signal })
      if (!alive.current || !request.isCurrent()) return
      setAccounts(Array.isArray(data.accounts) ? data.accounts : [])
      setLoadError(null)
    } catch (err) {
      if (!alive.current || !request.isCurrent() || (err && err.name === 'AbortError')) return
      setLoadError(err)
    } finally {
      if (alive.current && request.isCurrent()) setLoading(false)
    }
  }, [])
  React.useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      if (loadGate.current) loadGate.current.cancel()
    }
  }, [])
  React.useEffect(() => {
    setLoading(true)
    load()
  }, [refreshKey, load])

  const groupKeys = []
  for (const account of accounts) {
    const key = account.group || '__ungrouped__'
    if (!groupKeys.includes(key)) groupKeys.push(key)
  }
  groupKeys.sort((a, b) => (a === '__ungrouped__' ? 1 : (b === '__ungrouped__' ? -1 : a.localeCompare(b, 'zh'))))
  const groupKey = groupKeys.join('\u0001')
  React.useEffect(() => {
    if (groupFilter !== 'all' && !groupKeys.includes(groupFilter)) setGroupFilter('all')
  }, [groupFilter, groupKey])
  const filtered = accounts.filter((account) => groupFilter === 'all' || (account.group || '__ungrouped__') === groupFilter)

  async function submitAdd(event) {
    if (event) event.preventDefault()
    setAddError(null)
    setNotice('')
    const value = target.trim()
    if (!value) {
      setAddError(new Error(t('benchmarks.targetRequired')))
      return
    }
    setAdding(true)
    try {
      await tbApi('/accounts', {
        method: 'POST',
        body: { platform, url: value, handle: value, group: group.trim() || undefined, note: note.trim() || undefined },
      })
      if (!alive.current) return
      setTarget('')
      setGroup('')
      setNote('')
      setAddOpen(false)
      setGroupFilter('all')
      setNotice(t('benchmarks.addSuccess'))
      await load()
    } catch (err) {
      if (alive.current) setAddError(err)
    } finally {
      if (alive.current) setAdding(false)
    }
  }

  async function refreshAll() {
    // 与 load() 共用请求闸门：接管在途列表请求，并保护刷新全部自身的响应不被后续加载覆盖。
    const request = loadGate.current.begin()
    setLoading(false)
    setBusyAll(true)
    setAllError(null)
    setNotice('')
    try {
      const data = await tbApi('/benchmark?refresh=1', { signal: request.signal })
      if (!alive.current || !request.isCurrent()) return
      setAccounts(Array.isArray(data.accounts) ? data.accounts : [])
      setLoadError(null)
      const list = Array.isArray(data.refreshed) ? data.refreshed : []
      const ok = list.filter((x) => x.ok).length
      const fail = list.length - ok
      setNotice(formatText(t('benchmarks.refreshSuccess'), { ok, fail }))
    } catch (err) {
      if (!alive.current || !request.isCurrent() || (err && err.name === 'AbortError')) return
      setAllError(err)
    } finally {
      if (alive.current && request.isCurrent()) {
        setBusyAll(false)
        setLoading(false)
      }
    }
  }

  async function handleRemoved() {
    setNotice(t('benchmarks.removeSuccess'))
    await load()
  }

  const showEmpty = !loading && !loadError && accounts.length === 0
  const showEmptyGroup = !loading && !loadError && accounts.length > 0 && filtered.length === 0
  return React.createElement('div', { 'data-topicbar-panel': 'benchmarks' },
    React.createElement('div', { className: 'tb-sub tb-muted' }, t('benchmarks.platformNote')),
    React.createElement('div', { className: 'tb-toolbar' },
      React.createElement('button', { className: 'tb-btn', onClick: () => { setAddOpen((v) => !v); setAddError(null) } }, addOpen ? t('benchmarks.cancel') : t('benchmarks.add')),
      React.createElement('button', { className: 'tb-btn', disabled: busyAll || accounts.length === 0, onClick: refreshAll }, busyAll ? t('benchmarks.refreshing') : t('benchmarks.refreshAll')),
    ),
    notice ? React.createElement('div', { className: 'tb-notice tb-ok', role: 'status' }, notice) : null,
    allError ? React.createElement('div', { className: 'tb-notice tb-error', role: 'alert' }, tbErrorText(t, allError, 'benchmarks.refreshFailed')) : null,
    busyAll ? React.createElement('div', { className: 'tb-notice', role: 'status' }, t('benchmarks.refreshAllHint')) : null,
    addOpen ? React.createElement('form', { className: 'tb-add-form', onSubmit: submitAdd },
      React.createElement('div', { className: 'tb-add-form-row' },
        React.createElement('label', { className: 'tb-field' }, React.createElement('span', null, t('benchmarks.platform')),
          React.createElement('select', { className: 'tb-select', value: platform, onChange: (e) => { setPlatform(e.target.value); setTarget('') } },
            TB_BENCHMARK_ADDABLE.map((p) => React.createElement('option', { key: p, value: p }, tbPlatformName(t, p))),
          ),
        ),
        React.createElement('label', { className: 'tb-field', style: { flex: '2 1 320px' } }, React.createElement('span', null, t('benchmarks.target')),
          React.createElement('input', { className: 'tb-input', value: target, onChange: (e) => setTarget(e.target.value), placeholder: t('benchmarks.targetPlaceholder'), 'data-testid': 'benchmark-target' }),
        ),
      ),
      React.createElement('div', { className: 'tb-sub tb-muted' }, t('benchmarks.targetHint.' + platform)),
      React.createElement('div', { className: 'tb-add-form-row' },
        React.createElement('label', { className: 'tb-field' }, React.createElement('span', null, t('benchmarks.group')),
          React.createElement('input', { className: 'tb-input', value: group, onChange: (e) => setGroup(e.target.value), placeholder: t('benchmarks.groupPlaceholder') })),
        React.createElement('label', { className: 'tb-field' }, React.createElement('span', null, t('benchmarks.note')),
          React.createElement('input', { className: 'tb-input', value: note, onChange: (e) => setNote(e.target.value), placeholder: t('benchmarks.notePlaceholder') })),
      ),
      addError ? React.createElement('div', { className: 'tb-notice tb-error', role: 'alert' }, tbErrorText(t, addError, 'benchmarks.addError')) : null,
      React.createElement('div', { className: 'tb-account-actions' },
        React.createElement('button', { className: 'tb-btn', type: 'submit', disabled: adding }, adding ? t('benchmarks.adding') : t('benchmarks.submit')),
        React.createElement('button', { className: 'tb-btn', type: 'button', disabled: adding, onClick: () => { setAddOpen(false); setAddError(null) } }, t('benchmarks.cancel')),
      ),
    ) : null,
    loadError ? React.createElement('div', { className: 'tb-card', role: 'alert' },
      React.createElement('div', { className: 'tb-error' }, tbErrorText(t, loadError, 'benchmarks.error')),
      React.createElement('div', { className: 'tb-account-actions' },
        React.createElement('button', { className: 'tb-btn', onClick: () => { setLoading(true); load() } }, t('accounts.retry'))),
    ) : null,
    loading ? React.createElement('div', { className: 'tb-muted tb-sub', role: 'status' }, t('benchmarks.loading')) : null,
    showEmpty ? React.createElement('div', { className: 'tb-empty' }, React.createElement('span', null, t('benchmarks.empty')), React.createElement('button', { className: 'tb-btn', type: 'button', onClick: () => { setAddOpen(true); setAddError(null) } }, t('benchmarks.add'))) : null,
    showEmptyGroup ? React.createElement('div', { className: 'tb-card tb-muted' }, t('benchmarks.emptyGroup')) : null,
    groupKeys.length > 0 ? React.createElement('div', { className: 'tb-group-tabs' },
      [['all', t('benchmarks.allGroups')]].concat(groupKeys.map((key) => [key, key === '__ungrouped__' ? t('benchmarks.ungrouped') : key])).map(([value, label]) =>
        React.createElement('button', { key: value, className: 'tb-group-tab', 'data-active': String(groupFilter === value), 'aria-pressed': groupFilter === value, onClick: () => setGroupFilter(value) }, label)),
    ) : null,
    !loading && filtered.length > 0 ? React.createElement('div', { className: 'tb-bench-grid' },
      filtered.map((account) => React.createElement(BenchmarkCard, { key: account.id, t, account, onChanged: load, onRemoved: handleRemoved })),
    ) : null,
  )
}

function markdownTokens(line) {
  const out = []
  const re = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g
  let last = 0
  let m
  while ((m = re.exec(line))) {
    if (m.index > last) out.push({ type: 'text', text: line.slice(last, m.index) })
    out.push({ type: 'link', text: m[1], url: m[2] })
    last = m.index + m[0].length
  }
  if (last < line.length) out.push({ type: 'text', text: line.slice(last) })
  return out
}

function MarkdownView(props) {
  const lines = String(props.text || '').split(/\r?\n/)
  return React.createElement('div', { className: 'tb-md' },
    lines.map((line, i) => {
      if (/^###\s/.test(line)) return React.createElement('h3', { key: i }, line.replace(/^###\s+/, ''))
      if (/^##\s/.test(line)) return React.createElement('h3', { key: i }, line.replace(/^##\s+/, ''))
      if (/^#\s/.test(line)) return React.createElement('h3', { key: i }, line.replace(/^#\s+/, ''))
      if (/^[-*]\s/.test(line)) return React.createElement('p', { key: i }, '• ' + line.replace(/^[-*]\s/, ''))
      const tokens = markdownTokens(line)
      const children = tokens.length ? tokens.map((tok, j) => tok.type === 'link'
        ? React.createElement('a', { key: j, href: tok.url, target: '_blank', rel: 'noopener noreferrer' }, tok.text)
        : tok.text) : '\u00a0'
      return React.createElement('p', { key: i }, children)
    }),
  )
}

const LOGIN_SEARCH_PLATFORMS = ['zhihu', 'weibo', 'xiaohongshu', 'douyin', 'kuaishou', 'x']
const SEARCHABLE_PLATFORMS = ['bilibili', 'v2ex', 'juejin', 'youtube', 'github', 'hackernews', 'bluesky', 'mastodon', 'xueqiu', 'wechat', 'web', ...LOGIN_SEARCH_PLATFORMS]

function SearchPage(props) {
  const { t, query, searchNonce, setQuery, offline, onOpenAccounts } = props
  const [keyword, setKeyword] = React.useState(query || '')
  const [selected, setSelected] = React.useState([])
  const [sort, setSort] = React.useState('relevance')
  const [limit, setLimit] = React.useState(20)
  const [page, setPage] = React.useState(1)
  const [nonce, setNonce] = React.useState(0)
  const [state, setState] = React.useState({ loading: false, error: null, data: null })
  const [readerTarget, setReaderTarget] = React.useState(null)
  const [urlDraft, setUrlDraft] = React.useState('')
  const inputRef = React.useRef(null)
  const lastSearchNonce = React.useRef(searchNonce)

  React.useEffect(() => {
    if (lastSearchNonce.current === searchNonce) return
    lastSearchNonce.current = searchNonce
    setKeyword(query || '')
    setPage(1)
    setNonce((x) => x + 1)
  }, [searchNonce])

  React.useEffect(() => {
    if (offline) { setState({ loading: false, error: { code: 'OFFLINE', message: '' }, data: null }); return }
    const q = keyword.trim()
    if (!q) { setState({ loading: false, error: null, data: null }); return }
    let live = true
    const ac = new AbortController()
    const qs = new URLSearchParams()
    qs.set('query', q)
    if (selected.length) qs.set('platforms', selected.join(','))
    qs.set('sort', sort)
    qs.set('limit', String(limit))
    qs.set('page', String(page))
    setState((s) => ({ ...s, loading: true, error: null }))
    tbApi('/search?' + qs.toString(), { signal: ac.signal })
      .then((data) => { if (live) setState({ loading: false, error: null, data }) })
      .catch((e) => { if (live && e?.name !== 'AbortError') setState({ loading: false, error: e, data: null }) })
    return () => { live = false; ac.abort() }
  }, [nonce, page, sort, limit, selected.join(','), offline])

  function submit(e) {
    if (e && e.preventDefault) e.preventDefault()
    if (offline) { setState({ loading: false, error: { code: 'OFFLINE', message: '' }, data: null }); return }
    if (setQuery) setQuery(keyword.trim())
    setPage(1)
    setNonce((x) => x + 1)
  }

  function togglePlatform(p) {
    if (offline) return
    setSelected((xs) => (xs.includes(p) ? xs.filter((x) => x !== p) : [...xs, p]))
    setPage(1)
  }

  const totalPages = state.data ? Math.max(1, Math.ceil(state.data.total / (state.data.pageSize || limit))) : 1
  const hasNextPage = Boolean(state.data && (state.data.hasMore ?? (page < totalPages)))
  const statuses = state.data?.statuses || []
  const failedStatuses = statuses.filter((s) => !s.ok)
  let content
  if (state.loading) content = React.createElement('div', { className: 'tb-muted', role: 'status' }, t('search.loading'))
  else if (state.error) content = React.createElement('div', { className: 'tb-notice tb-error', role: 'alert' },
    React.createElement('div', null, tbErrorText(t, state.error, 'search.error')),
    React.createElement('button', { className: 'tb-btn', type: 'button', onClick: () => setNonce((x) => x + 1) }, t('common.retry')))
  else if (!state.data) content = React.createElement('div', { className: 'tb-empty' },
    React.createElement('span', null, t('search.placeholder')),
    React.createElement('button', { className: 'tb-btn', type: 'button', onClick: () => { if (inputRef.current) inputRef.current.focus() } }, t('search.emptyAction')))
  else if (!state.data.items.length) content = React.createElement('div', { className: 'tb-empty' },
    React.createElement('span', null, t('search.empty')),
    React.createElement('button', { className: 'tb-btn', type: 'button', onClick: () => { if (inputRef.current) inputRef.current.focus() } }, t('search.emptyAction')))
  else content = React.createElement('div', { className: 'tb-list' },
    state.data.items.map((item, i) => React.createElement('div', { className: 'tb-card tb-result', key: item.id || i },
      React.createElement('div', null,
        React.createElement('div', { className: 'tb-item-head' },
          React.createElement('span', { className: 'tb-rank' }, '#' + (item.rank ?? i + 1)),
          React.createElement('a', { className: 'tb-item-title', href: item.url, target: '_blank', rel: 'noreferrer' }, item.title),
        ),
        React.createElement('div', { className: 'tb-item-meta' },
          React.createElement('span', null, item.platform),
          item.author_name ? React.createElement('span', null, item.author_name) : null,
          itemTimeText(item) ? React.createElement('span', null, itemTimeText(item)) : null,
          ...itemStats(item).map((x) => React.createElement('span', { key: x }, x)),
        ),
        itemSummaryText(item) ? React.createElement('div', { className: 'tb-item-summary' }, itemSummaryText(item)) : null,
        React.createElement('div', { className: 'tb-result-actions' },
          React.createElement('button', { className: 'tb-btn', onClick: () => setReaderTarget({ url: item.url }) }, t('search.read')),
          statuses.find((s) => s.sourceId === item.sourceId || s.platform === item.platform || s.name === item.sourceName)?.error?.code === 'NOT_LOGGED_IN'
            ? React.createElement('span', { className: 'tb-error' }, t('search.needLogin')) : null,
        ),
      ),
      item.cover_path ? React.createElement('img', { className: 'tb-result-cover', src: item.cover_path, alt: '' }) : null,
    )),
  )

  return React.createElement('div', { 'data-topicbar-page': 'search' },
    React.createElement('h2', { className: 'tb-page-title' }, t('page.search')),
    React.createElement('form', { className: 'tb-searchform', onSubmit: submit },
      React.createElement('input', { className: 'tb-input tb-search-input', ref: inputRef, placeholder: t('search.placeholder'), value: keyword, disabled: offline, onChange: (e) => setKeyword(e.target.value), 'aria-label': t('search.placeholder') }),
      React.createElement('select', { className: 'tb-select', 'aria-label': t('search.sort.relevance'), value: sort, disabled: offline, onChange: (e) => { setSort(e.target.value); setPage(1) } },
        React.createElement('option', { value: 'relevance' }, t('search.sort.relevance')),
        React.createElement('option', { value: 'latest' }, t('search.sort.latest')),
        React.createElement('option', { value: 'hot' }, t('search.sort.hot')),
      ),
      React.createElement('select', { className: 'tb-select', 'aria-label': t('search.limit'), value: String(limit), disabled: offline, onChange: (e) => { setLimit(Number(e.target.value)); setPage(1) } },
        [10, 20, 30, 50].map((n) => React.createElement('option', { key: n, value: String(n) }, String(n))),
      ),
      React.createElement('button', { className: 'tb-btn', type: 'submit', disabled: offline }, t('search.formSubmit')),
    ),
    React.createElement('div', { className: 'tb-platforms' },
      SEARCHABLE_PLATFORMS.map((p) => React.createElement('button', {
        key: p, type: 'button', className: 'tb-plat-toggle', 'data-active': String(selected.includes(p)),
        'data-login': String(LOGIN_SEARCH_PLATFORMS.includes(p)),
        'aria-pressed': selected.includes(p), disabled: offline,
        title: LOGIN_SEARCH_PLATFORMS.includes(p) ? t('search.needLogin') : p,
        onClick: () => togglePlatform(p),
      }, p)),
    ),
    React.createElement('form', { className: 'tb-searchform', onSubmit: (e) => { e.preventDefault(); if (urlDraft.trim()) setReaderTarget({ url: urlDraft.trim() }) } },
      React.createElement('input', { className: 'tb-input tb-search-input', placeholder: t('search.pastePlaceholder'), value: urlDraft, disabled: offline, onChange: (e) => setUrlDraft(e.target.value), 'aria-label': t('search.pasteUrl') }),
      React.createElement('button', { className: 'tb-btn', type: 'submit', disabled: offline }, t('search.openReader')),
    ),
    state.data ? React.createElement('div', { className: 'tb-sourcebar' },
      React.createElement('span', { className: 'tb-muted' }, formatText(t('search.resultCount'), { n: state.data.total })),
      ...(state.data.statuses || []).map((s) => React.createElement('span', { key: s.sourceId, className: 'tb-chip', 'data-state': s.ok ? 'ok' : 'error', title: s.error ? (s.error.code + ': ' + s.error.message) : '' },
        (s.name || s.platform) + ' · ' + (s.ok ? formatText(t('search.statusOk'), { n: s.count }) : (s.error?.code === 'NOT_LOGGED_IN' ? t('search.needLogin') : t('search.statusError'))),
        s.error?.code === 'NOT_LOGGED_IN' && (s.error?.loginUrl || s.loginUrl)
          ? React.createElement('a', { href: s.error?.loginUrl || s.loginUrl, target: '_blank', rel: 'noreferrer', className: 'tb-login-link' }, ' ' + t('search.loginLink'))
          : null)),
      state.data.partial ? React.createElement('span', { className: 'tb-chip', 'data-state': 'error' }, t('search.partial')) : null,
    ) : null,
    failedStatuses.length ? React.createElement('div', { className: 'tb-notice tb-error', role: 'status' },
      React.createElement('strong', null, t('search.failedTitle')),
      failedStatuses.map((s) => React.createElement('div', { key: s.sourceId || s.platform || s.name },
        (s.name || s.platform || '?') + '：' + (s.error ? tbErrorText(t, s.error) : t('search.statusError')),
        s.error?.code === 'NOT_LOGGED_IN' && onOpenAccounts
          ? React.createElement('button', { type: 'button', className: 'tb-btn', style: { marginLeft: '6px' }, 'data-login-hint': 'search', onClick: onOpenAccounts }, t('login.goAccounts'))
          : null,
        s.error?.code === 'NOT_LOGGED_IN' && (s.error?.loginUrl || s.loginUrl)
          ? React.createElement('a', { href: s.error?.loginUrl || s.loginUrl, target: '_blank', rel: 'noreferrer', className: 'tb-login-link' }, ' ' + t('search.loginLink'))
          : null)),
    ) : null,
    content,
    state.data && (state.data.total > (state.data.pageSize || limit) || state.data.hasMore || page > 1) ? React.createElement('div', { className: 'tb-pager' },
      React.createElement('button', { className: 'tb-btn', disabled: page <= 1, onClick: () => setPage((p) => Math.max(1, p - 1)) }, t('search.prev')),
      React.createElement('span', { className: 'tb-muted' }, formatText(t('search.page'), { p: page }) + ' / ' + totalPages + (state.data.hasMore && page >= totalPages ? '+' : '')),
      React.createElement('button', { className: 'tb-btn', disabled: !hasNextPage, onClick: () => setPage((p) => p + 1) }, t('search.next')),
    ) : null,
    readerTarget ? React.createElement(ReadDrawer, { t, target: readerTarget, onClose: () => setReaderTarget(null) }) : null,
  )
}

function ReadDrawer(props) {
  const { t, target, onClose } = props
  const dialogRef = useDialogFocus(Boolean(target), onClose)
  const [state, setState] = React.useState({ loading: true, error: null, data: null })
  const [note, setNote] = React.useState('')
  const [tags, setTags] = React.useState('')
  const [savedTags, setSavedTags] = React.useState([])
  const [saved, setSaved] = React.useState(false)
  const [saveError, setSaveError] = React.useState(null)
  const [saving, setSaving] = React.useState(false)

  React.useEffect(() => {
    let live = true
    setState({ loading: true, error: null, data: null })
    setSaved(false); setSaveError(null); setNote(''); setTags(''); setSavedTags([])
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setState({ loading: false, error: { code: 'OFFLINE', message: '' }, data: null })
      return () => { live = false }
    }
    fetch('/topicbar/api/items/read', {
      method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' },
      body: JSON.stringify(target.itemId ? { itemId: target.itemId } : { url: target.url }),
    }).then((r) => r.json()).then((j) => { if (live) { if (!j.ok) setState({ loading: false, error: j.error || { message: 'unknown' }, data: null }); else { setState({ loading: false, error: null, data: j.data }); setTags((j.data.material?.tags ?? []).join(', ')); setSavedTags(j.data.material?.tags ?? []) } } })
      .catch((e) => { if (live) setState({ loading: false, error: { message: String(e) }, data: null }) })
    return () => { live = false }
  }, [target])

  async function save() {
    if (!state.data) return
    setSaving(true); setSaveError(null)
    try {
      const tagList = tags.split(',').map((x) => x.trim()).filter(Boolean)
      const r = await fetch('/topicbar/api/materials/favorite', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ itemId: state.data.id, note: note || null, tags: tagList }) })
      const j = await r.json()
      if (!j.ok) throw new Error(j.error?.message || 'unknown')
      setSaved(true)
      setSavedTags(Array.isArray(j.data?.tags) ? j.data.tags : tagList)
    } catch (e) { setSaveError(String(e.message || e)) } finally { setSaving(false) }
  }

  if (!target) return null
  const d = state.data
  return React.createElement('div', { className: 'tb-drawer-overlay', onClick: (e) => { if (e.target === e.currentTarget) onClose() } },
    React.createElement('aside', { className: 'tb-drawer', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('search.readerTitle'), ref: dialogRef },
      React.createElement('div', { className: 'tb-drawer-head' },
        React.createElement('h2', null, d ? d.title : t('search.readerTitle')),
        React.createElement('button', { className: 'tb-btn', 'aria-label': t('search.close'), onClick: onClose }, '✕'),
      ),
      state.loading ? React.createElement('div', { className: 'tb-muted' }, t('search.loading')) : null,
      state.error ? React.createElement('div', { className: 'tb-error' },
        state.error.code === 'OFFLINE' ? t('errors.offline') : (t('search.readError') + (state.error.code ? '[' + state.error.code + '] ' : '') + (state.error.code === 'NOT_LOGGED_IN' ? t('search.needLogin') : (state.error.message || ''))),
        state.error.code === 'NOT_LOGGED_IN' && state.error.details?.loginUrl
          ? React.createElement('a', { href: state.error.details.loginUrl, target: '_blank', rel: 'noreferrer', className: 'tb-login-link' }, ' ' + t('search.loginLink'))
          : null) : null,
      d ? React.createElement('div', null,
        React.createElement('div', { className: 'tb-drawer-meta' },
          React.createElement('span', null, d.platform || ''),
          d.author_name ? React.createElement('span', null, t('search.author') + '：' + d.author_name) : null,
          d.published_at ? React.createElement('span', null, t('search.published') + '：' + d.published_at) : null,
          d.fetched_at ? React.createElement('span', null, t('search.fetched') + '：' + d.fetched_at) : null,
          React.createElement('a', { href: d.url, target: '_blank', rel: 'noreferrer' }, t('search.viewOriginal')),
        ),
        d.mergedItems?.length ? React.createElement('div', { className: 'tb-merged', 'data-topicbar-merged': 'true' },
          React.createElement('div', { className: 'tb-muted' }, formatText(t('search.merged'), { n: d.mergedItems.length })),
          d.mergedItems.map((m) => React.createElement('div', { key: m.id, className: 'tb-merged-item' },
            React.createElement('a', { href: m.url, target: '_blank', rel: 'noreferrer' }, (m.platform || '') + ' · ' + (m.title || m.url))))) : null,
        d.cover_path ? React.createElement('img', { className: 'tb-result-cover', src: d.cover_path, alt: '' }) : null,
        d.content ? React.createElement(MarkdownView, { text: d.content }) : React.createElement('div', { className: 'tb-muted' }, t('search.noBody')),
        React.createElement('div', { className: 'tb-card' },
          React.createElement('input', { className: 'tb-input', placeholder: t('search.notePlaceholder'), value: note, onChange: (e) => setNote(e.target.value) }),
          React.createElement('input', { className: 'tb-input', placeholder: t('search.tagsPlaceholder'), value: tags, onChange: (e) => setTags(e.target.value) }),
          React.createElement('button', { className: 'tb-btn', disabled: saving || saved, onClick: save }, saved ? t('search.saved') : t('search.save')),
          savedTags.length ? React.createElement('div', { className: 'tb-muted' }, t('search.savedTags') + savedTags.join('、')) : null,
          saveError ? React.createElement('div', { className: 'tb-error' }, t('search.saveError') + saveError) : null,
        ),
      ) : null,
    ),
  )
}

function tbIsHttpUrl(input) {
  const s = String(input || '').trim()
  if (!s) return false
  try {
    const u = new URL(s)
    return (u.protocol === 'http:' || u.protocol === 'https:') && Boolean(u.hostname)
  } catch {
    return false
  }
}

function tbClassifyQuickInput(input) {
  const s = String(input || '').trim()
  if (!s) return { mode: 'empty', value: '' }
  if (tbIsHttpUrl(s)) return { mode: 'url', url: s }
  return { mode: 'keyword', query: s }
}

function tbDomainLoginSkippedList(domains, feedDomain) {
  const list = Array.isArray(domains) ? domains : []
  const target = feedDomain ? String(feedDomain) : ''
  return list.filter((d) => d && d.lastSearchStatus === 'skipped_not_logged_in' && (!target || String(d.id) === target))
}

async function tbPrepareBatchImportFiles(fileList) {
  const files = Array.from(fileList || [])
  const decoder = new TextDecoder('utf-8', { fatal: true })
  const items = []
  const clientSkipped = []
  for (let i = 0; i < files.length; i += 1) {
    const f = files[i]
    const name = String((f && f.name) || '')
    try {
      const buf = await f.arrayBuffer()
      const content = decoder.decode(buf)
      items.push({
        index: i,
        name,
        content,
        lastModified: (f && Number.isFinite(f.lastModified)) ? f.lastModified : null,
      })
    } catch {
      clientSkipped.push({ index: i, filename: name, reason: 'invalid_utf8_or_unreadable' })
    }
  }
  return { items, clientSkipped }
}

function tbFormatStorageDirValue(t, entry) {
  if (!entry || entry.status === 'unavailable') return t('settings.storageStatsUnavailable')
  if (entry.status === 'missing') return t('settings.storageStatsMissing')
  const files = Number(entry.files ?? 0)
  const bytes = entry.bytes != null ? tbFormatBytes(entry.bytes) : '—'
  const suffix = entry.status === 'partial' ? ' (partial)' : ''
  return files + ' files · ' + bytes + suffix
}

function QuickCommandPalette(props) {
  const { t, open, onClose, onSubmitSearch, onOpenLibrary } = props
  const [text, setText] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState(null)
  const [notice, setNotice] = React.useState('')
  const [localStats, setLocalStats] = React.useState(null)
  const inputRef = React.useRef(null)
  const submitAcRef = React.useRef(null)

  React.useEffect(() => {
    if (!open) {
      if (submitAcRef.current) { submitAcRef.current.abort(); submitAcRef.current = null }
      setBusy(false)
      return
    }
    setBusy(false)
    setError(null)
    setNotice('')
    setLocalStats(null)
    if (inputRef.current && typeof inputRef.current.focus === 'function') inputRef.current.focus()
    return () => {
      if (submitAcRef.current) { submitAcRef.current.abort(); submitAcRef.current = null }
      setBusy(false)
    }
  }, [open])

  // 默认仅做本地库筛选，键入不触发任何外网搜索或 URL 抓取。
  React.useEffect(() => {
    if (!open) return
    const q = String(text || '').trim()
    if (!q || tbIsHttpUrl(q)) { setLocalStats(null); return }
    let alive = true
    const ac = new AbortController()
    const timer = setTimeout(() => {
      Promise.all([
        tbApi('/library?limit=5&q=' + encodeURIComponent(q), { signal: ac.signal }).catch(() => null),
        tbApi('/topics?limit=5', { signal: ac.signal }).catch(() => null),
      ]).then(([lib, tops]) => {
        if (!alive) return
        const mCount = Number(lib && (lib.total ?? (Array.isArray(lib.items) ? lib.items.length : 0))) || 0
        const tItems = Array.isArray(tops && tops.items) ? tops.items : []
        const ql = q.toLowerCase()
        const tCount = tItems.filter((it) => String(it.title || '').toLowerCase().includes(ql)).length
        setLocalStats({ m: mCount, t: tCount })
      })
    }, 180)
    return () => { alive = false; clearTimeout(timer); ac.abort() }
  }, [open, text])

  if (!open) return null
  const classified = tbClassifyQuickInput(text)

  async function submitExplicit(e) {
    if (e && e.preventDefault) e.preventDefault()
    if (classified.mode === 'empty') return
    if (classified.mode === 'keyword') {
      onClose()
      if (onSubmitSearch) onSubmitSearch(classified.query)
      return
    }
    if (submitAcRef.current) submitAcRef.current.abort()
    const ac = new AbortController()
    submitAcRef.current = ac
    setBusy(true); setError(null); setNotice('')
    try {
      const existing = await tbApi('/library?exactUrl=' + encodeURIComponent(classified.url), { signal: ac.signal })
      if (ac.signal.aborted) return
      if (existing && existing.match) {
        setNotice(t('quick.dupUrl'))
        return
      }
      await tbApi('/items/read', { method: 'POST', body: { url: classified.url, save: true }, signal: ac.signal })
      if (ac.signal.aborted) return
      setNotice(t('search.saved'))
      if (onOpenLibrary) onOpenLibrary()
      onClose()
    } catch (err) {
      if (!ac.signal.aborted && err?.name !== 'AbortError') setError(err)
    } finally {
      if (submitAcRef.current === ac) {
        submitAcRef.current = null
        if (!ac.signal.aborted) setBusy(false)
      }
    }
  }

  return tbEl('div', { className: 'tb-modal-backdrop', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('quick.title'), 'data-quick-palette': 'true', onClick: (e) => { if (e.target === e.currentTarget) onClose() } },
    tbEl('div', { className: 'tb-card tb-modal', style: { maxWidth: '560px', width: '92vw' } },
      tbEl('div', { className: 'tb-toolbar' },
        tbEl('strong', null, t('quick.title')),
        tbEl('button', { type: 'button', className: 'tb-btn', onClick: onClose }, t('quick.close')),
      ),
      tbEl('form', { onSubmit: submitExplicit },
        tbEl('input', {
          ref: inputRef, className: 'tb-input', style: { width: '100%' },
          'aria-label': t('quick.placeholder'), placeholder: t('quick.placeholder'),
          value: text, onChange: (e) => { setText(e.target.value); setError(null); setNotice('') },
          onKeyDown: (e) => { if (e.key === 'Escape') { e.preventDefault(); onClose() } },
        }),
        tbEl('div', { className: 'tb-muted', style: { marginTop: '6px' } }, t('quick.localHint')),
        localStats ? tbEl('div', { className: 'tb-muted', style: { marginTop: '4px' } }, formatText(t('quick.localMatches'), localStats)) : null,
        error ? tbEl('div', { className: 'tb-notice tb-error', role: 'alert' }, tbErrorText(t, error)) : null,
        notice ? tbEl('div', { className: 'tb-notice tb-ok', role: 'status' }, notice) : null,
        tbEl('div', { className: 'tb-toolbar', style: { marginTop: '8px' } },
          tbEl('button', { type: 'submit', className: 'tb-btn', 'data-active': 'true', disabled: busy || classified.mode === 'empty' },
            classified.mode === 'url' ? t('quick.submitRead') : t('quick.submitSearch')),
        ),
      ),
    ),
  )
}

function LibraryPage(props) {
  const { t, refreshKey, offline } = props
  const [q, setQ] = React.useState('')
  const [type, setType] = React.useState('')
  const [tag, setTag] = React.useState('')
  const [platform, setPlatform] = React.useState('')
  const [origin, setOrigin] = React.useState('')
  const [dateFrom, setDateFrom] = React.useState('')
  const [dateTo, setDateTo] = React.useState('')
  const [sort, setSort] = React.useState('created')
  const [view, setView] = React.useState('cards')
  const [reload, setReload] = React.useState(0)
  const [state, setState] = React.useState({ loading: true, error: null, data: null, stats: null })
  const [selected, setSelected] = React.useState([])
  const [detail, setDetail] = React.useState(null)
  function closeDetail() {
    detailSeqRef.current += 1
    setDetail(null); setDetailLoading(false); setDetailDeleteOpen(false)
  }
  const detailRef = useDialogFocus(Boolean(detail), closeDetail)
  const [draftNote, setDraftNote] = React.useState('')
  const [draftTags, setDraftTags] = React.useState('')
  const [draftType, setDraftType] = React.useState('text')
  const [draftOrigin, setDraftOrigin] = React.useState('general')
  const [draftPlatform, setDraftPlatform] = React.useState('')
  const [draftPublishedAt, setDraftPublishedAt] = React.useState('')
  const [showCreate, setShowCreate] = React.useState(false)
  const [form, setForm] = React.useState({ title: '', text: '', tags: '', origin: 'general', platform: '', publishedAt: '' })
  const [busy, setBusy] = React.useState(false)
  const [actionError, setActionError] = React.useState(null)
  const [notice, setNotice] = React.useState(null)
  const [bulkTagDraft, setBulkTagDraft] = React.useState('')
  const [bulkTypeDraft, setBulkTypeDraft] = React.useState('text')
  const [bulkDeleteOpen, setBulkDeleteOpen] = React.useState(false)
  const [showPaste, setShowPaste] = React.useState(false)
  const [pasteDraft, setPasteDraft] = React.useState('')
  const [detailCascade, setDetailCascade] = React.useState(false)
  const [detailDeleteOpen, setDetailDeleteOpen] = React.useState(false)
  const uploadRef = React.useRef(null)
  const batchUploadRef = React.useRef(null)
  const detailUploadRef = React.useRef(null)
  const detailSeqRef = React.useRef(0)
  const [detailLoading, setDetailLoading] = React.useState(false)

  React.useEffect(() => {
    let alive = true
    const qs = new URLSearchParams()
    if (q.trim()) qs.set('q', q.trim())
    if (type) qs.set('type', type)
    if (tag) qs.set('tag', tag)
    if (platform) qs.set('platform', platform)
    if (origin) qs.set('origin', origin)
    if (dateFrom) qs.set('from', dateFrom)
    if (dateTo) qs.set('to', dateTo)
    if (sort) qs.set('sort', sort)
    qs.set('limit', '100')
    setState((s) => ({ ...s, loading: true, error: null }))
    Promise.all([
      tbApi('/library?' + qs.toString()),
      tbApi('/library/stats').catch(() => null),
    ]).then(([data, stats]) => {
      if (!alive) return
      setState({ loading: false, error: null, data, stats: stats || null })
    }).catch((e) => { if (alive) setState({ loading: false, error: e, data: null, stats: null }) })
    return () => { alive = false }
  }, [reload, refreshKey, type, tag, platform, origin, dateFrom, dateTo, sort])

  async function postJson(url, body, method) {
    return tbApi(url.replace('/topicbar/api', ''), { method: method || 'POST', body })
  }

  function submitSearch(e) { if (e && e.preventDefault) e.preventDefault(); setReload((x) => x + 1) }
  function toggle(id) { setSelected((xs) => xs.includes(id) ? xs.filter((x) => x !== id) : [...xs, id]) }
  async function openDetail(m) {
    const seq = ++detailSeqRef.current
    setDetail(m); setDetailLoading(true)
    setDraftNote(m.note || ''); setDraftTags((m.tags || []).join(', ')); setDraftType(m.type || 'text')
    setDraftOrigin(m.origin || 'general'); setDraftPlatform(m.platform || ''); setDraftPublishedAt(m.published_at || m.publishedAt || '')
    setActionError(null); setNotice(null); setDetailCascade(false); setDetailDeleteOpen(false)
    try {
      const full = await tbApi('/library/' + encodeURIComponent(m.id))
      if (detailSeqRef.current !== seq) return
      if (full) {
        setDetail(full)
        setDraftNote(full.note || '')
        setDraftTags((full.tags || []).join(', '))
        setDraftType(full.type || 'text')
        setDraftOrigin(full.origin || 'general'); setDraftPlatform(full.platform || ''); setDraftPublishedAt(full.published_at || full.publishedAt || '')
      }
      setDetailLoading(false)
    } catch (e) {
      if (detailSeqRef.current !== seq) return
      setDetailLoading(false)
      setActionError(e)
    }
  }

  async function bulkAction(action, options) {
    if (!selected.length) return
    const opts = options || {}
    const body = { action, ids: selected }
    if (action === 'delete' && !opts.confirmed) { setBulkDeleteOpen(true); return }
    if (action === 'delete') body.cascade = Boolean(opts.cascade)
    if (action === 'tag') {
      const value = bulkTagDraft.trim()
      if (!value) { setActionError(new Error(t('library.needTag'))); return }
      body.tags = value.split(/[,，]/).map((x) => x.trim()).filter(Boolean)
    }
    if (action === 'setType') {
      if (!['text', 'link', 'file'].includes(bulkTypeDraft)) { setActionError(new Error(t('library.needType'))); return }
      body.type = bulkTypeDraft
    }
    if (action === 'setOrigin') {
      if (!['general', 'own_article'].includes(opts.origin)) return
      body.action = 'set_origin'
      body.origin = opts.origin
    }
    setBusy(true); setActionError(null); setNotice(null)
    try {
      const data = await postJson('/topicbar/api/library/bulk', body)
      setSelected([]); setBulkDeleteOpen(false); setReload((x) => x + 1)
      if (data && typeof data.affected === 'number') {
        const skippedCount = Array.isArray(data.skipped) ? data.skipped.length : 0
        const msg = formatText(t('library.bulkDone'), { n: data.affected })
        setNotice(skippedCount > 0 ? msg + '（跳过 ' + skippedCount + ' 条）' : msg)
      }
    } catch (e) { setActionError(e) } finally { setBusy(false) }
  }

  async function createText() {
    if (!form.text.trim() && !form.title.trim()) { setActionError(new Error(t('library.needContent'))); return }
    setBusy(true); setActionError(null); setNotice(null)
    try {
      const createBody = { type: 'text', title: form.title || form.text.slice(0, 60), text: form.text, tags: form.tags.split(/[,，]/).map((x) => x.trim()).filter(Boolean) }
      if (form.origin && form.origin !== 'general') createBody.origin = form.origin
      if (form.platform.trim()) createBody.platform = form.platform.trim()
      if (form.publishedAt.trim()) createBody.publishedAt = form.publishedAt.trim()
      await postJson('/topicbar/api/library', createBody)
      setForm({ title: '', text: '', tags: '', origin: 'general', platform: '', publishedAt: '' }); setShowCreate(false); setNotice(t('library.created')); setReload((x) => x + 1)
    } catch (e) { setActionError(e) } finally { setBusy(false) }
  }

  async function uploadFile(e) {
    const f = e.target.files && e.target.files[0]; if (!f) return
    setBusy(true); setActionError(null)
    try {
      const reader = new FileReader()
      const b64 = await new Promise((resolve, reject) => { reader.onload = () => resolve(String(reader.result).split(',')[1] || ''); reader.onerror = reject; reader.readAsDataURL(f) })
      await postJson('/topicbar/api/library', { type: 'file', name: f.name, mime: f.type || '', title: f.name, dataBase64: b64 })
      setReload((x) => x + 1)
    } catch (err) { setActionError(err) } finally { setBusy(false); e.target.value = '' }
  }

  async function importBatchFiles(e) {
    const list = e.target.files
    if (!list || !list.length) return
    setBusy(true); setActionError(null); setNotice(null)
    try {
      const { items, clientSkipped } = await tbPrepareBatchImportFiles(list)
      const parts = []
      if (items.length > 0) {
        const res = await postJson('/topicbar/api/library/import-batch', { files: items })
        const summary = res || {}
        const created = Number(summary.created) || 0
        const dup = Number(summary.skippedDuplicate) || 0
        const conflict = Number(summary.skippedConflictGeneral) || 0
        const failed = Array.isArray(summary.failed) ? summary.failed.length : 0
        const dateHints = Array.isArray(summary.dateHints) ? summary.dateHints.length : 0
        parts.push(formatText(t('library.batchImportDone'), { created, dup, conflict, failed }))
        if (dateHints > 0) parts.push(formatText(t('library.batchImportDateHints'), { n: dateHints }))
        setReload((x) => x + 1)
      }
      if (clientSkipped.length > 0) {
        parts.push(formatText(t('library.batchImportClientSkipped'), { n: clientSkipped.length }))
      }
      setNotice(parts.join(' · '))
    } catch (err) {
      setActionError(err)
    } finally {
      setBusy(false)
      e.target.value = ''
    }
  }

  async function pasteLink() {
    const url = pasteDraft.trim()
    if (!url) return
    if (offline) { setActionError({ code: 'OFFLINE', message: '' }); return }
    setBusy(true); setActionError(null); setNotice(null)
    try {
      await postJson('/topicbar/api/items/read', { url, save: true })
      setShowPaste(false); setPasteDraft(''); setNotice(t('search.saved')); setReload((x) => x + 1)
    } catch (e) { setActionError(e) } finally { setBusy(false) }
  }

  async function saveDetail() {
    if (!detail) return
    const targetId = detail.id
    const seq = detailSeqRef.current
    setBusy(true); setActionError(null); setNotice(null)
    try {
      await postJson('/topicbar/api/library/' + encodeURIComponent(targetId), { note: draftNote, type: draftType, tags: draftTags.split(/[,，]/).map((x) => x.trim()).filter(Boolean), origin: draftOrigin, platform: draftPlatform.trim() || null, publishedAt: draftPublishedAt.trim() || null }, 'PATCH')
      const updated = await tbApi('/library/' + encodeURIComponent(targetId))
      if (updated && detailSeqRef.current === seq) setDetail(updated)
      setNotice(t('library.saved')); setReload((x) => x + 1)
    } catch (e) { setActionError(e) } finally { setBusy(false) }
  }

  async function deleteDetail() {
    if (!detail) return
    const targetId = detail.id
    const seq = detailSeqRef.current
    setBusy(true); setActionError(null); setNotice(null)
    try {
      await postJson('/topicbar/api/library/' + encodeURIComponent(targetId) + (detailCascade ? '?cascade=true' : ''), {}, 'DELETE')
      if (detailSeqRef.current === seq) closeDetail()
      setNotice(t('library.deleteDone')); setReload((x) => x + 1)
    } catch (e) { setActionError(e) } finally { setBusy(false) }
  }

  async function attachDetailFile(e) {
    const f = e.target.files && e.target.files[0]; if (!f || !detail) return
    const targetId = detail.id
    const seq = detailSeqRef.current
    setBusy(true); setActionError(null)
    try {
      const reader = new FileReader()
      const b64 = await new Promise((resolve, reject) => { reader.onload = () => resolve(String(reader.result).split(',')[1] || ''); reader.onerror = reject; reader.readAsDataURL(f) })
      await postJson('/topicbar/api/library/' + encodeURIComponent(targetId) + '/asset', { name: f.name, mime: f.type || '', dataBase64: b64 })
      const updated = await tbApi('/library/' + encodeURIComponent(targetId))
      if (updated && detailSeqRef.current === seq) setDetail(updated)
      setReload((x) => x + 1)
    } catch (err) { setActionError(err) } finally { setBusy(false); e.target.value = '' }
  }

  const items = state.data?.items || []
  const tagOptions = state.stats?.tags || []
  const cards = view === 'cards'
    ? React.createElement('div', { className: 'tb-lib-cards' }, items.map((m) => React.createElement('button', { className: 'tb-card tb-lib-card', key: m.id, onClick: () => openDetail(m) },
        React.createElement('div', { className: 'tb-item-head' }, React.createElement('span', { className: 'tb-badge' }, t('library.type.' + m.type)), React.createElement('span', { className: 'tb-chip', 'data-origin': m.origin || 'general' }, t('library.origin.' + (m.origin || 'general'))), React.createElement('strong', { className: 'tb-item-title' }, m.title)),
        m.note ? React.createElement('div', { className: 'tb-item-summary' }, m.note) : null,
        React.createElement('div', { className: 'tb-item-meta' }, ...(m.tags || []).map((x) => React.createElement('span', { className: 'tb-lib-tag', key: x }, x)),
          m.duplicateCount > 0 ? React.createElement('span', { className: 'tb-chip', 'data-dup': 'true' }, formatText(t('library.duplicate'), { n: m.duplicateCount })) : null),
      )))
    : React.createElement('div', { className: 'tb-card' }, items.map((m) => React.createElement('div', { className: 'tb-lib-row', key: m.id },
        React.createElement('input', { type: 'checkbox', 'aria-label': t('library.detail') + ': ' + (m.title || m.id), checked: selected.includes(m.id), onChange: () => toggle(m.id) }),
        React.createElement('button', { className: 'tb-btn', onClick: () => openDetail(m) }, m.title),
        React.createElement('span', null, t('library.type.' + m.type)),
        React.createElement('span', { className: 'tb-chip', 'data-origin': m.origin || 'general' }, t('library.origin.' + (m.origin || 'general'))),
        m.duplicateCount > 0 ? React.createElement('span', { className: 'tb-chip', 'data-dup': 'true' }, formatText(t('library.duplicate'), { n: m.duplicateCount })) : null,
        React.createElement('span', { className: 'tb-muted' }, m.created_at || ''),
      )))

  return React.createElement('div', { 'data-topicbar-page': 'library' },
    React.createElement('h2', { className: 'tb-page-title' }, t('library.title')),
    React.createElement('div', { className: 'tb-muted' }, t('library.subtitle')),
    React.createElement('form', { className: 'tb-lib-bar', onSubmit: submitSearch },
      React.createElement('input', { className: 'tb-input tb-search-input', 'aria-label': t('library.searchPlaceholder'), placeholder: t('library.searchPlaceholder'), value: q, onChange: (e) => setQ(e.target.value) }),
      React.createElement('select', { className: 'tb-select', 'aria-label': t('library.allTypes'), value: type, onChange: (e) => setType(e.target.value) }, React.createElement('option', { value: '' }, t('library.allTypes')), ['text', 'link', 'file'].map((x) => React.createElement('option', { key: x, value: x }, t('library.type.' + x)))),
      React.createElement('select', { className: 'tb-select', 'aria-label': t('library.allTags'), value: tag, onChange: (e) => setTag(e.target.value) }, React.createElement('option', { value: '' }, t('library.allTags')), tagOptions.map((x) => React.createElement('option', { key: x.name || x, value: x.name || x }, x.name || x))),
      React.createElement('select', { className: 'tb-select', 'aria-label': t('library.allPlatforms'), value: platform, onChange: (e) => setPlatform(e.target.value) }, React.createElement('option', { value: '' }, t('library.allPlatforms')), LIBRARY_PLATFORMS.map((x) => React.createElement('option', { key: x, value: x }, x))),
      React.createElement('select', { className: 'tb-select', 'aria-label': t('library.originFilter'), value: origin, onChange: (e) => setOrigin(e.target.value), 'data-origin-filter': 'true' }, React.createElement('option', { value: '' }, t('library.originFilter')), ['general', 'own_article'].map((x) => React.createElement('option', { key: x, value: x }, t('library.origin.' + x)))),
      React.createElement('input', { className: 'tb-input', type: 'date', title: t('library.dateFrom'), 'aria-label': t('library.dateFrom'), value: dateFrom, onChange: (e) => setDateFrom(e.target.value) }),
      React.createElement('input', { className: 'tb-input', type: 'date', title: t('library.dateTo'), 'aria-label': t('library.dateTo'), value: dateTo, onChange: (e) => setDateTo(e.target.value) }),
      React.createElement('select', { className: 'tb-select', 'aria-label': t('library.sort'), value: sort, onChange: (e) => setSort(e.target.value) }, ['created', 'updated', 'title', 'oldest'].map((x) => React.createElement('option', { key: x, value: x }, t('library.sort.' + x)))),
      React.createElement('button', { className: 'tb-btn', type: 'submit' }, t('library.search')),
      React.createElement('button', { className: 'tb-btn', type: 'button', onClick: () => setView('cards'), 'data-active': String(view === 'cards'), 'aria-pressed': view === 'cards' }, t('library.viewCards')),
      React.createElement('button', { className: 'tb-btn', type: 'button', onClick: () => setView('list'), 'data-active': String(view === 'list'), 'aria-pressed': view === 'list' }, t('library.viewList')),
      React.createElement('button', { className: 'tb-btn', type: 'button', onClick: () => setShowCreate((x) => !x) }, t('library.newText')),
      React.createElement('button', { className: 'tb-btn', type: 'button', disabled: busy, onClick: () => { if (uploadRef.current) uploadRef.current.click() } }, t('library.upload')),
      React.createElement('input', { ref: uploadRef, type: 'file', style: { display: 'none' }, tabIndex: -1, 'aria-hidden': 'true', onChange: uploadFile }),
      React.createElement('button', { className: 'tb-btn', type: 'button', disabled: busy, 'data-library-batch-import': 'true', onClick: () => { if (batchUploadRef.current) batchUploadRef.current.click() } }, t('library.batchImport')),
      React.createElement('input', { ref: batchUploadRef, type: 'file', multiple: true, accept: '.md,.markdown,.txt', style: { display: 'none' }, tabIndex: -1, 'aria-hidden': 'true', onChange: importBatchFiles }),
      React.createElement('button', { className: 'tb-btn', type: 'button', onClick: () => setShowPaste((x) => !x), 'aria-expanded': showPaste }, t('library.pasteUrl')),
      React.createElement('a', { className: 'tb-btn', href: '/topicbar/api/library/export?format=json' }, t('library.export')),
      React.createElement('a', { className: 'tb-btn', href: '/topicbar/api/library/export?format=md' }, '导出 MD'),
    ),
    showPaste ? React.createElement('div', { className: 'tb-lib-form' },
      React.createElement('input', { className: 'tb-input tb-search-input', 'aria-label': t('library.pastePlaceholder'), placeholder: t('library.pastePlaceholder'), value: pasteDraft, onChange: (e) => setPasteDraft(e.target.value), onKeyDown: (e) => { if (e.key === 'Enter') { e.preventDefault(); pasteLink() } } }),
      React.createElement('button', { className: 'tb-btn', type: 'button', disabled: busy || !pasteDraft.trim(), onClick: pasteLink }, t('library.pasteSubmit')),
      React.createElement('button', { className: 'tb-btn', type: 'button', onClick: () => { setShowPaste(false); setPasteDraft('') } }, t('common.cancel')),
    ) : null,
    showCreate ? React.createElement('div', { className: 'tb-lib-form' },
      React.createElement('input', { className: 'tb-input', 'aria-label': t('library.titleField'), placeholder: t('library.titleField'), value: form.title, onChange: (e) => setForm({ ...form, title: e.target.value }) }),
      React.createElement('input', { className: 'tb-input', 'aria-label': t('library.tagsField'), placeholder: t('library.tagsField'), value: form.tags, onChange: (e) => setForm({ ...form, tags: e.target.value }) }),
      React.createElement('select', { className: 'tb-select', 'aria-label': t('library.originField'), value: form.origin, onChange: (e) => setForm({ ...form, origin: e.target.value }) }, ['general', 'own_article'].map((x) => React.createElement('option', { key: x, value: x }, t('library.origin.' + x)))),
      React.createElement('input', { className: 'tb-input', 'aria-label': t('library.platformField'), placeholder: t('library.platformField'), value: form.platform, onChange: (e) => setForm({ ...form, platform: e.target.value }) }),
      React.createElement('input', { className: 'tb-input', 'aria-label': t('library.publishedAtField'), placeholder: t('library.publishedAtField'), value: form.publishedAt, onChange: (e) => setForm({ ...form, publishedAt: e.target.value }) }),
      React.createElement('textarea', { 'aria-label': t('library.textField'), placeholder: t('library.textField'), value: form.text, onChange: (e) => setForm({ ...form, text: e.target.value }) }),
      React.createElement('button', { className: 'tb-btn', type: 'button', disabled: busy, onClick: createText }, t('library.save')),
    ) : null,
    selected.length ? React.createElement('div', { className: 'tb-lib-toolbar' },
      React.createElement('span', { className: 'tb-muted' }, formatText(t('library.selected'), { n: selected.length })),
      React.createElement('input', { className: 'tb-input', 'aria-label': t('library.bulkTag'), placeholder: t('library.bulkTagPlaceholder'), value: bulkTagDraft, onChange: (e) => setBulkTagDraft(e.target.value) }),
      React.createElement('button', { className: 'tb-btn', type: 'button', disabled: busy, onClick: () => bulkAction('tag') }, t('library.bulkTag')),
      React.createElement('select', { className: 'tb-select', 'aria-label': t('library.bulkType'), value: bulkTypeDraft, onChange: (e) => setBulkTypeDraft(e.target.value) }, ['text', 'link', 'file'].map((x) => React.createElement('option', { key: x, value: x }, t('library.type.' + x)))),
      React.createElement('button', { className: 'tb-btn', type: 'button', disabled: busy, onClick: () => bulkAction('setType') }, t('library.bulkType')),
      React.createElement('button', { className: 'tb-btn', type: 'button', disabled: busy || !selected.length, onClick: () => bulkAction('setOrigin', { origin: 'own_article' }) }, t('library.bulkOwn')),
      React.createElement('button', { className: 'tb-btn', type: 'button', disabled: busy || !selected.length, onClick: () => bulkAction('setOrigin', { origin: 'general' }) }, t('library.bulkGeneral')),
      React.createElement('button', { className: 'tb-btn', type: 'button', disabled: busy, onClick: () => bulkAction('delete') }, t('library.bulkDelete')),
      React.createElement('button', { className: 'tb-btn', type: 'button', onClick: () => setSelected([]) }, t('library.cancel')),
    ) : null,
    bulkDeleteOpen ? React.createElement('div', { className: 'tb-notice tb-error', role: 'alertdialog', 'aria-label': t('library.bulkDelete') },
      React.createElement('div', null, t('library.bulkDeleteConfirm')),
      React.createElement('div', { className: 'tb-toolbar' },
        React.createElement('button', { className: 'tb-btn', type: 'button', disabled: busy, onClick: () => bulkAction('delete', { confirmed: true, cascade: false }) }, t('library.deleteRecordsOnly')),
        React.createElement('button', { className: 'tb-btn', type: 'button', disabled: busy, onClick: () => bulkAction('delete', { confirmed: true, cascade: true }) }, t('library.deleteRecordsAndFiles')),
        React.createElement('button', { className: 'tb-btn', type: 'button', disabled: busy, onClick: () => setBulkDeleteOpen(false) }, t('common.cancel')),
      )) : null,
    actionError ? React.createElement('div', { className: 'tb-notice tb-error', role: 'alert' }, tbErrorText(t, actionError)) : null,
    notice ? React.createElement('div', { className: 'tb-notice tb-ok', role: 'status' }, notice) : null,
    state.loading ? React.createElement('div', { className: 'tb-muted', role: 'status' }, t('library.loading'))
      : state.error ? React.createElement('div', { className: 'tb-notice tb-error', role: 'alert' },
          React.createElement('div', null, tbErrorText(t, state.error, 'library.error')),
          React.createElement('button', { className: 'tb-btn', type: 'button', onClick: () => setReload((x) => x + 1) }, t('common.retry')))
      : !items.length ? React.createElement('div', { className: 'tb-empty' },
          React.createElement('span', null, t('library.empty')),
          React.createElement('button', { className: 'tb-btn', type: 'button', onClick: () => setShowCreate(true) }, t('library.newText')))
      : React.createElement('div', null,
          React.createElement('div', { className: 'tb-muted', style: { marginTop: 8 } }, formatText(t('library.total'), { n: state.data?.total ?? items.length })),
          cards,
        ),
    detail ? React.createElement('div', { className: 'tb-drawer-overlay', onClick: (e) => { if (e.target === e.currentTarget) closeDetail() } },
      React.createElement('aside', { className: 'tb-drawer', role: 'dialog', 'aria-modal': 'true', 'aria-label': detail.title || t('library.detail'), ref: detailRef },
        React.createElement('div', { className: 'tb-drawer-head' },
          React.createElement('h2', null, detail.title),
          React.createElement('button', { className: 'tb-btn', onClick: closeDetail, 'aria-label': t('common.close') }, '✕'),
        ),
        React.createElement('div', { className: 'tb-drawer-meta' }, React.createElement('span', null, t('library.typeField') + '：' + t('library.type.' + detail.type)), React.createElement('span', null, detail.created_at || '')),
        detailLoading ? React.createElement('div', { className: 'tb-muted', role: 'status' }, t('library.loading')) : null,
        (detail.mergedMaterials || []).length ? React.createElement('div', { className: 'tb-notice', 'data-topicbar-merged': 'true' },
          formatText(t('library.merged'), { n: detail.mergedMaterials.length }) + '：' + detail.mergedMaterials.map((x) => x.title).join('、')) : null,
        actionError ? React.createElement('div', { className: 'tb-notice tb-error', role: 'alert' }, tbErrorText(t, actionError)) : null,
        notice ? React.createElement('div', { className: 'tb-notice tb-ok', role: 'status' }, notice) : null,
        detail.source_url ? React.createElement('p', null, React.createElement('a', { href: detail.source_url, target: '_blank', rel: 'noreferrer' }, detail.source_url)) : null,
        detail.text_content ? React.createElement(MarkdownView, { text: detail.text_content }) : null,
        (detail.assets || []).length ? React.createElement('div', { className: 'tb-muted' }, t('library.assets') + '：' + detail.assets.map((a) => a.path).join('、')) : null,
        React.createElement('div', { className: 'tb-card' },
          React.createElement('select', { className: 'tb-select', 'aria-label': t('library.typeField'), value: draftType, disabled: busy || detailLoading, onChange: (e) => setDraftType(e.target.value) }, ['text', 'link', 'file'].map((x) => React.createElement('option', { key: x, value: x }, t('library.type.' + x)))),
          React.createElement('input', { className: 'tb-input', 'aria-label': t('library.note'), placeholder: t('library.note'), value: draftNote, disabled: busy || detailLoading, onChange: (e) => setDraftNote(e.target.value) }),
          React.createElement('input', { className: 'tb-input', 'aria-label': t('library.tagsField'), placeholder: t('library.tagsField'), value: draftTags, disabled: busy || detailLoading, onChange: (e) => setDraftTags(e.target.value) }),
          React.createElement('select', { className: 'tb-select', 'aria-label': t('library.originField'), value: draftOrigin, disabled: busy || detailLoading, onChange: (e) => setDraftOrigin(e.target.value) }, ['general', 'own_article'].map((x) => React.createElement('option', { key: x, value: x }, t('library.origin.' + x)))),
          React.createElement('input', { className: 'tb-input', 'aria-label': t('library.platformField'), placeholder: t('library.platformField'), value: draftPlatform, disabled: busy || detailLoading, onChange: (e) => setDraftPlatform(e.target.value) }),
          React.createElement('input', { className: 'tb-input', 'aria-label': t('library.publishedAtField'), placeholder: t('library.publishedAtField'), value: draftPublishedAt, disabled: busy || detailLoading, onChange: (e) => setDraftPublishedAt(e.target.value) }),
          React.createElement('button', { className: 'tb-btn', disabled: busy || detailLoading, onClick: saveDetail }, t('library.save')),
          React.createElement('button', { className: 'tb-btn', disabled: busy, onClick: () => setDetailDeleteOpen(true) }, t('library.delete')),
          React.createElement('button', { className: 'tb-btn', type: 'button', disabled: busy || detailLoading, onClick: () => { if (detailUploadRef.current) detailUploadRef.current.click() } }, t('library.uploadDetail')),
          React.createElement('input', { ref: detailUploadRef, type: 'file', style: { display: 'none' }, tabIndex: -1, 'aria-hidden': 'true', onChange: attachDetailFile }),
        ),
        detailDeleteOpen ? React.createElement('div', { className: 'tb-notice tb-error', role: 'alertdialog', 'aria-label': t('library.delete') },
          React.createElement('div', null, t('library.deleteConfirm')),
          React.createElement('label', null, React.createElement('input', { type: 'checkbox', checked: detailCascade, onChange: (e) => setDetailCascade(e.target.checked) }), ' ' + t('library.cascade')),
          React.createElement('div', { className: 'tb-toolbar' },
            React.createElement('button', { className: 'tb-btn', type: 'button', disabled: busy, onClick: deleteDetail }, t('library.delete')),
            React.createElement('button', { className: 'tb-btn', type: 'button', disabled: busy, onClick: () => setDetailDeleteOpen(false) }, t('common.cancel')),
          )) : null,
      )) : null,
  )
}

function TopicsBoardPanel(props) {
  const { t, refreshKey } = props
  const STATUSES = ['idea', 'researching', 'ready', 'used', 'archived']
  const [state, setState] = React.useState({ loading: true, error: null, data: null, stats: null })
  const [reload, setReload] = React.useState(0)
  const [filters, setFilters] = React.useState({ platform: '', tag: '', from: '', to: '' })
  const [materials, setMaterials] = React.useState([])
  const [form, setForm] = React.useState({ title: '', angle: '', audience: '', rationale: '', quote: '', materialIds: [], evidenceItem: null })
  const [expanded, setExpanded] = React.useState(null)
  const [drafts, setDrafts] = React.useState({})
  const [evidenceDrafts, setEvidenceDrafts] = React.useState({})
  const [busy, setBusy] = React.useState(false)
  const [actError, setActError] = React.useState(null)
  const [notice, setNotice] = React.useState(null)
  const titleRef = React.useRef(null)
  const [explainMap, setExplainMap] = React.useState({})
  const [explainOpen, setExplainOpen] = React.useState(null)
  const [confirmDel, setConfirmDel] = React.useState(null)

  React.useEffect(() => {
    let alive = true
    const qs = new URLSearchParams()
    if (filters.platform) qs.set('platform', filters.platform)
    if (filters.tag) qs.set('tag', filters.tag)
    if (filters.from) qs.set('from', filters.from)
    if (filters.to) qs.set('to', filters.to)
    Promise.all([
      tbApi('/topics?' + qs.toString() + '&limit=500'),
      tbApi('/topics/stats?' + qs.toString()).catch(() => null),
    ]).then(([data, stats]) => { if (alive) setState({ loading: false, error: null, data, stats: stats || null }) })
      .catch((e) => { if (alive) setState({ loading: false, error: e, data: null, stats: null }) })
    return () => { alive = false }
  }, [reload, refreshKey, filters.platform, filters.tag, filters.from, filters.to])

  React.useEffect(() => {
    let alive = true
    tbApi('/library?limit=200&sort=updated')
      .then((data) => { if (alive) setMaterials(data.items || []) })
      .catch((e) => { if (alive) setActError(e) })
    return () => { alive = false }
  }, [reload])

  async function postJson(url, body, method) {
    return tbApi(url.replace('/topicbar/api', ''), { method: method || 'POST', body })
  }
  async function createTopic() {
    if (!form.title.trim()) {
      setActError(new Error(t('topics.needTitle')))
      if (titleRef.current) titleRef.current.focus()
      return
    }
    if (!form.materialIds.length && !form.evidenceItem) { setActError(new Error(t('topics.needEvidence'))); return }
    const quoteFor = (id) => String(form.quote || '').trim() || String(materials.find((m) => m.id === id)?.title || id)
    const evidence = form.materialIds.map((id) => ({ materialId: id, quote: quoteFor(id) }))
    if (form.evidenceItem) {
      evidence.push({
        itemId: form.evidenceItem.itemId,
        quote: String(form.quote || '').trim() || String(form.evidenceItem.title || form.evidenceItem.itemId),
      })
    }
    setBusy(true); setActError(null); setNotice(null)
    try {
      await postJson('/topicbar/api/topics', {
        title: form.title.trim(), angle: form.angle || null, audience: form.audience || null, rationale: form.rationale || null,
        evidence,
      })
      setForm({ title: '', angle: '', audience: '', rationale: '', quote: '', materialIds: [], evidenceItem: null })
      setNotice(t('topics.created'))
      setReload((x) => x + 1)
    }
    catch (e) { setActError(e) } finally { setBusy(false) }
  }
  async function generate() {
    setBusy(true); setActError(null); setNotice(null)
    try {
      const ids = form.materialIds
      const data = await postJson('/topicbar/api/topics/generate', ids.length ? { materialIds: ids, count: Math.max(1, ids.length) } : { count: 3 })
      setNotice(formatText(t('topics.generateDone'), { n: data.generated || 0 }))
      setReload((x) => x + 1)
    } catch (e) { setActError(e) } finally { setBusy(false) }
  }
  async function move(topic, status) {
    setBusy(true); setActError(null); setNotice(null)
    try { await postJson('/topicbar/api/topics/' + encodeURIComponent(topic.id), { status }, 'PATCH'); setNotice(t('topics.moved')); setReload((x) => x + 1) }
    catch (e) { setActError(e) } finally { setBusy(false) }
  }
  async function deleteTopic(topic) {
    setBusy(true); setActError(null); setNotice(null)
    try {
      await tbApi('/topics/' + encodeURIComponent(topic.id), { method: 'DELETE' })
      setConfirmDel(null); setNotice(t('topics.board.deleted')); setReload((x) => x + 1)
    } catch (e) { setActError(e) } finally { setBusy(false) }
  }
  async function rescore(topic) {
    setBusy(true); setActError(null); setNotice(null)
    try {
      const body = topic ? { id: topic.id } : {}
      const data = await tbApi('/topics/rescore', { method: 'POST', body })
      setNotice(formatText(t('topics.board.recalcDone'), { n: data?.updated ?? data?.rescored ?? data?.count ?? 0 }))
      setReload((x) => x + 1)
    } catch (e) { setActError(new Error(t('topics.board.recalcError') + ' ' + tbErrorText(t, e))) } finally { setBusy(false) }
  }
  async function toggleExplain(topic) {
    if (explainOpen === topic.id) { setExplainOpen(null); return }
    setExplainOpen(topic.id)
    if (explainMap[topic.id]) return
    setActError(null)
    try {
      const data = await tbApi('/topics/' + encodeURIComponent(topic.id) + '/explain')
      setExplainMap((m) => ({ ...m, [topic.id]: data || null }))
    } catch (e) {
      setExplainMap((m) => ({ ...m, [topic.id]: { error: e } }))
    }
  }

  function toggleTopic(topic) {
    if (expanded === topic.id) { setExpanded(null); return }
    setExpanded(topic.id)
    setDrafts((d) => ({ ...d, [topic.id]: {
      title: topic.title || '', angle: topic.angle || '', audience: topic.audience || '',
      rationale: topic.rationale || '', keywords: (topic.keywords || []).join(', '),
    } }))
    setEvidenceDrafts((d) => ({ ...d, [topic.id]: d[topic.id] || { materialId: '', quote: '' } }))
    setActError(null); setNotice(null)
  }
  function setDraft(id, key, value) { setDrafts((d) => ({ ...d, [id]: { ...(d[id] || {}), [key]: value } })) }
  function setEvidenceDraft(id, key, value) { setEvidenceDrafts((d) => ({ ...d, [id]: { ...(d[id] || {}), [key]: value } })) }
  async function saveTopic(topic) {
    const d = drafts[topic.id] || {}
    setBusy(true); setActError(null); setNotice(null)
    try {
      await postJson('/topicbar/api/topics/' + encodeURIComponent(topic.id), {
        title: d.title, angle: d.angle || null, audience: d.audience || null, rationale: d.rationale || null,
        keywords: String(d.keywords || '').split(/[,，]/).map((x) => x.trim()).filter(Boolean),
      }, 'PATCH')
      setNotice(t('topics.save'))
      setReload((x) => x + 1)
    } catch (e) { setActError(e) } finally { setBusy(false) }
  }
  async function addEvidence(topic) {
    const d = evidenceDrafts[topic.id] || {}
    if (!d.materialId) { setActError(new Error(t('topics.needEvidence'))); return }
    const quote = String(d.quote || '').trim() || String(materials.find((m) => m.id === d.materialId)?.title || d.materialId)
    setBusy(true); setActError(null); setNotice(null)
    try {
      await postJson('/topicbar/api/topics/' + encodeURIComponent(topic.id) + '/evidence', {
        materialId: d.materialId, quote,
      }, 'POST')
      setNotice(t('topics.evidenceAdded'))
      setEvidenceDrafts((x) => ({ ...x, [topic.id]: { materialId: '', quote: '' } }))
      setReload((x) => x + 1)
    } catch (e) { setActError(e) } finally { setBusy(false) }
  }

  const tagOptions = []
  for (const m of materials) for (const tag of (m.tags || [])) if (!tagOptions.includes(tag)) tagOptions.push(tag)
  const platformOptions = LIBRARY_PLATFORMS

  const items = state.data?.items || []
  const stat = state.stats
  return React.createElement('div', { 'data-topicbar-panel': 'board' },
    React.createElement('div', { className: 'tb-toolbar' },
      React.createElement('select', { className: 'tb-select', 'aria-label': t('topics.allPlatforms'), value: filters.platform, onChange: (e) => setFilters({ ...filters, platform: e.target.value }) }, React.createElement('option', { value: '' }, t('topics.allPlatforms')), platformOptions.map((x) => React.createElement('option', { key: x, value: x }, x))),
      React.createElement('select', { className: 'tb-select', 'aria-label': t('topics.allTags'), value: filters.tag, onChange: (e) => setFilters({ ...filters, tag: e.target.value }) }, React.createElement('option', { value: '' }, t('topics.allTags')), tagOptions.map((x) => React.createElement('option', { key: x, value: x }, x))),
      React.createElement('input', { className: 'tb-input', type: 'date', title: t('topics.dateFrom'), 'aria-label': t('topics.dateFrom'), value: filters.from, onChange: (e) => setFilters({ ...filters, from: e.target.value }) }),
      React.createElement('input', { className: 'tb-input', type: 'date', title: t('topics.dateTo'), 'aria-label': t('topics.dateTo'), value: filters.to, onChange: (e) => setFilters({ ...filters, to: e.target.value }) }),
      React.createElement('a', { className: 'tb-btn', href: '/topicbar/api/topics/export?format=json' }, t('topics.exportJson')),
      React.createElement('a', { className: 'tb-btn', href: '/topicbar/api/topics/export?format=md' }, t('topics.exportMarkdown')),
      React.createElement('a', { className: 'tb-btn', href: '/topicbar/api/topics/export?format=zip' }, t('topics.exportZip')),
      React.createElement('button', { className: 'tb-btn', type: 'button', disabled: busy, onClick: () => rescore(null) }, t('topics.board.recalcAll')),
    ),
    React.createElement('div', { className: 'tb-card' },
      React.createElement('div', { className: 'tb-muted' }, t('topics.new')),
      form.evidenceItem ? React.createElement('div', { className: 'tb-toolbar' },
        React.createElement('span', { className: 'tb-chip' }, '灵感证据：' + form.evidenceItem.title),
        React.createElement('button', { className: 'tb-btn', type: 'button', onClick: () => setForm((cur) => ({ ...cur, evidenceItem: null })) }, '移除证据'),
      ) : null,
      React.createElement('div', { className: 'tb-toolbar' },
        React.createElement('input', { className: 'tb-input tb-search-input', ref: titleRef, 'aria-label': t('topics.new'), placeholder: t('topics.newPlaceholder'), value: form.title, onChange: (e) => setForm({ ...form, title: e.target.value }), onKeyDown: (e) => { if (e.key === 'Enter') createTopic() } }),
        React.createElement('button', { className: 'tb-btn', disabled: busy, onClick: createTopic }, t('topics.new')),
        React.createElement('button', { className: 'tb-btn', disabled: busy, title: t('topics.generateHint'), onClick: generate }, t('topics.generate')),
      ),
      React.createElement('div', { className: 'tb-toolbar' },
        React.createElement('input', { className: 'tb-input', 'aria-label': t('topics.angle'), placeholder: t('topics.angle'), value: form.angle, onChange: (e) => setForm({ ...form, angle: e.target.value }) }),
        React.createElement('input', { className: 'tb-input', 'aria-label': t('topics.audience'), placeholder: t('topics.audience'), value: form.audience, onChange: (e) => setForm({ ...form, audience: e.target.value }) }),
        React.createElement('input', { className: 'tb-input', 'aria-label': t('topics.rationale'), placeholder: t('topics.rationale'), value: form.rationale, onChange: (e) => setForm({ ...form, rationale: e.target.value }) }),
      ),
      React.createElement('div', { className: 'tb-toolbar' },
        React.createElement('select', { className: 'tb-select', multiple: true, size: 4, 'aria-label': t('topics.selectEvidence'), value: form.materialIds, onChange: (e) => setForm({ ...form, materialIds: Array.from(e.target.selectedOptions).map((o) => o.value) }) },
          materials.map((m) => React.createElement('option', { key: m.id, value: m.id }, (m.title || m.id) + ' · ' + t('library.type.' + m.type)))),
        React.createElement('input', { className: 'tb-input', 'aria-label': t('topics.evidenceQuote'), placeholder: t('topics.evidenceQuote'), value: form.quote, onChange: (e) => setForm({ ...form, quote: e.target.value }) }),
      ),
    ),
    stat ? React.createElement('div', { className: 'tb-card tb-muted' }, t('topics.stats') + ' · ' + formatText(t('topics.total'), { n: stat.total || 0 }) + ' · ' + formatText(t('topics.evidenceCount'), { n: stat.evidence || 0 }) + ' · ' + formatText(t('topics.coverage'), { n: stat.coverage || 0 }) + ' · ' + STATUSES.map((s) => t('topics.status.' + s) + ' ' + (stat.byStatus?.[s] || 0)).join(' / ')) : null,
    actError ? React.createElement('div', { className: 'tb-error', role: 'alert' }, tbErrorText(t, actError)) : null,
    notice ? React.createElement('div', { className: 'tb-ok', role: 'status' }, notice) : null,
    state.loading ? React.createElement('div', { className: 'tb-muted' }, t('topics.loading'))
      : state.error ? React.createElement('div', { className: 'tb-error', role: 'alert' }, tbErrorText(t, state.error, 'topics.error'), React.createElement('button', { className: 'tb-btn', type: 'button', onClick: () => setReload((x) => x + 1) }, t('common.retry')))
      : !items.length ? React.createElement('div', { className: 'tb-card tb-empty' }, React.createElement('div', { className: 'tb-muted' }, t('topics.empty')), React.createElement('button', { className: 'tb-btn', type: 'button', onClick: () => { if (titleRef.current) titleRef.current.focus() } }, t('topics.new')))
      : React.createElement('div', { className: 'tb-board-wrap' }, React.createElement('div', { className: 'tb-board' }, STATUSES.map((status) => React.createElement('div', { className: 'tb-col', key: status },
          React.createElement('h3', null, t('topics.status.' + status) + ' · ' + items.filter((x) => x.status === status).length),
          items.filter((x) => x.status === status).map((topic) => React.createElement('div', { className: 'tb-topic', key: topic.id },
            React.createElement('div', { className: 'tb-topic-title' }, topic.title),
            React.createElement('div', { className: 'tb-topic-meta' }, t('topics.score') + ': ' + (topic.score?.total ?? topic.score?.score ?? '-') + ' · ' + formatText(t('topics.evidenceCount'), { n: topic.evidence?.length || 0 })),
            topic.score ? React.createElement('div', { className: 'tb-topic-meta' }, ['relevance', 'freshness', 'heat', 'competition'].map((k) => t('topics.dim.' + k) + ' ' + (topic.score[k] ?? '-')).join(' · ')) : null,
            (topic.origin && topic.origin !== 'general') || topic.usedAt || (topic.domains || []).length || topic.scoreVersion ? React.createElement('div', { className: 'tb-chip-row' },
              topic.origin && topic.origin !== 'general' ? React.createElement('span', { className: 'tb-chip' }, t('topics.board.origin') + ': ' + t('library.origin.' + topic.origin)) : null,
              topic.usedAt ? React.createElement('span', { className: 'tb-chip' }, t('topics.board.usedAt') + ': ' + tbFormatDate(topic.usedAt)) : null,
              (topic.domains || []).map((d) => React.createElement('span', { className: 'tb-chip', key: d.id || d.name }, t('topics.board.domainSource.' + d.source) + ': ' + (d.name || d.id))),
              topic.scoreVersion != null ? React.createElement('span', { className: 'tb-chip tb-muted' }, t('topics.board.version') + ' ' + topic.scoreVersion) : null,
            ) : null,
            (topic.reasons || []).length ? React.createElement('div', { className: 'tb-chip-row' }, (topic.reasons || []).map((r, i) => React.createElement('span', { className: 'tb-chip', key: (r?.type || 'r') + i }, (r?.type ? r.type + ': ' : '') + (r?.text || '')))) : null,
            topic.brief ? React.createElement('div', { className: 'tb-topic-meta' }, t('topics.board.briefSnapshot') + ': ' + [topic.brief.format || 'brief', topic.brief.length ? topic.brief.length + ' 字' : null, topic.brief.nextStep || null, topic.brief.platform || null].filter(Boolean).join(' · ')) : null,
            React.createElement('div', null,
              React.createElement('select', { className: 'tb-select', 'aria-label': t('topics.status'), value: topic.status, disabled: busy, onChange: (e) => move(topic, e.target.value) }, STATUSES.map((s) => React.createElement('option', { key: s, value: s }, t('topics.status.' + s)))),
              React.createElement('button', { className: 'tb-btn', type: 'button', 'aria-expanded': expanded === topic.id, onClick: () => toggleTopic(topic) }, t('topics.evidence')),
              React.createElement('button', { className: 'tb-btn', type: 'button', 'aria-expanded': explainOpen === topic.id, onClick: () => toggleExplain(topic) }, explainOpen === topic.id ? t('topics.board.hideExplain') : t('topics.board.explain')),
              React.createElement('button', { className: 'tb-btn', type: 'button', disabled: busy, onClick: () => rescore(topic) }, t('topics.board.recalc')),
              confirmDel === topic.id
                ? React.createElement('span', { className: 'tb-result-actions' },
                  React.createElement('span', { className: 'tb-muted' }, t('topics.board.deleteConfirm')),
                  React.createElement('button', { className: 'tb-btn tb-btn-danger', type: 'button', disabled: busy, onClick: () => deleteTopic(topic) }, t('topics.board.delete')),
                  React.createElement('button', { className: 'tb-btn', type: 'button', onClick: () => setConfirmDel(null) }, t('common.cancel')))
                : React.createElement('button', { className: 'tb-btn', type: 'button', disabled: busy, onClick: () => setConfirmDel(topic.id) }, t('topics.board.delete')),
            ),
            expanded === topic.id ? React.createElement('div', null,
              (topic.evidence || []).length ? topic.evidence.map((ev) => React.createElement('div', { className: 'tb-topic-evidence', key: ev.id || (ev.quote || '').slice(0, 20) }, (ev.title || ev.quote || t('topics.noEvidence')) + (ev.quote && ev.title ? ' · ' + ev.quote : ''))) : React.createElement('div', { className: 'tb-muted' }, t('topics.noEvidence')),
              React.createElement('div', { className: 'tb-toolbar' },
                React.createElement('select', { className: 'tb-select', value: evidenceDrafts[topic.id]?.materialId || '', onChange: (e) => setEvidenceDraft(topic.id, 'materialId', e.target.value) },
                  React.createElement('option', { value: '' }, t('topics.selectEvidence')),
                  materials.map((m) => React.createElement('option', { key: m.id, value: m.id }, m.title || m.id))),
                React.createElement('input', { className: 'tb-input', 'aria-label': t('topics.evidenceQuote'), placeholder: t('topics.evidenceQuote'), value: evidenceDrafts[topic.id]?.quote || '', onChange: (e) => setEvidenceDraft(topic.id, 'quote', e.target.value) }),
                React.createElement('button', { className: 'tb-btn', disabled: busy, onClick: () => addEvidence(topic) }, t('topics.addEvidence')),
              ),
              React.createElement('div', { className: 'tb-card' },
                React.createElement('input', { className: 'tb-input', 'aria-label': t('topics.edit'), placeholder: t('topics.edit'), value: drafts[topic.id]?.title || '', onChange: (e) => setDraft(topic.id, 'title', e.target.value) }),
                React.createElement('input', { className: 'tb-input', 'aria-label': t('topics.angle'), placeholder: t('topics.angle'), value: drafts[topic.id]?.angle || '', onChange: (e) => setDraft(topic.id, 'angle', e.target.value) }),
                React.createElement('input', { className: 'tb-input', 'aria-label': t('topics.audience'), placeholder: t('topics.audience'), value: drafts[topic.id]?.audience || '', onChange: (e) => setDraft(topic.id, 'audience', e.target.value) }),
                React.createElement('input', { className: 'tb-input', 'aria-label': t('topics.rationale'), placeholder: t('topics.rationale'), value: drafts[topic.id]?.rationale || '', onChange: (e) => setDraft(topic.id, 'rationale', e.target.value) }),
                React.createElement('input', { className: 'tb-input', 'aria-label': t('topics.keywords'), placeholder: t('topics.keywords'), value: drafts[topic.id]?.keywords || '', onChange: (e) => setDraft(topic.id, 'keywords', e.target.value) }),
                React.createElement('button', { className: 'tb-btn', disabled: busy, onClick: () => saveTopic(topic) }, t('topics.save')),
              ),
            ) : null,
            explainOpen === topic.id ? React.createElement('div', { className: 'tb-card tb-explain' },
              !explainMap[topic.id] ? React.createElement('div', { className: 'tb-muted' }, t('topics.board.explainLoading'))
                : explainMap[topic.id].error ? React.createElement('div', { className: 'tb-error', role: 'alert' }, t('topics.board.explainError') + ' ' + tbErrorText(t, explainMap[topic.id].error))
                : (() => {
                  const ex = explainMap[topic.id] || {}
                  const stored = ex.stored || ex.score || null
                  const fresh = ex.fresh || null
                  const stale = Boolean(ex.stale) || (stored && fresh && Number(stored.total ?? stored.score) !== Number(fresh.total ?? fresh.score))
                  return React.createElement('div', null,
                    React.createElement('div', { className: 'tb-topic-meta' },
                      t('topics.board.stored') + ': ' + (stored ? (stored.total ?? stored.score ?? '-') : '-') + ' · ' +
                      t('topics.board.fresh') + ': ' + (fresh ? (fresh.total ?? fresh.score ?? '-') : '-') + ' · ' +
                      (stale ? t('topics.board.stale') : (ex.version != null ? t('topics.board.version') + ' ' + ex.version : ''))),
                    fresh ? React.createElement('div', { className: 'tb-topic-meta' }, ['relevance', 'freshness', 'heat', 'competition'].map((k) => t('topics.dim.' + k) + ' ' + (fresh[k] ?? stored?.[k] ?? '-')).join(' · ')) : null,
                    (ex.reasons || stored?.reasons || []).length ? React.createElement('div', { className: 'tb-topic-meta' }, t('topics.board.reasons') + ': ' + (ex.reasons || stored?.reasons || []).map((r) => (r?.type ? r.type + ': ' : '') + (r?.text || '')).join('；')) : null,
                    ex.briefSnapshot || ex.brief ? React.createElement('div', { className: 'tb-topic-meta' }, t('topics.board.briefSnapshot') + ': ' + JSON.stringify(ex.briefSnapshot || ex.brief)) : null,
                  )
                })()) : null,
          )),
        )))),
  )
}

function SettingsPage(props) {
  const { t, refreshKey } = props
  const [state, setState] = React.useState({ loading: true, error: null, settings: null, diag: null, backups: null, accounts: null, events: null, caps: null, storageStats: null })
  const [draft, setDraft] = React.useState({ rateLimitProfile: 'standard', autoSync: false, disabledSources: [] })
  const [budgetInput, setBudgetInput] = React.useState('')
  const [notice, setNotice] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const fileRef = React.useRef(null)
  const actionRef = React.useRef(null)
  const mountedRef = React.useRef(true)
  const now = useTbNow(true)

  const loadAll = React.useCallback(async (signal) => {
    const [settings, diag, backups, accounts, events, caps, storageStats] = await Promise.all([
      tbApi('/settings', { signal }),
      tbApi('/diagnostics', { signal }),
      tbApi('/backups', { signal }).catch(() => null),
      tbApi('/accounts?role=my', { signal }).catch(() => ({ items: [] })),
      tbApi('/events?limit=20', { signal }).catch(() => ({ items: [] })),
      tbApi('/capabilities', { signal }).catch(() => null),
      tbApi('/settings/storage-stats', { signal }).catch(() => null),
    ])
    return { settings, diag, backups, accounts, events, caps, storageStats }
  }, [])

  React.useEffect(() => {
    let live = true
    mountedRef.current = true
    const controller = new AbortController()
    loadAll(controller.signal).then((d) => {
      if (!live) return
      setState({ loading: false, error: null, ...d })
      setDraft({
        rateLimitProfile: d.settings.rateLimitProfile || 'standard',
        autoSync: Boolean(d.settings.autoSync),
        disabledSources: Array.isArray(d.settings.disabledSources) ? d.settings.disabledSources : [],
      })
      setBudgetInput(String((d.settings.domainSearch && d.settings.domainSearch.dailyBudget) ?? 60))
    }).catch((e) => { if (live && e?.name !== 'AbortError') setState((s) => ({ ...s, loading: false, error: e })) })
    return () => {
      live = false
      mountedRef.current = false
      controller.abort()
      if (actionRef.current) actionRef.current.abort()
    }
  }, [loadAll, refreshKey])

  async function run(fn, { silent = false } = {}) {
    if (actionRef.current) actionRef.current.abort()
    const controller = new AbortController()
    actionRef.current = controller
    setBusy(true)
    setNotice('')
    setState((s) => ({ ...s, error: null }))
    try {
      const message = await fn(controller.signal)
      if (controller.signal.aborted || !mountedRef.current) return
      const d = await loadAll(controller.signal)
      if (controller.signal.aborted || !mountedRef.current) return
      setState({ loading: false, error: null, ...d })
      setDraft({
        rateLimitProfile: d.settings.rateLimitProfile || 'standard',
        autoSync: Boolean(d.settings.autoSync),
        disabledSources: Array.isArray(d.settings.disabledSources) ? d.settings.disabledSources : [],
      })
      setBudgetInput(String((d.settings.domainSearch && d.settings.domainSearch.dailyBudget) ?? 60))
      setNotice(silent ? '' : (message || t('settings.saved')))
    } catch (e) {
      if (e?.name === 'AbortError' || controller.signal.aborted || !mountedRef.current) return
      setState((s) => ({ ...s, error: e }))
    } finally {
      if (actionRef.current === controller) {
        actionRef.current = null
        if (mountedRef.current) setBusy(false)
      }
    }
  }

  const settings = state.settings || {}
  const d = state.diag
  const backups = (state.backups && state.backups.items) || []
  const accounts = (state.accounts && state.accounts.items) || []
  const disabled = draft.disabledSources
  const toggleSource = (id) => setDraft((x) => ({
    ...x,
    disabledSources: x.disabledSources.includes(id) ? x.disabledSources.filter((v) => v !== id) : [...x.disabledSources, id],
  }))
  const save = () => run(async (signal) => {
    await tbApi('/settings', {
      method: 'PUT',
      signal,
      body: { rateLimitProfile: draft.rateLimitProfile, autoSync: draft.autoSync, disabledSources: draft.disabledSources },
    })
    return t('settings.saved')
  })
  const saveBudget = () => run(async (signal) => {
    const raw = String(budgetInput).trim()
    const n = Number(raw)
    if (!/^\d+$/.test(raw) || !Number.isInteger(n) || n < 1 || n > 200) throw Object.assign(new Error(t('settings.domainBudgetInvalid')), { code: 'INVALID_INPUT' })
    await tbApi('/settings', { method: 'PUT', signal, body: { domainSearch: { dailyBudget: n } } })
    return t('settings.saved')
  })
  const cleanCache = () => {
    if (!window.confirm(t('settings.cleanupConfirm'))) return
    run(async (signal) => {
      const r = await tbApi('/settings/cleanup', { method: 'POST', body: { scope: 'cache', confirm: true }, signal })
      return t('settings.cleaned', { n: r.deleted ?? 0 })
    })
  }
  const cleanLogs = () => {
    if (!window.confirm(t('settings.cleanupLogsConfirm'))) return
    run(async (signal) => {
      const r = await tbApi('/settings/cleanup', { method: 'POST', body: { scope: 'logs', confirm: true }, signal })
      return t('settings.cleaned', { n: r.files ?? 0 })
    })
  }
  const backupNow = () => run(async (signal) => {
    const r = await tbApi('/backups', { method: 'POST', signal })
    return t('settings.backupCreated', { name: r.name })
  })
  const restore = (name) => {
    if (!window.confirm(t('settings.restoreConfirm', { name }))) return
    run(async (signal) => {
      const r = await tbApi('/backups/' + encodeURIComponent(name) + '/restore', { method: 'POST', body: { confirm: true }, signal })
      return t('settings.backupRestored', { name: r.name || name })
    })
  }
  const downloadAll = () => run(async (signal) => {
    const res = await fetch('/topicbar/api/export', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ scope: 'all', format: 'zip' }),
      signal,
    })
    if (!res.ok) {
      let j = null
      try { j = await res.json() } catch { j = null }
      const info = (j && j.error) || {}
      const err = new Error(info.message || ('HTTP ' + res.status))
      err.code = info.code || ('HTTP_' + res.status)
      throw err
    }
    const disposition = res.headers.get('content-disposition') || ''
    const match = /filename="?([^";]+)"?/i.exec(disposition)
    const filename = (match && match[1]) || 'topicbar-export.zip'
    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
    return filename
  })
  const importFile = (event) => {
    const file = event.target.files && event.target.files[0]
    event.target.value = ''
    if (!file) return
    if (!window.confirm(t('settings.importConfirm'))) return
    run(async (signal) => {
      const res = await fetch('/topicbar/api/import', {
        method: 'POST',
        credentials: 'same-origin',
        body: file,
        signal,
      })
      const j = await res.json().catch(() => null)
      if (!j || j.ok !== true) {
        const info = (j && j.error) || {}
        const err = new Error(info.message || ('HTTP ' + res.status))
        err.code = info.code || ('HTTP_' + res.status)
        throw err
      }
      return t('settings.savedAt')
    })
  }
  const logout = (account) => {
    if (!window.confirm(t('settings.logoutConfirm', { name: account.displayName || account.handle || account.platform }))) return
    run(async (signal) => {
      await tbApi('/account-sessions/' + encodeURIComponent(account.platform) + '/logout', { method: 'POST', signal })
      return t('settings.savedAt')
    })
  }
  const release = (c) => {
    if (!window.confirm(t('settings.releaseConfirm', { platform: c.platform }))) return
    run(async (signal) => {
      await tbApi('/cooldowns/' + encodeURIComponent(c.platform) + '/clear', { method: 'POST', body: { confirm: true }, signal })
      return t('settings.released')
    })
  }

  const sources = (d && d.sources) || []
  const failing = sources.filter((s) => s.errorCount > 0 || s.lastErrorAt).slice(0, 12)
  const runs = (d && d.recentRuns) || []
  const errors = (d && d.recentErrors) || []
  const events = (state.events && state.events.items) || []
  const cooldowns = (d && d.cooldowns) || []
  const logFiles = (d && d.logs && d.logs.files) || []
  const busyAttr = busy || state.loading
  const caps = state.caps || null
  const capSources = caps && Array.isArray(caps.sources) ? caps.sources : []
  const capGroups = []
  const capGroupIndex = new Map()
  for (const s of capSources) {
    const key = s.platform || 'other'
    if (!capGroupIndex.has(key)) { capGroupIndex.set(key, capGroups.length); capGroups.push({ platform: key, rows: [] }) }
    capGroups[capGroupIndex.get(key)].rows.push(s)
  }
  const capStatusLabels = ['ok', 'disabled', 'degraded', 'cooling', 'error']
  const renderCapSource = (s) => {
    const sid = s.sourceId || s.id || s.name
    const health = s.health || {}
    const rawStatus = s.status || (s.enabled === false ? 'disabled' : (health.errorCount > 0 ? 'degraded' : 'ok'))
    const status = capStatusLabels.includes(rawStatus) ? rawStatus : 'ok'
    const kind = s.kind || 'hot'
    const capKeys = s.capabilities && typeof s.capabilities === 'object' ? Object.keys(s.capabilities) : []
    const togglable = (s.enabled !== null && s.enabled !== undefined) || kind === 'hot' || kind === 'search' || kind === 'read'
    return React.createElement('div', { key: sid, className: 'tb-settings-source', 'data-source-id': sid },
      togglable
        ? React.createElement('input', { type: 'checkbox', 'aria-label': s.name || sid, checked: !disabled.includes(sid), disabled: busyAttr, onChange: () => toggleSource(sid) })
        : React.createElement('span', { className: 'tb-chip' }, t('settings.capabilities.kind.' + kind)),
      React.createElement('span', { className: 'tb-settings-grow' },
        React.createElement('strong', null, s.name || sid),
        React.createElement('span', { className: 'tb-muted' }, ' · ' + String(s.platform || '') + ' · ' + t('settings.capabilities.kind.' + kind) + (s.rateProfile ? ' · ' + s.rateProfile : '') + (s.auth ? ' · ' + t('settings.capabilities.auth.' + s.auth) : '')),
        React.createElement('span', { className: 'tb-muted', 'data-source-health': status }, ' · ' + t('settings.capabilities.status.' + status)),
        health.errorCount > 0 ? React.createElement('span', { className: 'tb-muted' }, ' · ' + t('settings.capabilities.errCount', { n: health.errorCount })) : null,
        health.errorCode ? React.createElement('span', { className: 'tb-muted' }, ' (' + health.errorCode + ')') : null,
        health.lastErrorAt ? React.createElement('span', { className: 'tb-muted' }, ' · ' + t('settings.capabilities.lastError', { time: tbFormatDate(health.lastErrorAt) })) : null,
        health.coolingUntil ? React.createElement('span', { className: 'tb-muted' }, ' · ' + t('settings.capabilities.coolingUntil', { time: tbFormatDate(health.coolingUntil) })) : null,
      ),
      capKeys.length ? React.createElement('span', { className: 'tb-chip-row' }, capKeys.map((k) => {
        const v = s.capabilities[k]
        const text = t('settings.capabilities.cap.' + k) + ':' + (typeof v === 'boolean' ? (v ? t('settings.capabilities.yes') : t('settings.capabilities.no')) : String(v ?? '—'))
        return React.createElement('span', { key: k, className: 'tb-chip', 'data-cap': k }, text)
      })) : null,
    )
  }

  return React.createElement('div', { 'data-topicbar-page': 'settings' },
    React.createElement('div', { className: 'tb-toolbar' },
      React.createElement('h2', { className: 'tb-page-title' }, t('settings.title')),
      React.createElement('button', { type: 'button', className: 'tb-btn', disabled: busyAttr, onClick: () => run(async () => '', { silent: true }) }, t('settings.refresh')),
    ),
    state.loading ? React.createElement('div', { className: 'tb-muted' }, t('settings.loading')) : null,
    state.error ? React.createElement('div', { className: 'tb-notice tb-error', role: 'alert' }, tbErrorText(t, state.error, 'settings.error'), React.createElement('button', { type: 'button', className: 'tb-btn', disabled: busyAttr, onClick: () => run(async () => '', { silent: true }) }, t('common.retry'))) : null,
    notice ? React.createElement('div', { className: 'tb-notice tb-ok', role: 'status' }, notice) : null,
    d ? React.createElement('div', { className: 'tb-card' },
      React.createElement('div', { className: 'tb-settings-section' },
        React.createElement('h3', null, t('settings.sectionStorage')),
        React.createElement('dl', { className: 'tb-kv' },
          React.createElement('dt', null, t('settings.dataDir')), React.createElement('dd', null, String(d.dataDir || '—')),
          React.createElement('dt', null, t('settings.dbSize')), React.createElement('dd', null, tbFormatBytes(d.db && d.db.sizeBytes)),
          React.createElement('dt', null, t('settings.files')), React.createElement('dd', null, tbFormatNumber(d.files && d.files.count)),
          React.createElement('dt', null, t('settings.schema')), React.createElement('dd', null, String((d.db && d.db.schemaVersion) || '—')),
          React.createElement('dt', null, t('settings.version')), React.createElement('dd', null, String(d.version || '—')),
          React.createElement('dt', null, t('settings.uptime')), React.createElement('dd', null, String(d.uptimeSec ?? '—')),
          React.createElement('dt', null, t('settings.retention')), React.createElement('dd', null, String(settings.retentionDays ?? 0)),
        ),
        React.createElement('div', { className: 'tb-muted' }, t('settings.retentionHint')),
        state.storageStats ? React.createElement('div', { className: 'tb-settings-sub', 'data-storage-stats': 'true' },
          React.createElement('div', { className: 'tb-section-title' }, t('settings.storageStatsTitle')),
          React.createElement('dl', { className: 'tb-kv' },
            React.createElement('dt', null, t('settings.storageStatsCache')),
            React.createElement('dd', null, state.storageStats.cache && state.storageStats.cache.status === 'ok'
              ? formatText(t('settings.storageStatsCacheValue'), { rows: state.storageStats.cache.rows ?? 0 })
              : t('settings.storageStatsUnavailable')),
            React.createElement('dt', null, t('settings.storageStatsLogs')),
            React.createElement('dd', null, tbFormatStorageDirValue(t, state.storageStats.logs)),
            React.createElement('dt', null, t('settings.storageStatsBackups')),
            React.createElement('dd', null, tbFormatStorageDirValue(t, state.storageStats.backups)),
            React.createElement('dt', null, t('settings.storageStatsBrowser')),
            React.createElement('dd', null, tbFormatStorageDirValue(t, state.storageStats.browserProfile)),
          ),
          React.createElement('div', { className: 'tb-muted' }, t('settings.storageStatsProtected')),
        ) : null,
        React.createElement('div', { className: 'tb-settings-actions' },
          React.createElement('button', { type: 'button', className: 'tb-btn', disabled: busyAttr, onClick: backupNow }, t('settings.backupCreate')),
          React.createElement('button', { type: 'button', className: 'tb-btn', disabled: busyAttr, onClick: downloadAll }, t('settings.exportAll')),
          React.createElement('button', { type: 'button', className: 'tb-btn', disabled: busyAttr, onClick: () => fileRef.current && fileRef.current.click() }, t('settings.import')),
          React.createElement('input', { ref: fileRef, type: 'file', accept: '.zip,application/zip', 'aria-label': t('settings.import'), style: { display: 'none' }, onChange: importFile }),
          React.createElement('button', { type: 'button', className: 'tb-btn', disabled: busyAttr, onClick: cleanCache }, t('settings.cleanupCache')),
          React.createElement('button', { type: 'button', className: 'tb-btn', disabled: busyAttr, onClick: cleanLogs }, t('settings.cleanupLogs')),
        ),
        React.createElement('div', { className: 'tb-muted' }, t('settings.importHint')),
        React.createElement('div', { className: 'tb-settings-actions' },
          React.createElement('span', { className: 'tb-muted' }, t('settings.backups')),
          React.createElement('span', { className: 'tb-muted' }, String(backups.length)),
        ),
        backups.length === 0 ? React.createElement('div', { className: 'tb-muted' }, t('settings.backupEmpty')) : React.createElement('div', { className: 'tb-settings-list' },
          backups.map((b) => React.createElement('div', { key: b.name, className: 'tb-settings-item' },
            React.createElement('span', { className: 'tb-settings-grow' }, b.name),
            React.createElement('span', { className: 'tb-muted' }, b.kind + ' · ' + tbFormatBytes(b.sizeBytes) + ' · ' + tbFormatDate(b.createdAt)),
            React.createElement('button', { type: 'button', className: 'tb-btn', disabled: busyAttr, onClick: () => restore(b.name) }, t('settings.backupRestore')),
          )),
        ),
      ),
      React.createElement('div', { className: 'tb-settings-section' },
        React.createElement('h3', null, t('settings.sectionCollect')),
        React.createElement('div', { className: 'tb-settings-grid' },
          React.createElement('label', { className: 'tb-settings-row' },
            React.createElement('span', null, t('settings.refreshInterval')),
            React.createElement('input', { className: 'tb-input', type: 'number', readOnly: true, value: String(settings.refreshIntervalMin ?? '—') }),
          ),
          React.createElement('label', { className: 'tb-settings-row' },
            React.createElement('span', null, t('settings.maxConcurrency')),
            React.createElement('input', { className: 'tb-input', type: 'number', readOnly: true, value: String(settings.maxConcurrency ?? '—') }),
          ),
          React.createElement('label', { className: 'tb-settings-row' },
            React.createElement('span', null, t('settings.rateLimit')),
            React.createElement('select', { className: 'tb-select', value: draft.rateLimitProfile, onChange: (e) => setDraft((x) => ({ ...x, rateLimitProfile: e.target.value })) },
              React.createElement('option', { value: 'conservative' }, t('settings.rate.conservative')),
              React.createElement('option', { value: 'standard' }, t('settings.rate.standard')),
              React.createElement('option', { value: 'loose' }, t('settings.rate.loose')),
            ),
          ),
        ),
        React.createElement('div', { className: 'tb-section-title' }, t('settings.capabilities.title')),
        React.createElement('div', { className: 'tb-muted' }, t('settings.sourcesHint')),
        caps ? (
          capGroups.length ? React.createElement('div', { className: 'tb-settings-source-list', 'data-capabilities': 'true' },
            capGroups.map((g) => React.createElement('div', { key: g.platform, className: 'tb-cap-group' },
              React.createElement('div', { className: 'tb-muted' }, g.platform),
              g.rows.map(renderCapSource),
            )),
          ) : React.createElement('div', { className: 'tb-muted' }, t('settings.capabilities.empty'))
        ) : React.createElement('div', { className: 'tb-muted' }, state.loading ? t('settings.capabilities.loading') : t('settings.capabilities.error')),
        caps && Array.isArray(caps.platforms) && caps.platforms.length ? React.createElement('div', null,
          React.createElement('div', { className: 'tb-section-title' }, t('settings.capabilities.platforms')),
          React.createElement('div', { className: 'tb-run-table-wrap' },
            React.createElement('table', { className: 'tb-run-table', 'data-capability-matrix': 'true' },
              React.createElement('thead', null, React.createElement('tr', null,
                React.createElement('th', null, t('settings.capabilities.platform')),
                ['hot', 'search', 'read', 'account', 'benchmark'].map((k) => React.createElement('th', { key: k }, t('settings.capabilities.cap.' + k))),
              )),
              React.createElement('tbody', null, caps.platforms.map((p) => React.createElement('tr', { key: p.platform || p.id },
                React.createElement('td', null, p.name || p.platform || p.id),
                ['hot', 'search', 'read', 'account', 'benchmark'].map((k) => {
                  const has = p[k] !== undefined ? Boolean(p[k]) : (Array.isArray(p.kinds) && p.kinds.includes(k))
                  return React.createElement('td', { key: k, 'data-kind': k }, has ? t('settings.capabilities.yes') : t('settings.capabilities.no'))
                }),
              ))),
            ),
          ),
        ) : null,
        React.createElement('div', { className: 'tb-section-title' }, t('settings.domainBudget')),
        React.createElement('div', { className: 'tb-muted' }, t('settings.domainBudgetHint')),
        React.createElement('div', { className: 'tb-settings-actions' },
          React.createElement('input', { className: 'tb-input', type: 'number', min: '1', max: '200', step: '1', 'aria-label': t('settings.domainBudget'), value: budgetInput, disabled: busyAttr, onChange: (e) => setBudgetInput(e.target.value) }),
          React.createElement('button', { type: 'button', className: 'tb-btn', disabled: busyAttr, onClick: saveBudget }, t('settings.domainBudgetSave')),
        ),
        React.createElement('div', { className: 'tb-settings-actions' },
          React.createElement('button', { type: 'button', className: 'tb-btn', disabled: busyAttr, onClick: save }, t('settings.save')),
        ),
      ),
      React.createElement('div', { className: 'tb-settings-section' },
        React.createElement('h3', null, t('settings.sectionAccount')),
        React.createElement('label', { className: 'tb-settings-row' },
          React.createElement('span', null, t('settings.autoSync')),
          React.createElement('input', { type: 'checkbox', checked: draft.autoSync, onChange: (e) => setDraft((x) => ({ ...x, autoSync: e.target.checked })) }),
        ),
        React.createElement('div', { className: 'tb-muted' }, t('settings.accountPool')),
        React.createElement('div', { className: 'tb-section-title' }, t('settings.myAccounts')),
        accounts.length === 0 ? React.createElement('div', { className: 'tb-muted' }, t('settings.noAccounts')) : React.createElement('div', { className: 'tb-settings-list' },
          accounts.map((a) => React.createElement('div', { key: a.id, className: 'tb-settings-item' },
            React.createElement('span', { className: 'tb-settings-grow' }, (a.displayName || a.handle || a.id) + ' · ' + a.platform + ' · ' + a.loginState),
            React.createElement('button', { type: 'button', className: 'tb-btn', disabled: busyAttr, onClick: () => logout(a) }, t('settings.logout')),
          )),
        ),
        React.createElement('div', { className: 'tb-settings-actions' },
          React.createElement('button', { type: 'button', className: 'tb-btn', disabled: busyAttr, onClick: save }, t('settings.save')),
        ),
      ),
      React.createElement('div', { className: 'tb-settings-section' },
        React.createElement('h3', null, t('settings.sectionUi')),
        React.createElement('div', { className: 'tb-muted' }, t('settings.theme')),
        React.createElement('div', { className: 'tb-muted' }, t('settings.language', { lang: t('settings.langZh') })),
      ),
      React.createElement('div', { className: 'tb-settings-section' },
        React.createElement('h3', null, t('settings.sectionDiagnostics')),
        React.createElement('dl', { className: 'tb-kv' },
          React.createElement('dt', null, t('settings.sourceHealth')),
          React.createElement('dd', null, tbFormatNumber(d.sourceHealth && d.sourceHealth.enabled) + ' / ' + tbFormatNumber(d.sourceHealth && d.sourceHealth.total) + ' · ' + t('settings.failingSources') + ' ' + tbFormatNumber(d.sourceHealth && d.sourceHealth.failing)),
          React.createElement('dt', null, t('settings.db')),
          React.createElement('dd', { className: 'tb-ok' }, String(d.db && d.db.ok)),
          React.createElement('dt', null, t('settings.fts')),
          React.createElement('dd', null, String(d.fts && d.fts.available)),
          React.createElement('dt', null, t('settings.node')),
          React.createElement('dd', null, String(d.node || '—')),
        ),
        cooldowns.length === 0 ? React.createElement('div', { className: 'tb-muted' }, t('settings.cooldownNone')) : React.createElement('div', { className: 'tb-settings-list' },
          cooldowns.map((c) => {
            const remaining = tbCooldownText(c.until, now)
            return React.createElement('div', { key: c.platform, className: 'tb-settings-item' },
              React.createElement('span', { className: 'tb-settings-grow' }, c.platform + ' · ' + t('settings.cooldowns') + (remaining ? ' · ' + remaining : '')),
              React.createElement('button', { type: 'button', className: 'tb-btn', disabled: busyAttr, onClick: () => release(c) }, t('settings.release')),
            )
          }),
        ),
        React.createElement('div', { className: 'tb-section-title' }, t('settings.sourceHealth')),
        failing.length === 0 ? React.createElement('div', { className: 'tb-muted' }, t('settings.errorLogNone')) : React.createElement('div', { className: 'tb-settings-list' },
          failing.map((s) => React.createElement('div', { key: s.id, className: 'tb-settings-item' },
            React.createElement('span', { className: 'tb-settings-grow' }, s.name + ' · ' + s.platform),
            React.createElement('span', { className: 'tb-muted' }, t('settings.failingSources') + ' ' + String(s.errorCount) + ' · ' + tbFormatDate(s.lastErrorAt)),
          )),
        ),
        React.createElement('div', { className: 'tb-section-title' }, t('settings.recentRuns')),
        runs.length === 0 ? React.createElement('div', { className: 'tb-muted' }, t('settings.noRuns')) : React.createElement('div', { className: 'tb-run-table-wrap' },
          React.createElement('table', { className: 'tb-run-table' },
            React.createElement('thead', null, React.createElement('tr', null,
              React.createElement('th', null, t('settings.runSource')),
              React.createElement('th', null, t('settings.runStatus')),
              React.createElement('th', null, t('settings.runCount')),
              React.createElement('th', null, t('settings.runTime')),
            )),
            React.createElement('tbody', null, runs.slice(0, 12).map((r) => React.createElement('tr', { key: r.id },
              React.createElement('td', null, r.sourceId),
              React.createElement('td', null, r.status + (r.errorCode ? ' · ' + r.errorCode : '')),
              React.createElement('td', null, String(r.itemsCount)),
              React.createElement('td', null, tbFormatDate(r.startedAt)),
            ))),
          ),
        ),
        React.createElement('div', { className: 'tb-section-title' }, t('settings.recentErrors')),
        errors.length === 0 ? React.createElement('div', { className: 'tb-muted' }, t('settings.errorLogNone')) : React.createElement('div', { className: 'tb-settings-list' },
          errors.map((r) => React.createElement('div', { key: r.id, className: 'tb-settings-item' },
            React.createElement('span', { className: 'tb-settings-grow' }, r.sourceId + ' · ' + (r.errorCode || '') + ' · ' + (r.errorMessage || '')),
            React.createElement('span', { className: 'tb-muted' }, tbFormatDate(r.startedAt)),
          )),
        ),
        React.createElement('div', { className: 'tb-section-title' }, t('settings.logFiles')),
        logFiles.length === 0 ? React.createElement('div', { className: 'tb-muted' }, '—') : React.createElement('div', { className: 'tb-muted' },
          logFiles.map((f) => f.name + ' (' + tbFormatBytes(f.sizeBytes) + ')').join(' · '),
        ),
        React.createElement('div', { className: 'tb-section-title' }, t('settings.logs')),
        React.createElement('pre', { className: 'tb-log' }, String((d.logs && d.logs.recent) || '—')),
        React.createElement('div', { className: 'tb-section-title' }, t('settings.events')),
        events.length === 0 ? React.createElement('div', { className: 'tb-muted' }, t('settings.noEvents')) : React.createElement('div', { className: 'tb-settings-list' },
          events.slice(0, 12).map((ev) => React.createElement('div', { key: ev.id, className: 'tb-settings-item' },
            React.createElement('span', { className: 'tb-settings-grow' }, [ev.type, ev.entityType, ev.entityId].filter(Boolean).join(' · ')),
            React.createElement('span', { className: 'tb-muted' }, tbFormatDate(ev.createdAt)),
          )),
        ),
      ),
    ) : null,
  )
}


// ===== v7 discover panel =====
// ---- v7 发现：领域 / 热榜 / 搜索 / 信号 ----
function tbEl(type, props) {
  const children = Array.prototype.slice.call(arguments, 2)
  if (children.length === 0) return React.createElement(type, props)
  if (children.length === 1) return React.createElement(type, props, children[0])
  return React.createElement(type, props, ...children)
}

function tbMarkDomainHit(domainId, itemId, state, note) {
  const body = { domainId, itemId, state }
  if (note !== undefined && note !== null) body.note = note
  return tbApi('/domains/hits', { method: 'POST', body }).catch((err) => {
    const fallbackCodes = ['NOT_FOUND', 'METHOD_NOT_ALLOWED', 'HTTP_404', 'HTTP_405', 'HTTP_400']
    if (err && err.code && !fallbackCodes.includes(err.code)) throw err
    const legacy = { subscriptionId: domainId, itemId, state }
    if (note !== undefined && note !== null) legacy.note = note
    return tbApi('/subscriptions/hits', { method: 'POST', body: legacy })
  })
}

function tbDomainStatusLabel(t, status) {
  const s = String(status || '').toLowerCase()
  if (!s) return t('domains.status.never')
  if (s === 'cooling' || s === 'cooldown') return t('domains.status.cooling')
  if (s === 'error' || s === 'failed' || s === 'fail') return t('domains.status.error')
  if (s === 'ok' || s === 'success' || s === 'done' || s === 'searched' || s === 'matched') return t('domains.status.ok')
  return s
}

function tbDomainStateLabel(t, state) {
  if (state === 'saved') return t('domains.state.favorite')
  if (state === 'dismissed') return t('domains.state.ignored')
  if (state === 'read') return t('domains.state.read')
  return t('domains.state.unread')
}

function tbRefreshedCount(res) {
  if (!res || typeof res !== 'object') return 0
  if (Array.isArray(res.searched)) return res.searched.reduce((a, x) => a + Number(x && (x.matched ?? x.added) || 0), 0)
  if (typeof res.matched === 'number') return res.matched
  if (typeof res.added === 'number') return res.added
  return 0
}

function DomainFeedList(props) {
  const { t, domainId, state, refreshKey, onMarked, onError } = props
  const [items, setItems] = React.useState([])
  const [total, setTotal] = React.useState(0)
  const [hasMore, setHasMore] = React.useState(false)
  const [loading, setLoading] = React.useState(true)
  const [moreLoading, setMoreLoading] = React.useState(false)
  const [error, setError] = React.useState(null)
  const [busyKey, setBusyKey] = React.useState('')
  const [tick, setTick] = React.useState(0)
  const gate = React.useRef(null)
  if (!gate.current) gate.current = tbCreateRequestGate()

  React.useEffect(() => {
    const request = gate.current.begin()
    setLoading(true)
    setError(null)
    const qs = new URLSearchParams({ limit: '30', offset: '0' })
    if (domainId) qs.set('domainId', domainId)
    if (state && state !== 'all') qs.set('state', state)
    tbApi('/domains/feed?' + qs.toString(), { signal: request.signal })
      .then((res) => {
        if (!request.isCurrent()) return
        setItems(Array.isArray(res && res.items) ? res.items : [])
        setTotal(Number(res && res.total != null ? res.total : 0))
        setHasMore(Boolean(res && res.hasMore))
      })
      .catch((err) => { if (request.isCurrent() && err && err.name !== 'AbortError') setError(err) })
      .finally(() => { if (request.isCurrent()) setLoading(false) })
    return () => { gate.current.cancel() }
  }, [domainId, state, refreshKey, tick])

  async function loadMore() {
    setMoreLoading(true)
    try {
      const qs = new URLSearchParams({ limit: '30', offset: String(items.length) })
      if (domainId) qs.set('domainId', domainId)
      if (state && state !== 'all') qs.set('state', state)
      const res = await tbApi('/domains/feed?' + qs.toString())
      const next = Array.isArray(res && res.items) ? res.items : []
      setItems((prev) => prev.concat(next.filter((n) => !prev.some((p) => p.itemId === n.itemId && p.domainId === n.domainId))))
      setHasMore(Boolean(res && res.hasMore))
    } catch (err) { if (onError) onError(err); setError(err) } finally { setMoreLoading(false) }
  }

  async function mark(item, nextState) {
    const key = String(item.domainId || domainId || '') + ':' + item.itemId
    setBusyKey(key + ':' + nextState)
    try {
      const res = await tbMarkDomainHit(item.domainId || domainId, item.itemId, nextState)
      if (onMarked) onMarked(res, item, nextState)
      setTick((x) => x + 1)
    } catch (err) {
      if (onError) onError(err)
      setError(err)
    } finally { setBusyKey('') }
  }

  if (loading) return tbEl('div', { className: 'tb-muted', role: 'status', 'data-topicbar-feed': 'loading' }, t('domains.feedLoading'))
  if (error) {
    return tbEl('div', { className: 'tb-notice tb-error', role: 'alert', 'data-topicbar-feed': 'error' },
      tbEl('div', null, tbErrorText(t, error, 'domains.feedError')),
      tbEl('button', { className: 'tb-btn', type: 'button', onClick: () => setTick((x) => x + 1) }, t('domains.retry')))
  }
  if (!items.length) return tbEl('div', { className: 'tb-muted', 'data-topicbar-feed': 'empty' }, t('domains.feedEmpty'))
  return tbEl('div', { 'data-topicbar-feed': 'list' },
    tbEl('div', { className: 'tb-list' }, items.map((it) => {
      const key = String(it.domainId || '') + ':' + it.itemId
      const st = it.state || 'unread'
      return tbEl('div', { className: 'tb-card', key, 'data-feed-item': it.itemId, 'data-state': st },
        tbEl('div', { className: 'tb-item-head' },
          it.platform ? tbEl('span', { className: 'tb-badge' }, it.platform) : null,
          tbEl('a', { className: 'tb-item-title', href: it.url || it.canonicalUrl || '#', target: '_blank', rel: 'noreferrer' }, it.title || '(untitled)'),
          tbEl('span', { className: 'tb-chip' }, tbDomainStateLabel(t, st))),
        tbEl('div', { className: 'tb-item-meta' },
          it.domainName ? tbEl('span', { className: 'tb-chip' }, it.domainName) : null,
          it.authorName ? tbEl('span', null, it.authorName) : null,
          it.publishedAt || it.fetchedAt ? tbEl('span', null, tbFormatDate(it.publishedAt || it.fetchedAt)) : null,
          ...((Array.isArray(it.matchedTerms) ? it.matchedTerms : []).slice(0, 6).map((mt, i) => tbEl('span', { className: 'tb-lib-tag', key: 'mt' + i }, mt)))),
        it.summary ? tbEl('div', { className: 'tb-item-summary' }, String(it.summary).slice(0, 180)) : null,
        tbEl('div', { className: 'tb-result-actions' },
          st !== 'read' && st !== 'saved'
            ? tbEl('button', { className: 'tb-btn', type: 'button', disabled: Boolean(busyKey), onClick: () => mark(it, 'read') }, t('domains.mark.read'))
            : null,
          st !== 'saved'
            ? tbEl('button', { className: 'tb-btn', type: 'button', disabled: Boolean(busyKey), onClick: () => mark(it, 'saved') }, t('domains.mark.favorite'))
            : null,
          st !== 'dismissed'
            ? tbEl('button', { className: 'tb-btn', type: 'button', disabled: Boolean(busyKey), onClick: () => mark(it, 'dismissed') }, t('domains.mark.ignore'))
            : null),
      )
    })),
    hasMore ? tbEl('div', { className: 'tb-toolbar', style: { justifyContent: 'center' } },
      tbEl('button', { className: 'tb-btn', type: 'button', disabled: moreLoading, onClick: loadMore },
        t('domains.loadMore') + ' (' + items.length + ' / ' + tbFormatNumber(total) + ')')) : null,
  )
}

function DomainForm(props) {
  const { t, initial, templates, busy, onSubmit, onCancel } = props
  const [draft, setDraft] = React.useState(() => ({
    name: initial && initial.name || '',
    rule: initial && initial.rule || '',
    platforms: initial && Array.isArray(initial.platforms) ? initial.platforms.join(', ') : '',
    enabled: initial ? initial.enabled !== false : true,
    autoSearch: Boolean(initial && initial.autoSearch),
  }))
  const set = (k, v) => setDraft((d) => Object.assign({}, d, { [k]: v }))
  function applyTemplate(idx) {
    const tpl = idx === '' ? null : templates[Number(idx)]
    if (!tpl) return
    const plats = Array.isArray(tpl.platforms) ? tpl.platforms.join(', ') : String(tpl.platforms || '')
    setDraft((d) => Object.assign({}, d, {
      name: d.name || tpl.name || '',
      rule: tpl.rule || tpl.name || '',
      platforms: plats,
    }))
  }
  function submit(e) {
    if (e && e.preventDefault) e.preventDefault()
    const platforms = String(draft.platforms || '').split(/[,，\s]+/).map((x) => x.trim()).filter(Boolean)
    onSubmit({
      name: String(draft.name || '').trim(),
      rule: String(draft.rule || '').trim(),
      platforms,
      enabled: Boolean(draft.enabled),
      autoSearch: Boolean(draft.autoSearch),
    })
  }
  return tbEl('form', { className: 'tb-card', 'data-topicbar-domain-form': initial && initial.id ? 'edit' : 'create', onSubmit: submit },
    tbEl('strong', null, initial && initial.id ? t('domains.editTitle') : t('domains.createTitle')),
    templates && templates.length ? tbEl('div', { className: 'tb-toolbar' },
      tbEl('label', null, t('domains.templatesTitle') + ' ',
        tbEl('select', { className: 'tb-select', 'aria-label': t('domains.templatesTitle'), defaultValue: '', onChange: (e) => applyTemplate(e.target.value) },
          tbEl('option', { value: '' }, '—'),
          templates.map((tpl, i) => tbEl('option', { key: tpl.name || i, value: String(i) }, tpl.name || tpl.rule || ('#' + (i + 1))))))) : null,
    tbEl('div', { className: 'tb-toolbar' },
      tbEl('input', { className: 'tb-input', 'aria-label': t('domains.name'), placeholder: t('domains.namePh'), value: draft.name, onChange: (e) => set('name', e.target.value) }),
      tbEl('input', { className: 'tb-input tb-search-input', 'aria-label': t('domains.rule'), placeholder: t('domains.rulePh'), value: draft.rule, onChange: (e) => set('rule', e.target.value) }),
      tbEl('input', { className: 'tb-input', 'aria-label': t('domains.platforms'), placeholder: t('domains.platformsPh'), value: draft.platforms, onChange: (e) => set('platforms', e.target.value) }),
    ),
    tbEl('div', { className: 'tb-toolbar' },
      tbEl('label', null, tbEl('input', { type: 'checkbox', checked: draft.enabled, onChange: (e) => set('enabled', e.target.checked) }), ' ' + t('domains.enabled')),
      tbEl('label', null, tbEl('input', { type: 'checkbox', checked: draft.autoSearch, onChange: (e) => set('autoSearch', e.target.checked) }), ' ' + t('domains.autoSearch')),
      tbEl('button', { className: 'tb-btn', type: 'submit', disabled: Boolean(busy) }, busy ? t('domains.saving') : (initial && initial.id ? t('domains.save') : t('domains.create'))),
      tbEl('button', { className: 'tb-btn', type: 'button', disabled: Boolean(busy), onClick: onCancel }, t('domains.cancel')),
    ),
  )
}

function DomainsPanel(props) {
  const { t, refreshKey, offline, onUnreadChange, onDataChanged, onOpenAccounts } = props
  const [state, setState] = React.useState({ loading: true, error: null, items: [] })
  const [unreadTotal, setUnreadTotal] = React.useState(null)
  const [templates, setTemplates] = React.useState([])
  const [form, setForm] = React.useState(null)
  const [busy, setBusy] = React.useState('')
  const [notice, setNotice] = React.useState('')
  const [actError, setActError] = React.useState(null)
  const [confirmId, setConfirmId] = React.useState('')
  const [tick, setTick] = React.useState(0)
  const [feedDomain, setFeedDomain] = React.useState('')
  const [feedState, setFeedState] = React.useState('unread')
  const gate = React.useRef(null)
  if (!gate.current) gate.current = tbCreateRequestGate()

  React.useEffect(() => {
    const request = gate.current.begin()
    setState((s) => ({ loading: true, error: null, items: s.items || [] }))
    Promise.all([
      tbApi('/domains', { signal: request.signal }),
      tbApi('/domains/unread', { signal: request.signal }).catch(() => null),
    ])
      .then(([res, unread]) => {
        if (!request.isCurrent()) return
        const items = tbListOf(res, ['items', 'domains'])
        const summed = items.reduce((a, d) => a + Number(d.unreadCount || 0), 0)
        const serverTotal = unread && Number(unread.unreadTotal ?? unread.total ?? unread.count)
        const total = Number.isFinite(serverTotal) ? serverTotal : summed
        setUnreadTotal(total)
        setState({ loading: false, error: null, items })
        if (onUnreadChange) onUnreadChange(total)
      })
      .catch((err) => { if (request.isCurrent() && err && err.name !== 'AbortError') setState({ loading: false, error: err, items: [] }) })
    return () => { gate.current.cancel() }
  }, [refreshKey, tick])

  React.useEffect(() => {
    let alive = true
    tbApi('/domains/templates')
      .then((res) => { if (alive) setTemplates(tbExtractTemplates(res)) })
      .catch(() => {
        tbApi('/profile').then((res) => { if (alive) setTemplates(tbExtractTemplates(res)) }).catch(() => {})
      })
    return () => { alive = false }
  }, [])

  function reload() {
    setTick((x) => x + 1)
    if (onDataChanged) onDataChanged()
  }

  async function submitForm(payload) {
    const editing = form && form.id
    if (!payload.rule) { setActError({ code: 'INVALID_INPUT', message: t('domains.rule') }); return }
    setBusy(editing ? 'save' : 'create')
    setActError(null)
    setNotice('')
    try {
      if (editing) await tbApi('/domains/' + encodeURIComponent(form.id), { method: 'PATCH', body: payload })
      else await tbApi('/domains', { method: 'POST', body: payload })
      setForm(null)
      setNotice(editing ? t('domains.saved') : t('domains.created'))
      reload()
    } catch (err) { setActError(err) } finally { setBusy('') }
  }

  async function removeDomain(d) {
    setBusy('remove:' + d.id)
    setActError(null)
    setNotice('')
    try {
      await tbApi('/domains/' + encodeURIComponent(d.id), { method: 'DELETE' })
      setConfirmId('')
      setNotice(t('domains.removed'))
      if (feedDomain === d.id) setFeedDomain('')
      reload()
    } catch (err) { setActError(err) } finally { setBusy('') }
  }

  async function refreshDomain(d) {
    if (offline) { setActError({ code: 'OFFLINE', message: '' }); return }
    setBusy('refresh:' + d.id)
    setActError(null)
    setNotice('')
    try {
      const res = await tbApi('/domains/' + encodeURIComponent(d.id) + '/refresh', { method: 'POST', body: {} })
      setNotice(formatText(t('domains.refreshResult'), { n: tbRefreshedCount(res) }))
      reload()
    } catch (err) { setActError(err) } finally { setBusy('') }
  }

  async function backfillDomain(d) {
    setBusy('backfill:' + d.id)
    setActError(null)
    setNotice('')
    try {
      const res = await tbApi('/domains/' + encodeURIComponent(d.id) + '/backfill', { method: 'POST', body: { limit: 500 } })
      setNotice(formatText(t('domains.backfillResult'), { scanned: res && res.scanned != null ? res.scanned : 0, matched: res && res.matched != null ? res.matched : 0 }))
      reload()
    } catch (err) { setActError(err) } finally { setBusy('') }
  }

  function onMarked(res, item, nextState) {
    if (nextState === 'saved') {
      if (res && res.materialId) setNotice(formatText(t('domains.favorited'), { id: res.materialId }))
      else setNotice(t('domains.favoritedNoId'))
    } else {
      setNotice(t('domains.mark.done'))
    }
    const unread = res && typeof res.unreadTotal === 'number' ? res.unreadTotal : null
    if (unread !== null && onUnreadChange) {
      setState((s) => ({ loading: s.loading, error: s.error, items: s.items.map((d) => (d.id === (item.domainId || feedDomain) ? Object.assign({}, d, { unreadCount: unread }) : d)) }))
    }
    if (onDataChanged) onDataChanged()
  }

  const domains = state.items || []
  const filterOptions = [['unread', t('domains.filter.unread')], ['read', t('domains.filter.read')], ['saved', t('domains.filter.favorite')], ['dismissed', t('domains.filter.ignored')], ['all', t('domains.filter.all')]]

  return tbEl('div', { 'data-topicbar-panel': 'domains' },
    tbEl('div', { className: 'tb-toolbar' },
      tbEl('button', { className: 'tb-btn', type: 'button', 'data-topicbar-action': 'new-domain', onClick: () => { setActError(null); setNotice(''); setForm(form ? null : {}) } }, t('domains.createTitle')),
      tbEl('span', { className: 'tb-muted' }, t('domains.subtitle')),
    ),
    form !== null ? tbEl(DomainForm, { t, key: (form && form.id) || 'new', initial: form, templates, busy, onSubmit: submitForm, onCancel: () => { setForm(null); setActError(null) } }) : null,
    actError ? tbEl('div', { className: 'tb-notice tb-error', role: 'alert' }, tbErrorText(t, actError)) : null,
    notice ? tbEl('div', { className: 'tb-notice tb-ok', role: 'status' }, notice) : null,
    state.loading && !domains.length ? tbEl('div', { className: 'tb-muted', role: 'status' }, t('domains.loading')) : null,
    state.error ? tbEl('div', { className: 'tb-notice tb-error', role: 'alert' },
      tbEl('div', null, tbErrorText(t, state.error, 'domains.error')),
      tbEl('button', { className: 'tb-btn', type: 'button', onClick: () => setTick((x) => x + 1) }, t('domains.retry'))) : null,
    !state.loading && !state.error && !domains.length ? tbEl('div', { className: 'tb-card tb-muted' }, t('domains.empty')) : null,
    !state.loading && !state.error ? tbEl('div', { className: 'tb-muted', 'data-topicbar-unread': String(unreadTotal ?? 0) }, formatText(t('domains.unreadTotal'), { n: unreadTotal ?? 0 })) : null,
    domains.length ? tbEl('div', { className: 'tb-list', 'data-topicbar-domains': 'list' }, domains.map((d) => {
      const key = String(d.id)
      return tbEl('div', { className: 'tb-card tb-domain-card', key, 'data-domain-id': d.id, 'data-topicbar-domain': d.id },
        tbEl('div', { className: 'tb-item-head' },
          tbEl('strong', { className: 'tb-item-title' }, d.name || d.rule || key),
          tbEl('span', { className: 'tb-chip', 'data-domain-enabled': String(d.enabled !== false) }, d.enabled !== false ? t('domains.enabled') : t('domains.enabledOff')),
          d.autoSearch ? tbEl('span', { className: 'tb-chip', 'data-domain-auto': '1' }, t('domains.autoSearch')) : null,
          tbEl('span', { className: 'tb-chip', 'data-domain-unread': String(d.unreadCount || 0) }, formatText(t('domains.unread'), { n: d.unreadCount || 0 })),
          tbEl('span', { className: 'tb-chip' }, formatText(t('domains.totalHits'), { n: d.totalHits || 0 })),
        ),
        tbEl('div', { className: 'tb-muted', style: { marginTop: '2px' } }, (d.name && d.rule) ? d.rule : ''),
        tbEl('div', { className: 'tb-item-meta' },
          ...(Array.isArray(d.platforms) ? d.platforms : []).map((p) => tbEl('span', { className: 'tb-chip', key: 'p' + p }, tbPlatformName(t, p))),
          tbEl('span', null, t('domains.lastSearchedAt') + ': ' + (d.lastSearchedAt ? tbFormatDate(d.lastSearchedAt) : t('domains.neverSearched'))),
          d.lastAttemptAt ? tbEl('span', null, t('domains.lastAttemptAt') + ': ' + tbFormatDate(d.lastAttemptAt)) : null,
          tbEl('span', null, t('domains.lastSearchStatus') + ': ' + tbDomainStatusLabel(t, d.lastSearchStatus)),
          tbEl('span', { className: 'tb-muted' }, t('domains.feed') + ' · ' + tbFormatDate(d.lastMatchedAt)),
        ),
        confirmId === key
          ? tbEl('div', { className: 'tb-result-actions', role: 'alertdialog' },
            tbEl('span', { className: 'tb-muted' }, formatText(t('domains.removeConfirm'), { name: d.name || d.rule || key })),
            tbEl('button', { className: 'tb-btn tb-btn-danger', type: 'button', disabled: Boolean(busy), onClick: () => removeDomain(d) }, t('domains.remove')),
            tbEl('button', { className: 'tb-btn', type: 'button', onClick: () => setConfirmId('') }, t('domains.cancel')))
          : tbEl('div', { className: 'tb-result-actions' },
            tbEl('button', { className: 'tb-btn', type: 'button', onClick: () => { setFeedDomain(key); setFeedState('unread') } }, t('domains.feed')),
            tbEl('button', { className: 'tb-btn', type: 'button', disabled: Boolean(busy) || offline, onClick: () => refreshDomain(d) }, busy === 'refresh:' + key ? t('domains.refreshing') : t('domains.refresh')),
            tbEl('button', { className: 'tb-btn', type: 'button', disabled: Boolean(busy), onClick: () => backfillDomain(d) }, busy === 'backfill:' + key ? t('domains.backfilling') : t('domains.backfill')),
            tbEl('button', { className: 'tb-btn', type: 'button', disabled: Boolean(busy), onClick: () => { setActError(null); setNotice(''); setForm({ id: d.id, name: d.name || '', rule: d.rule || '', platforms: Array.isArray(d.platforms) ? d.platforms : [], enabled: d.enabled !== false, autoSearch: Boolean(d.autoSearch) }) } }, t('domains.edit')),
            tbEl('button', { className: 'tb-btn', type: 'button', disabled: Boolean(busy), onClick: () => setConfirmId(key) }, t('domains.remove'))),
      )
    })) : null,
    tbEl('div', { className: 'tb-card', 'data-topicbar-panel': 'domain-feed' },
      tbEl('strong', null, t('domains.feedTitle')),
      tbEl('div', { className: 'tb-toolbar' },
        tbEl('label', null, t('domains.feedDomain') + ' ',
          tbEl('select', { className: 'tb-select', 'aria-label': t('domains.feedDomain'), value: feedDomain, onChange: (e) => setFeedDomain(e.target.value) },
            tbEl('option', { value: '' }, t('domains.feedAll')),
            domains.map((d) => tbEl('option', { key: d.id, value: d.id }, d.name || d.rule || d.id)))),
        filterOptions.map(([val, label]) => tbEl('button', {
          key: val, type: 'button', className: 'tb-btn', 'data-active': String(feedState === val), 'data-feed-filter': val,
          onClick: () => setFeedState(val),
        }, label)),
      ),
      (() => {
        const skippedLogin = tbDomainLoginSkippedList(domains, feedDomain)
        if (!skippedLogin.length) return null
        return tbEl('div', { className: 'tb-notice', role: 'status', 'data-login-hint': 'domain-feed', style: { marginBottom: '8px' } },
          tbEl('span', null, formatText(t('login.domainSkippedHint'), { names: skippedLogin.map((d) => d.name || d.rule || d.id).join('、') })),
          onOpenAccounts ? tbEl('button', { type: 'button', className: 'tb-btn', style: { marginLeft: '8px' }, onClick: onOpenAccounts }, t('login.goAccounts')) : null,
        )
      })(),
      tbEl(DomainFeedList, { t, domainId: feedDomain, state: feedState, refreshKey: refreshKey + ':' + tick, onMarked }),
    ),
  )
}

function SignalsPanel(props) {
  const { t, refreshKey } = props
  const [sub, setSub] = React.useState('clusters')
  const [minPlatforms, setMinPlatforms] = React.useState(2)
  const [tick, setTick] = React.useState(0)
  const [state, setState] = React.useState({ loading: true, error: null, payload: null })
  const gate = React.useRef(null)
  if (!gate.current) gate.current = tbCreateRequestGate()

  React.useEffect(() => {
    const request = gate.current.begin()
    setState((s) => ({ loading: true, error: null, payload: s.payload }))
    let path
    if (sub === 'clusters') path = '/signals/clusters?windowHours=72&minPlatforms=' + encodeURIComponent(minPlatforms) + '&limit=40'
    else if (sub === 'rising') path = '/signals/rising?windowHours=72&limit=30'
    else path = '/signals/quality'
    tbApi(path, { signal: request.signal })
      .then((payload) => { if (request.isCurrent()) setState({ loading: false, error: null, payload }) })
      .catch((err) => { if (request.isCurrent() && err && err.name !== 'AbortError') setState({ loading: false, error: err, payload: null }) })
    return () => { gate.current.cancel() }
  }, [sub, minPlatforms, refreshKey, tick])

  const subTabs = [['clusters', t('discover.signals.clusters')], ['rising', t('discover.signals.rising')], ['quality', t('discover.signals.quality')]]
  let content
  if (state.loading) content = tbEl('div', { className: 'tb-muted', role: 'status' }, t('common.loading'))
  else if (state.error) content = tbEl('div', { className: 'tb-notice tb-error', role: 'alert' },
    tbEl('div', null, tbErrorText(t, state.error)),
    tbEl('button', { className: 'tb-btn', type: 'button', onClick: () => setTick((x) => x + 1) }, t('common.retry')))
  else if (sub === 'clusters') {
    const items = tbListOf(state.payload, ['items', 'clusters'])
    content = tbEl('div', { 'data-topicbar-panel': 'clusters' },
      tbEl('div', { className: 'tb-toolbar' },
        [[2, t('discover.signals.minPlatforms2')], [1, t('discover.signals.minPlatforms1')]].map(([val, label]) =>
          tbEl('button', { key: String(val), type: 'button', className: 'tb-btn', 'data-active': String(minPlatforms === val), 'aria-pressed': minPlatforms === val, onClick: () => setMinPlatforms(val) }, label))),
      !items.length ? tbEl('div', { className: 'tb-card tb-muted' }, t('signals.empty'))
        : tbEl('div', { className: 'tb-list' }, items.map((cl, idx) => tbEl('div', { className: 'tb-card', key: cl.clusterKey || idx },
          tbEl('div', { className: 'tb-item-head' },
            tbEl('span', { className: 'tb-badge' }, (cl.platformCount != null ? cl.platformCount : (cl.platforms || []).length) + ' 平台 · ' + (cl.itemCount != null ? cl.itemCount : (cl.items || []).length) + ' 条'),
            tbEl('strong', { className: 'tb-item-title' }, cl.title || cl.clusterKey || ''),
            cl.bestRank ? tbEl('span', { className: 'tb-rank' }, '#' + cl.bestRank) : null),
          tbEl('div', { className: 'tb-item-meta' },
            ...((cl.platforms || []).map((p) => tbEl('span', { className: 'tb-chip', key: p }, tbPlatformName(t, p)))),
            ...((cl.reasons || []).map((r, i) => tbEl('span', { className: 'tb-lib-tag', key: 'r' + i }, typeof r === 'string' ? r : (r && r.text) || '')))),
          tbEl('div', { className: 'tb-muted', style: { marginTop: '6px' } },
            (cl.items || []).slice(0, 6).map((it, i) => tbEl('div', { key: (it && (it.id || it.itemId)) || i },
              it && it.url ? tbEl('a', { href: it.url, target: '_blank', rel: 'noreferrer' }, '[' + (it.platform || '') + '] ' + (it.title || '')) : tbEl('span', null, it && it.title))))),
        )))
  } else if (sub === 'rising') {
    const byMetric = tbListOf(state.payload && state.payload.byMetric, [])
    const byRank = tbListOf(state.payload && state.payload.byRank, [])
    content = tbEl('div', { 'data-topicbar-panel': 'rising' },
      state.payload && state.payload.note ? tbEl('div', { className: 'tb-muted' }, String(state.payload.note)) : null,
      tbEl('h3', null, t('signals.rising.byMetric')),
      !byMetric.length ? tbEl('div', { className: 'tb-card tb-muted' }, t('signals.empty'))
        : tbEl('div', { className: 'tb-list' }, byMetric.map((it, idx) => tbEl('div', { className: 'tb-card', key: it.itemId || idx },
          it.url ? tbEl('a', { className: 'tb-item-title', href: it.url, target: '_blank', rel: 'noreferrer' }, it.title || '') : tbEl('strong', { className: 'tb-item-title' }, it.title || ''),
          tbEl('div', { className: 'tb-item-meta' },
            tbEl('span', null, it.platform || ''),
            it.momentum ? tbEl('span', null, (it.momentum.metric || '') + ' +' + (it.momentum.delta != null ? it.momentum.delta : '-') + '（' + (it.momentum.velocityPerHour != null ? it.momentum.velocityPerHour : '-') + '/h）') : null,
            it.momentum && it.momentum.acceleration ? tbEl('span', { className: 'tb-chip' }, it.momentum.acceleration) : null)))) ,
      tbEl('h3', { style: { marginTop: '12px' } }, t('signals.rising.byRank')),
      !byRank.length ? tbEl('div', { className: 'tb-card tb-muted' }, t('signals.empty'))
        : tbEl('div', { className: 'tb-list' }, byRank.map((it, idx) => tbEl('div', { className: 'tb-card', key: it.itemId || idx },
          it.url ? tbEl('a', { className: 'tb-item-title', href: it.url, target: '_blank', rel: 'noreferrer' }, it.title || '') : tbEl('strong', { className: 'tb-item-title' }, it.title || ''),
          tbEl('div', { className: 'tb-item-meta' },
            tbEl('span', null, it.platform || ''),
            it.momentum ? tbEl('span', null, t('signals.rising.rise') + ' ' + it.momentum.delta + '（#' + it.momentum.latestValue + '）') : null)))))
  } else {
    const q = state.payload || {}
    const sources = q.sources || {}
    const contentInfo = q.content || {}
    content = tbEl('div', { 'data-topicbar-panel': 'quality' },
      tbEl('h3', null, t('signals.qualityTitle')),
      tbEl('div', { className: 'tb-card', 'data-topicbar-quality': 'true' },
        tbEl('div', { className: 'tb-item-meta' },
          tbEl('span', { className: 'tb-chip' }, t('signals.q.total') + ': ' + (sources.total != null ? sources.total : '—')),
          tbEl('span', { className: 'tb-chip' }, t('signals.q.enabled') + ': ' + (sources.enabled != null ? sources.enabled : '—')),
          tbEl('span', { className: 'tb-chip' }, t('signals.q.healthy') + ': ' + (sources.healthy != null ? sources.healthy : '—')),
          tbEl('span', { className: 'tb-chip' }, t('signals.q.failing') + ': ' + (sources.failing != null ? sources.failing : '—')),
          tbEl('span', { className: 'tb-chip' }, t('signals.q.cooling') + ': ' + (sources.cooling != null ? sources.cooling : '—')),
          tbEl('span', { className: 'tb-chip' }, t('signals.q.unrun') + ': ' + (sources.unrun != null ? sources.unrun : '—'))),
        tbEl('div', { className: 'tb-item-meta' },
          tbEl('span', null, t('signals.q.fetched24h') + ': ' + (contentInfo.fetchedLast24h != null ? contentInfo.fetchedLast24h : '—')),
          tbEl('span', null, t('signals.q.items') + ': ' + (contentInfo.totalItems != null ? contentInfo.totalItems : '—')),
          tbEl('span', null, t('signals.q.bodyRate') + ': ' + (contentInfo.bodyCoveragePercent == null ? '—' : contentInfo.bodyCoveragePercent + '%')),
          tbEl('span', null, t('signals.q.multiRate') + ': ' + (contentInfo.multiSnapshotCoveragePercent == null ? '—' : contentInfo.multiSnapshotCoveragePercent + '%'))),
        (sources.topFailing || []).length ? tbEl('div', { className: 'tb-muted', style: { marginTop: '6px' } },
          t('signals.q.topFailing') + ': ' + (sources.topFailing || []).map((s) => (s.name || s.id) + ' ×' + (s.errorCount || 0)).join('、')) : null),
    )
  }
  return tbEl('div', { 'data-topicbar-panel': 'signals' },
    tbEl('div', { className: 'tb-toolbar' },
      subTabs.map(([id, label]) => tbEl('button', { key: id, type: 'button', className: 'tb-btn', 'data-active': String(sub === id), 'data-signal-tab': id, onClick: () => setSub(id) }, label))),
    content,
  )
}

function DiscoverHotPanel(props) {
  const { t, query, refreshKey, offline } = props
  const [category, setCategory] = React.useState('')
  const [platform, setPlatform] = React.useState('')
  const [sort, setSort] = React.useState('rank')
  const [page, setPage] = React.useState(1)
  const [nonce, setNonce] = React.useState(0)
  const [refreshing, setRefreshing] = React.useState(false)
  const [state, setState] = React.useState({ loading: true, error: null, data: null })
  const [favorites, setFavorites] = React.useState({})
  const [favoriteBusy, setFavoriteBusy] = React.useState(null)
  const [favoriteError, setFavoriteError] = React.useState(null)
  const [refreshError, setRefreshError] = React.useState(null)
  const [now, setNow] = React.useState(Date.now())
  const [showGuide, setShowGuide] = React.useState(() => {
    try { return window.localStorage.getItem('topicbar.guide.v1') !== '1' } catch { return false }
  })

  function dismissGuide() {
    try { window.localStorage.setItem('topicbar.guide.v1', '1') } catch { /* ignore storage errors */ }
    setShowGuide(false)
  }

  React.useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])

  React.useEffect(() => { setPage(1) }, [query])

  React.useEffect(() => {
    let live = true
    const qs = new URLSearchParams()
    if (query) qs.set('keyword', query)
    if (category) qs.set('category', category)
    if (platform) qs.set('platform', platform)
    if (sort) qs.set('sort', sort)
    qs.set('page', String(page))
    qs.set('pageSize', '30')
    setState((s) => ({ ...s, loading: true, error: null }))
    tbApi('/hot?' + qs.toString())
      .then((data) => { if (live) setState({ loading: false, error: null, data }) })
      .catch((e) => { if (live) setState({ loading: false, error: e, data: null }) })
    return () => { live = false }
  }, [query, category, platform, sort, page, refreshKey, nonce])

  const categories = []
  const platforms = []
  for (const s of state.data?.sources || []) {
    if (s.category && !categories.includes(s.category)) categories.push(s.category)
    if (s.platform && !platforms.includes(s.platform)) platforms.push(s.platform)
  }
  const totalPages = state.data ? Math.max(1, Math.ceil(state.data.total / state.data.pageSize)) : 1

  async function refresh(source = null) {
    if (offline) { setRefreshError({ code: 'OFFLINE', message: '' }); return }
    setRefreshing(true)
    setRefreshError(null)
    try {
      const body = {}
      if (source) body.source = source
      else if (platform) body.platform = platform
      const r = await fetch('/topicbar/api/hot/refresh', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
      const j = await r.json().catch(() => null)
      if (!r.ok || !j || !j.ok) throw new Error((j && j.error && j.error.message) || ('HTTP ' + r.status))
      setPage(1)
      setNonce((x) => x + 1)
    } catch (e) {
      setRefreshError(e)
    } finally { setRefreshing(false) }
  }

  async function favorite(item) {
    setFavoriteBusy(item.id)
    setFavoriteError(null)
    try {
      const r = await fetch('/topicbar/api/materials/favorite', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ itemId: item.id }),
      })
      const j = await r.json()
      if (!j.ok) throw new Error(j.error?.message || 'unknown error')
      setFavorites((f) => ({ ...f, [item.id]: true }))
    } catch (e) {
      setFavoriteError(e)
    } finally { setFavoriteBusy(null) }
  }

  let content
  if (state.loading) content = tbEl('div', { className: 'tb-muted', role: 'status' }, t('discover.loading'))
  else if (state.error) content = tbEl('div', { className: 'tb-notice tb-error', role: 'alert' },
    tbEl('div', null, tbErrorText(t, state.error, 'discover.error')),
    tbEl('button', { className: 'tb-btn', type: 'button', onClick: () => setNonce((x) => x + 1) }, t('common.retry')))
  else if (!state.data || !state.data.items.length) content = tbEl('div', { className: 'tb-empty' },
    tbEl('span', null, t('discover.empty')),
    tbEl('button', { className: 'tb-btn', type: 'button', disabled: refreshing || offline, onClick: () => refresh() }, t('discover.refresh')))
  else content = tbEl('div', { className: 'tb-list' },
    state.data.items.map((item, i) => tbEl('div', { className: 'tb-item', key: item.id },
      tbEl('div', { className: 'tb-item-head' },
        tbEl('span', { className: 'tb-rank' }, '#' + (item.rank ?? (i + 1))),
        tbEl('a', { className: 'tb-item-title', href: item.url, target: '_blank', rel: 'noreferrer' }, item.title),
        tbEl('button', {
          className: 'tb-btn tb-fav',
          disabled: favoriteBusy === item.id || favorites[item.id],
          onClick: () => favorite(item),
        }, favorites[item.id] ? t('discover.favorited') : t('discover.favorite'))),
      itemSummaryText(item) ? tbEl('div', { className: 'tb-item-summary', title: item.summary || '' }, itemSummaryText(item)) : null,
      tbEl('div', { className: 'tb-item-meta' },
        tbEl('span', null, item.platform),
        tbEl('span', null, item.source_id || ''),
        itemTimeText(item) ? tbEl('span', null, itemTimeText(item)) : null,
        ...itemStats(item).map((x) => tbEl('span', { key: x }, x))))),
    favoriteError ? tbEl('div', { className: 'tb-error', role: 'alert' }, tbErrorText(t, favoriteError, 'discover.favoriteError')) : null,
  )

  return tbEl('div', { 'data-topicbar-panel': 'hot' },
    showGuide ? tbEl('div', { className: 'tb-card tb-guide' },
      tbEl('strong', null, t('guide.title')),
      tbEl('ol', { className: 'tb-guide-steps' },
        tbEl('li', null, t('guide.step1')),
        tbEl('li', null, t('guide.step2')),
        tbEl('li', null, t('guide.step3'))),
      tbEl('div', { className: 'tb-guide-actions' },
        tbEl('button', { className: 'tb-btn', type: 'button', onClick: dismissGuide }, t('guide.dismiss')))) : null,
    tbEl('div', { className: 'tb-toolbar' },
      tbEl('label', null, t('discover.category') + ' ',
        tbEl('select', { className: 'tb-select', 'aria-label': t('discover.category'), value: category, onChange: (e) => { setCategory(e.target.value); setPage(1) } },
          tbEl('option', { value: '' }, t('discover.all')),
          categories.map((x) => tbEl('option', { key: x, value: x }, x)))),
      tbEl('label', null, t('discover.platform') + ' ',
        tbEl('select', { className: 'tb-select', 'aria-label': t('discover.platform'), value: platform, onChange: (e) => { setPlatform(e.target.value); setPage(1) } },
          tbEl('option', { value: '' }, t('discover.all')),
          platforms.map((x) => tbEl('option', { key: x, value: x }, tbPlatformName(t, x))))),
      tbEl('label', null, t('discover.sort') + ' ',
        tbEl('select', { className: 'tb-select', 'aria-label': t('discover.sort'), value: sort, onChange: (e) => { setSort(e.target.value); setPage(1) } },
          tbEl('option', { value: 'rank' }, t('discover.sort.rank')),
          tbEl('option', { value: 'latest' }, t('discover.sort.latest')),
          tbEl('option', { value: 'heat' }, t('discover.sort.heat')))),
      tbEl('button', { className: 'tb-btn', onClick: () => refresh(), disabled: refreshing || offline }, refreshing ? t('discover.refreshing') : t('discover.refresh')),
      state.data ? tbEl('span', { className: 'tb-muted', style: { fontSize: '12px' } }, formatText(t('discover.total'), { n: state.data.total })) : null),
    refreshError ? tbEl('div', { className: 'tb-notice tb-error', role: 'alert' }, tbErrorText(t, refreshError, 'discover.refreshError')) : null,
    state.data && state.data.sources && state.data.sources.length ? tbEl('div', { className: 'tb-sourcebar' },
      state.data.sources.map((s) => {
        const [key] = sourceState(s)
        const extra = key === 'cooling' ? ' · ' + formatText(t('discover.cooling'), { t: s.coolingUntil }) : ''
        return tbEl('span', { key: s.id, className: 'tb-chip', 'data-state': key, title: s.name + extra }, s.name)
      })) : null,
    state.data && state.data.sources && state.data.sources.length ? tbEl('div', { className: 'tb-failures' },
      state.data.sources.filter((s) => ['error', 'cooling'].includes(sourceState(s)[0])).map((s) => {
        const [key] = sourceState(s)
        const remaining = key === 'cooling' && s.coolingUntil ? Math.max(0, Math.ceil((Date.parse(s.coolingUntil) - now) / 1000)) : null
        return tbEl('div', { className: 'tb-card tb-failure', key: s.id, 'data-state': key },
          tbEl('div', { className: 'tb-failure-head' },
            tbEl('strong', null, s.name),
            tbEl('span', { className: 'tb-chip', 'data-state': key }, t('discover.failureTitle'))),
          tbEl('div', { className: 'tb-error' }, (s.lastErrorCode || (key === 'cooling' ? 'COOLDOWN' : 'SOURCE_DOWN')) + ': ' + (s.lastErrorMessage || t('discover.unknownError'))),
          remaining !== null ? tbEl('div', { className: 'tb-muted' }, formatText(t('discover.cooldownLeft'), { s: remaining })) : null,
          tbEl('div', { className: 'tb-failure-actions' },
            tbEl('button', { className: 'tb-btn', onClick: () => refresh(s.id), disabled: refreshing || offline }, t('discover.retry'))))
      })) : null,
    content,
    state.data && state.data.total > state.data.pageSize ? tbEl('div', { className: 'tb-pager' },
      tbEl('button', { className: 'tb-btn', disabled: page <= 1, onClick: () => setPage((p) => Math.max(1, p - 1)) }, t('discover.prev')),
      tbEl('span', { className: 'tb-muted' }, formatText(t('discover.page'), { p: page }) + ' / ' + totalPages),
      tbEl('button', { className: 'tb-btn', disabled: page >= totalPages, onClick: () => setPage((p) => p + 1) }, t('discover.next'))) : null,
  )
}

function DiscoverPage(props) {
  const { t, query, refreshKey, offline, focusTab, focusNonce, onUnreadChange, onDataChanged, onOpenAccounts } = props
  const [tab, setTab] = React.useState('domains')
  const [unreadTotal, setUnreadTotal] = React.useState(0)
  const [searchNonce, setSearchNonce] = React.useState(0)

  React.useEffect(() => {
    if (focusTab) {
      setTab(focusTab)
      if (focusTab === 'search') setSearchNonce((x) => x + 1)
    }
  }, [focusTab, focusNonce])

  const tabs = [['domains', t('discover.tab.domains')], ['hot', t('discover.tab.hot')], ['search', t('discover.tab.search')], ['signals', t('discover.tab.signals')]]
  return tbEl('div', { 'data-topicbar-page': 'discover' },
    tbEl('h2', { className: 'tb-page-title' }, t('page.discover')),
    tbEl('p', { className: 'tb-sub tb-muted' }, t('discover.subtitle')),
    tbEl('div', { className: 'tb-toolbar', role: 'tablist', 'aria-label': t('page.discover') },
      tabs.map(([id, label]) => tbEl('button', {
        key: id, type: 'button', role: 'tab', 'aria-selected': tab === id,
        className: 'tb-btn', 'data-active': String(tab === id), 'data-discover-tab': id,
        onClick: () => setTab(id),
      }, label))),
    tab === 'domains' ? tbEl(DomainsPanel, { t, refreshKey, offline, onUnreadChange, onDataChanged, onOpenAccounts }) : null,
    tab === 'hot' ? tbEl(DiscoverHotPanel, { t, query, refreshKey, offline }) : null,
    tab === 'search' ? tbEl(SearchPage, { t, query, searchNonce, setQuery: () => {}, offline, onOpenAccounts }) : null,
    tab === 'signals' ? tbEl(SignalsPanel, { t, refreshKey }) : null,
  )
}



// ===== v7 topics panel =====
// ---- v7 选题：候选 / 看板 / 方法 / 选题思考 ----
function tbCandidateEvidence(c) {
  const arr = Array.isArray(c && c.evidence) ? c.evidence : []
  const out = []
  for (const e of arr) {
    if (!e || typeof e !== 'object') continue
    const quote = String(e.quote || e.title || e.text || '').trim()
    if (e.materialId) out.push({ materialId: String(e.materialId), quote: quote || String(e.materialId) })
    else if (e.itemId) out.push({ itemId: String(e.itemId), quote: quote || String(e.itemId) })
  }
  return out
}

function tbCandidateBriefText(c) {
  const b = c && c.brief
  if (!b) return null
  if (typeof b === 'string') return b
  if (typeof b !== 'object') return null
  return [b.format, b.length ? String(b.length) : null, b.nextStep, b.platform, b.evidenceCount != null ? String(b.evidenceCount) : null].filter(Boolean).join(' · ') || null
}

function TopicsIdeationPanel(props) {
  const { t, refreshKey } = props
  const [open, setOpen] = React.useState(false)
  const [state, setState] = React.useState({ loading: false, error: null, data: null })
  const [windowHours, setWindowHours] = React.useState(24)
  const [domainId, setDomainId] = React.useState('')
  const [domains, setDomains] = React.useState([])
  const [notice, setNotice] = React.useState(null)
  const [busy, setBusy] = React.useState(false)
  const [tick, setTick] = React.useState(0)

  React.useEffect(() => {
    if (!open) return
    let alive = true
    setState((s) => ({ ...s, loading: true, error: null }))
    const qs = new URLSearchParams()
    qs.set('windowHours', String(windowHours || 24))
    if (domainId) qs.set('domainId', domainId)
    tbApi('/topics/context?' + qs.toString())
      .then((data) => { if (alive) setState({ loading: false, error: null, data: data || {} }) })
      .catch((e) => { if (alive) setState({ loading: false, error: e, data: null }) })
    return () => { alive = false }
  }, [open, windowHours, domainId, refreshKey, tick])

  React.useEffect(() => {
    if (!open || domains.length) return
    let alive = true
    tbApi('/domains').then((res) => { if (alive) setDomains(tbListOf(res, ['items', 'domains'])) }).catch(() => {})
    return () => { alive = false }
  }, [open, domains.length])

  const data = state.data
  const gaps = tbListOf(data && data.gaps, ['items', 'domains', 'gaps'])
  const summary = data ? formatText(t('topics.ideation.summary'), {
    candidates: tbCountOf(data.hot),
    history: tbCountOf(data.history),
    own: tbCountOf(data.ownArticles),
    gaps: gaps.length,
  }) : ''
  const limits = data && data.limits && typeof data.limits === 'object' ? data.limits : null

  function copyPrompt() {
    if (!data) return
    setBusy(true); setNotice(null)
    const text = tbBuildIdeationPrompt(t, data)
    tbCopyText(text)
      .then(() => setNotice(t('topics.ideation.copied')))
      .catch(() => setNotice(t('topics.ideation.copyFailed')))
      .then(() => setBusy(false))
  }

  return tbEl('div', { className: 'tb-card tb-ideation', 'data-topicbar-panel': 'ideation' },
    tbEl('div', { className: 'tb-toolbar' },
      tbEl('strong', null, t('topics.ideation.title')),
      tbEl('button', { className: 'tb-btn', type: 'button', 'aria-expanded': open, onClick: () => { setOpen((v) => !v); setNotice(null) } }, open ? t('common.close') : t('topics.ideation.open'))),
    !open ? null : tbEl('div', null,
      tbEl('div', { className: 'tb-toolbar' },
        tbEl('label', { className: 'tb-muted' }, t('topics.cand.window') + ' ',
          tbEl('select', { className: 'tb-select', 'aria-label': t('topics.cand.window'), value: String(windowHours), onChange: (e) => setWindowHours(Number(e.target.value) || 24) },
            [6, 12, 24, 48, 72, 168].map((h) => tbEl('option', { key: h, value: String(h) }, formatText(t('topics.cand.windowHours'), { n: h }))))),
        tbEl('select', { className: 'tb-select', 'aria-label': t('topics.cand.domain'), value: domainId, onChange: (e) => setDomainId(e.target.value) },
          tbEl('option', { value: '' }, t('topics.cand.allDomains')),
          domains.map((d) => tbEl('option', { key: d.id, value: d.id }, d.name || d.rule || d.id))),
        tbEl('button', { className: 'tb-btn', type: 'button', disabled: busy || !data, onClick: copyPrompt }, t('topics.ideation.copy'))),
      state.loading ? tbEl('div', { className: 'tb-muted' }, t('topics.ideation.loading'))
        : state.error ? tbEl('div', { className: 'tb-error', role: 'alert' }, t('topics.ideation.error') + ' ' + tbErrorText(t, state.error),
          tbEl('button', { className: 'tb-btn', type: 'button', onClick: () => setTick((x) => x + 1) }, t('common.retry')))
        : data ? tbEl('div', null,
          tbEl('div', { className: 'tb-topic-meta' }, summary),
          limits ? tbEl('div', { className: 'tb-topic-meta tb-muted' }, formatText(t('topics.ideation.limits'), {
            windowHours: limits.windowHours != null ? limits.windowHours : windowHours,
            candidateCap: limits.candidateCap != null ? limits.candidateCap : (limits.candidates != null ? limits.candidates : '—'),
            historyCap: limits.historyCap != null ? limits.historyCap : (limits.history != null ? limits.history : '—'),
            workCap: limits.workCap != null ? limits.workCap : (limits.works != null ? limits.works : '—'),
          })) : null,
          notice ? tbEl('div', { className: notice === t('topics.ideation.copied') ? 'tb-ok' : 'tb-error', role: 'status' }, notice) : null,
          tbEl('details', { className: 'tb-ideation-raw' },
            tbEl('summary', null, t('topics.ideation.raw')),
            tbEl('pre', { className: 'tb-json' }, JSON.stringify(data, null, 2))))
        : null),
  )
}

function CandidatesPanel(props) {
  const { t, refreshKey } = props
  const [filters, setFilters] = React.useState({ windowHours: 24, domainId: '', platform: '', limit: 50, includeUsed: false })
  const [state, setState] = React.useState({ loading: true, error: null, data: null })
  const [reload, setReload] = React.useState(0)
  const [domains, setDomains] = React.useState([])
  const [busyKey, setBusyKey] = React.useState('')
  const [notice, setNotice] = React.useState(null)
  const [actError, setActError] = React.useState(null)
  const [ignored, setIgnored] = React.useState({})
  const [added, setAdded] = React.useState({})

  React.useEffect(() => {
    let alive = true
    tbApi('/domains').then((res) => { if (alive) setDomains(tbListOf(res, ['items', 'domains'])) }).catch(() => {})
    return () => { alive = false }
  }, [])

  React.useEffect(() => {
    let alive = true
    setState((s) => ({ ...s, loading: true, error: null }))
    const qs = new URLSearchParams()
    qs.set('windowHours', String(filters.windowHours || 24))
    if (filters.domainId) qs.set('domainId', filters.domainId)
    if (filters.platform) qs.set('platform', filters.platform)
    qs.set('limit', String(filters.limit || 50))
    if (filters.includeUsed) qs.set('includeUsed', 'true')
    tbApi('/topics/candidates?' + qs.toString())
      .then((data) => { if (alive) setState({ loading: false, error: null, data: data || {} }) })
      .catch((e) => { if (alive) setState({ loading: false, error: e, data: null }) })
    return () => { alive = false }
  }, [reload, refreshKey, filters.windowHours, filters.domainId, filters.platform, filters.limit, filters.includeUsed])

  const domainName = (id) => {
    const d = domains.find((x) => x.id === id)
    return d ? (d.name || d.rule || id) : id
  }

  async function addCandidate(c) {
    const key = c.key || c.url || c.title
    setBusyKey('add:' + key); setActError(null); setNotice(null)
    try {
      const evidence = tbCandidateEvidence(c)
      if (evidence.length) {
        await tbApi('/topics', {
          method: 'POST',
          body: { title: c.title || '', rationale: tbCandidateBriefText(c) || null, evidence },
        })
        setAdded((m) => ({ ...m, [key]: true }))
        setNotice(formatText(t('topics.cand.added'), { n: 1 }))
      } else {
        const body = { count: 1, windowHours: filters.windowHours || 24 }
        if (filters.domainId) body.domainId = filters.domainId
        if (c.platform) body.platform = c.platform
        const res = await tbApi('/topics/generate', { method: 'POST', body })
        const n = res && (typeof res.generated === 'number' ? res.generated : Array.isArray(res.items) ? res.items.length : 1)
        setAdded((m) => ({ ...m, [key]: true }))
        setNotice(formatText(t('topics.cand.added'), { n: n || 0 }))
      }
      setReload((x) => x + 1)
    } catch (e) { setActError(new Error(t('topics.cand.addError') + ' ' + tbErrorText(t, e))) } finally { setBusyKey('') }
  }

  function copyTitle(c) {
    tbCopyText(c.title || '')
      .then(() => setNotice(t('common.copied')))
      .catch(() => setActError(new Error(t('common.copyFailed'))))
  }

  async function ignoreCandidate(c) {
    const key = c.key || c.url || c.title
    setBusyKey('ignore:' + key); setActError(null); setNotice(null)
    try {
      const itemId = c.itemId || c.key || c.url || c.title
      await tbApi('/signals/feedback', {
        method: 'POST',
        body: { dedupeKey: 'dismiss:candidate:' + (c.key || itemId), itemId: String(itemId), action: 'dismiss' },
      })
      setIgnored((m) => ({ ...m, [key]: true }))
      setNotice(t('topics.cand.ignored'))
    } catch (e) { setActError(new Error(t('topics.cand.ignoreError') + ' ' + tbErrorText(t, e))) } finally { setBusyKey('') }
  }

  const payload = state.data || {}
  const list = tbListOf(payload, ['candidates', 'items'])
  const total = typeof payload.total === 'number' ? payload.total : list.length
  const windowHours = typeof payload.windowHours === 'number' ? payload.windowHours : filters.windowHours

  return tbEl('div', { 'data-topicbar-panel': 'candidates' },
    tbEl('div', { className: 'tb-toolbar' },
      tbEl('label', { className: 'tb-muted' }, t('topics.cand.window') + ' ',
        tbEl('select', { className: 'tb-select', 'aria-label': t('topics.cand.window'), value: String(filters.windowHours), onChange: (e) => setFilters({ ...filters, windowHours: Number(e.target.value) || 24 }) },
          [6, 12, 24, 48, 72, 168].map((h) => tbEl('option', { key: h, value: String(h) }, formatText(t('topics.cand.windowHours'), { n: h }))))),
      tbEl('select', { className: 'tb-select', 'aria-label': t('topics.cand.domain'), value: filters.domainId, onChange: (e) => setFilters({ ...filters, domainId: e.target.value }) },
        tbEl('option', { value: '' }, t('topics.cand.allDomains')),
        domains.map((d) => tbEl('option', { key: d.id, value: d.id }, d.name || d.rule || d.id))),
      tbEl('select', { className: 'tb-select', 'aria-label': t('topics.cand.platform'), value: filters.platform, onChange: (e) => setFilters({ ...filters, platform: e.target.value }) },
        tbEl('option', { value: '' }, t('topics.cand.allPlatforms')),
        LIBRARY_PLATFORMS.map((p) => tbEl('option', { key: p, value: p }, p))),
      tbEl('label', { className: 'tb-muted tb-checkbox' },
        tbEl('input', { type: 'checkbox', checked: filters.includeUsed, onChange: (e) => setFilters({ ...filters, includeUsed: Boolean(e.target.checked) }) }),
        ' ' + t('topics.cand.includeUsed')),
      tbEl('button', { className: 'tb-btn', type: 'button', onClick: () => setReload((x) => x + 1) }, t('common.retry'))),
    tbEl('div', { className: 'tb-muted' }, t('topics.cand.title') + ' · ' + formatText(t('topics.cand.total'), { n: total }) + ' · ' + formatText(t('topics.cand.windowHours'), { n: windowHours })),
    actError ? tbEl('div', { className: 'tb-error', role: 'alert' }, actError.message || String(actError)) : null,
    notice ? tbEl('div', { className: 'tb-ok', role: 'status' }, notice) : null,
    state.loading ? tbEl('div', { className: 'tb-muted' }, t('topics.cand.loading'))
      : state.error ? tbEl('div', { className: 'tb-error', role: 'alert' }, t('topics.cand.error') + ' ' + tbErrorText(t, state.error),
        tbEl('button', { className: 'tb-btn', type: 'button', onClick: () => setReload((x) => x + 1) }, t('topics.cand.retry')))
      : !list.length ? tbEl('div', { className: 'tb-card tb-empty' }, tbEl('div', { className: 'tb-muted' }, t('topics.cand.empty')))
      : tbEl('div', { className: 'tb-cand-list' }, list.map((c, idx) => {
        const key = c.key || c.url || c.title || String(idx)
        const dup = c.duplicateOfTopic
        const isIgnored = Boolean(ignored[key])
        const isAdded = Boolean(added[key])
        const kinds = Array.isArray(c.kinds) ? c.kinds : []
        const pref = c.preference && typeof c.preference === 'object' ? c.preference : null
        const reasons = Array.isArray(c.reasons) ? c.reasons : []
        const score = c.scorePreview && typeof c.scorePreview === 'object' ? c.scorePreview : null
        const briefText = tbCandidateBriefText(c)
        const domainIds = Array.isArray(c.domainIds) ? c.domainIds : []
        const evidenceCount = Array.isArray(c.evidence) ? c.evidence.length : (typeof c.itemCount === 'number' ? c.itemCount : 0)
        return tbEl('div', { className: 'tb-card tb-cand' + (dup || isIgnored ? ' tb-cand-disabled' : ''), key, 'data-cand-key': key },
          tbEl('div', { className: 'tb-cand-title' }, c.title || '(untitled)'),
          tbEl('div', { className: 'tb-chip-row' },
            c.platform ? tbEl('span', { className: 'tb-chip' }, c.platform) : null,
            kinds.map((k) => tbEl('span', { className: 'tb-chip tb-chip-kind', key: k }, t('topics.kind.' + k))),
            score ? tbEl('span', { className: 'tb-chip' }, t('topics.cand.score') + ' ' + (score.total != null ? score.total : '—')) : null,
            c.sourceBonus != null ? tbEl('span', { className: 'tb-chip' }, t('topics.cand.sourceBonus') + ' ' + c.sourceBonus) : null,
            domainIds.map((id) => tbEl('span', { className: 'tb-chip tb-chip-domain', key: String(id) }, domainName(id))),
            pref && pref.visibility ? tbEl('span', { className: 'tb-chip' }, t('topics.cand.pref.' + (pref.visibility === 'hidden' ? 'hidden' : 'scoped'))) : null,
            pref && pref.affinity > 0 ? tbEl('span', { className: 'tb-chip' }, t('topics.cand.pref.boost')) : null,
            pref && pref.affinity < 0 ? tbEl('span', { className: 'tb-chip' }, t('topics.cand.pref.demote')) : null,
            typeof c.platformCount === 'number' ? tbEl('span', { className: 'tb-chip' }, formatText(t('topics.cand.platformCount'), { n: c.platformCount })) : null,
            typeof c.itemCount === 'number' ? tbEl('span', { className: 'tb-chip' }, formatText(t('topics.cand.itemCount'), { n: c.itemCount })) : null,
            typeof c.bestRank === 'number' ? tbEl('span', { className: 'tb-chip' }, formatText(t('topics.cand.bestRank'), { n: c.bestRank })) : null,
            evidenceCount ? tbEl('span', { className: 'tb-chip' }, formatText(t('topics.cand.evidenceCount'), { n: evidenceCount })) : null,
          ),
          c.url ? tbEl('div', { className: 'tb-topic-meta' }, tbEl('a', { href: c.url, target: '_blank', rel: 'noreferrer' }, c.url)) : null,
          (c.publishedAt || c.latestAt) ? tbEl('div', { className: 'tb-topic-meta tb-muted' }, tbFormatDate(c.publishedAt || c.latestAt)) : null,
          dup ? tbEl('div', { className: 'tb-warn', role: 'status' }, formatText(t('topics.cand.duplicate'), { title: tbDupTopicTitle(dup) })) : null,
          reasons.length ? tbEl('div', { className: 'tb-cand-reasons' },
            tbEl('strong', null, t('topics.cand.reasons') + ':'),
            tbEl('ul', null, reasons.map((r, i) => tbEl('li', { key: (r && r.type ? r.type : 'r') + i },
              (r && r.type ? r.type + ': ' : '') + (r && r.text ? r.text : String(r || '')),
              r && Array.isArray(r.refs) && r.refs.length ? tbEl('span', { className: 'tb-muted' }, ' [' + r.refs.length + ' refs]') : null)))) : null,
          briefText ? tbEl('div', { className: 'tb-topic-meta' }, t('topics.cand.brief') + ': ' + briefText) : null,
          c.key ? tbEl('div', { className: 'tb-topic-meta tb-muted' }, t('topics.cand.key') + ': ' + c.key) : null,
          tbEl('div', { className: 'tb-result-actions' },
            tbEl('button', { className: 'tb-btn', 'data-active': 'true', type: 'button', disabled: Boolean(busyKey) || Boolean(dup) || isIgnored || isAdded, onClick: () => addCandidate(c) },
              busyKey === 'add:' + key ? t('topics.cand.adding') : (isAdded ? t('topics.cand.add') + ' ✓' : t('topics.cand.add'))),
            tbEl('button', { className: 'tb-btn', type: 'button', onClick: () => copyTitle(c) }, t('topics.cand.copyTitle')),
            tbEl('button', { className: 'tb-btn', type: 'button', disabled: Boolean(busyKey) || isIgnored, onClick: () => ignoreCandidate(c) }, isIgnored ? t('topics.cand.ignored') : t('topics.cand.ignore'))),
        )
      })),
  )
}

function MethodsPanel(props) {
  const { t, refreshKey } = props
  const [state, setState] = React.useState({ loading: true, error: null, items: [] })
  const [selected, setSelected] = React.useState(null)
  const [detail, setDetail] = React.useState({ loading: false, error: null, text: '' })
  const [notice, setNotice] = React.useState(null)
  const [reload, setReload] = React.useState(0)

  React.useEffect(() => {
    let alive = true
    setState({ loading: true, error: null, items: [] })
    tbApi('/methods')
      .then((res) => {
        if (!alive) return
        const items = tbListOf(res, ['items', 'methods', 'skills']).map((m) => {
          if (typeof m === 'string') return { name: m, description: '' }
          return { name: m.name || m.id || '', description: m.description || m.desc || '' }
        }).filter((m) => m.name)
        setState({ loading: false, error: null, items })
      })
      .catch((e) => { if (alive) setState({ loading: false, error: e, items: [] }) })
    return () => { alive = false }
  }, [refreshKey, reload])

  React.useEffect(() => {
    if (!selected) { setDetail({ loading: false, error: null, text: '' }); return }
    let alive = true
    setDetail({ loading: true, error: null, text: '' })
    tbApi('/methods/' + encodeURIComponent(selected))
      .then((res) => {
        if (!alive) return
        let text = ''
        if (typeof res === 'string') text = res
        else if (res && typeof res === 'object') text = res.content || res.body || res.markdown || res.prompt || res.text || res.skill || ''
        setDetail({ loading: false, error: null, text: String(text || '') })
      })
      .catch((e) => { if (alive) setDetail({ loading: false, error: e, text: '' }) })
    return () => { alive = false }
  }, [selected, refreshKey])

  function copySkill() {
    if (!detail.text) return
    tbCopyText(detail.text)
      .then(() => setNotice(t('topics.methods.copied')))
      .catch(() => setNotice(t('topics.methods.copyFailed')))
  }

  return tbEl('div', { 'data-topicbar-panel': 'methods' },
    tbEl('div', { className: 'tb-section-title' }, t('topics.methods.title')),
    tbEl('div', { className: 'tb-muted' }, t('topics.methods.subtitle')),
    tbEl('div', { className: 'tb-card', 'data-methods-extend-guide': 'true', style: { marginBottom: '12px' } },
      tbEl('strong', null, t('methods.extendTitle')),
      tbEl('div', { className: 'tb-muted', style: { marginTop: '4px' } }, t('methods.extendBody')),
    ),
    notice ? tbEl('div', { className: notice === t('topics.methods.copied') ? 'tb-ok' : 'tb-error', role: 'status' }, notice) : null,
    selected ? tbEl('div', { className: 'tb-card' },
      tbEl('div', { className: 'tb-toolbar' },
        tbEl('button', { className: 'tb-btn', type: 'button', onClick: () => { setSelected(null); setNotice(null) } }, t('topics.methods.back')),
        tbEl('strong', null, selected),
        tbEl('button', { className: 'tb-btn', 'data-active': 'true', type: 'button', disabled: !detail.text, onClick: copySkill }, t('topics.methods.copyPrompt'))),
      detail.loading ? tbEl('div', { className: 'tb-muted' }, t('topics.methods.detailLoading'))
        : detail.error ? tbEl('div', { className: 'tb-error', role: 'alert' }, t('topics.methods.detailError') + ' ' + tbErrorText(t, detail.error))
        : tbEl('div', { className: 'tb-method-doc' }, detail.text ? React.createElement(MarkdownView, { text: detail.text }) : tbEl('div', { className: 'tb-muted' }, '—')))
      : state.loading ? tbEl('div', { className: 'tb-muted' }, t('topics.methods.loading'))
      : state.error ? tbEl('div', { className: 'tb-error', role: 'alert' }, t('topics.methods.error') + ' ' + tbErrorText(t, state.error),
        tbEl('button', { className: 'tb-btn', type: 'button', onClick: () => setReload((x) => x + 1) }, t('common.retry')))
      : !state.items.length ? tbEl('div', { className: 'tb-card tb-empty' }, tbEl('div', { className: 'tb-muted' }, t('topics.methods.empty')))
      : tbEl('div', { className: 'tb-method-list' }, state.items.map((m) => tbEl('button', {
        className: 'tb-card tb-method-item', type: 'button', key: m.name, 'data-method-name': m.name,
        onClick: () => { setSelected(m.name); setNotice(null) },
      },
        tbEl('strong', null, m.name),
        m.description ? tbEl('div', { className: 'tb-muted' }, m.description) : null))),
  )
}

function TopicsPage(props) {
  const { t, refreshKey } = props
  const [tab, setTab] = React.useState('candidates')
  return tbEl('div', { 'data-topicbar-page': 'topics' },
    tbEl('h2', { className: 'tb-page-title' }, t('topics.title')),
    tbEl('div', { className: 'tb-muted' }, t('topics.subtitle')),
    tbEl('div', { className: 'tb-tabs', role: 'tablist' },
      ['candidates', 'board', 'methods'].map((k) => tbEl('button', {
        key: k, type: 'button', role: 'tab', 'aria-selected': tab === k,
        className: 'tb-tab',
        onClick: () => setTab(k),
      }, t('topics.tab.' + k)))),
    tab === 'candidates' ? tbEl('div', null,
      React.createElement(TopicsIdeationPanel, { t, refreshKey }),
      React.createElement(CandidatesPanel, { t, refreshKey }))
      : tab === 'board' ? React.createElement(TopicsBoardPanel, { t, refreshKey })
      : React.createElement(MethodsPanel, { t, refreshKey }),
  )
}



// ===== v7 positioning panel =====
// ---- v7 定位：画像 / 领域管理 / 偏好规则 / 行为账本 / 重新引导 ----
function tbNormalizeProfilePayload(res) {
  const raw = res && typeof res === 'object' ? res : {}
  const p = raw.profile && typeof raw.profile === 'object' ? raw.profile : raw
  return {
    positioning: p.positioning || '',
    audience: p.audience || '',
    platforms: Array.isArray(p.platforms) ? p.platforms : (typeof p.platforms === 'string' ? p.platforms.split(/[,，]/).map((x) => x.trim()).filter(Boolean) : []),
    notes: p.notes || '',
  }
}

function PositioningProfilePanel(props) {
  const { t, refreshKey, onDataChanged } = props
  const [state, setState] = React.useState({ loading: true, error: null })
  const [form, setForm] = React.useState({ positioning: '', audience: '', platforms: '', notes: '' })
  const [busy, setBusy] = React.useState(false)
  const [notice, setNotice] = React.useState(null)
  const [actError, setActError] = React.useState(null)
  const [reload, setReload] = React.useState(0)

  React.useEffect(() => {
    let alive = true
    setState({ loading: true, error: null })
    tbApi('/profile')
      .then((res) => {
        if (!alive) return
        const p = tbNormalizeProfilePayload(res)
        setForm({ positioning: p.positioning, audience: p.audience, platforms: p.platforms.join(', '), notes: p.notes })
        setState({ loading: false, error: null })
      })
      .catch((e) => { if (alive) setState({ loading: false, error: e }) })
    return () => { alive = false }
  }, [refreshKey, reload])

  async function save() {
    setBusy(true); setActError(null); setNotice(null)
    try {
      await tbApi('/profile', {
        method: 'PUT',
        body: {
          positioning: String(form.positioning || '').trim() || null,
          audience: String(form.audience || '').trim() || null,
          platforms: String(form.platforms || '').split(/[,，]/).map((x) => x.trim()).filter(Boolean),
          notes: String(form.notes || '').trim() || null,
        },
      })
      setNotice(t('positioning.profile.saved'))
      if (typeof onDataChanged === 'function') onDataChanged()
    } catch (e) { setActError(e) } finally { setBusy(false) }
  }

  return tbEl('div', { className: 'tb-card', 'data-topicbar-panel': 'profile' },
    tbEl('div', { className: 'tb-section-title' }, t('positioning.profile.title')),
    state.loading ? tbEl('div', { className: 'tb-muted' }, t('positioning.profile.loading'))
      : state.error ? tbEl('div', { className: 'tb-error', role: 'alert' }, t('positioning.profile.error') + ' ' + tbErrorText(t, state.error),
        tbEl('button', { className: 'tb-btn', type: 'button', onClick: () => setReload((x) => x + 1) }, t('common.retry')))
      : tbEl('div', null,
        tbEl('input', { className: 'tb-input', 'aria-label': t('positioning.profile.positioning'), placeholder: t('positioning.profile.positioningPh'), value: form.positioning, onChange: (e) => setForm({ ...form, positioning: e.target.value }) }),
        tbEl('input', { className: 'tb-input', 'aria-label': t('positioning.profile.audience'), placeholder: t('positioning.profile.audiencePh'), value: form.audience, onChange: (e) => setForm({ ...form, audience: e.target.value }) }),
        tbEl('input', { className: 'tb-input', 'aria-label': t('positioning.profile.platforms'), placeholder: t('positioning.profile.platformsPh'), value: form.platforms, onChange: (e) => setForm({ ...form, platforms: e.target.value }) }),
        tbEl('input', { className: 'tb-input', 'aria-label': t('positioning.profile.notes'), placeholder: t('positioning.profile.notesPh'), value: form.notes, onChange: (e) => setForm({ ...form, notes: e.target.value }) }),
        tbEl('div', { className: 'tb-toolbar' },
          tbEl('button', { className: 'tb-btn', 'data-active': 'true', type: 'button', disabled: busy, onClick: save }, busy ? t('positioning.profile.saving') : t('positioning.profile.save')))),
    actError ? tbEl('div', { className: 'tb-error', role: 'alert' }, t('positioning.profile.saveError') + ' ' + tbErrorText(t, actError)) : null,
    notice ? tbEl('div', { className: 'tb-ok', role: 'status' }, notice) : null,
  )
}

function PositioningRulesPanel(props) {
  const { t, refreshKey, onDataChanged } = props
  const [state, setState] = React.useState({ loading: true, error: null, rules: [] })
  const [draft, setDraft] = React.useState({ facet: 'keyword', value: '', stance: 'hide', scope: '*' })
  const [busy, setBusy] = React.useState(false)
  const [notice, setNotice] = React.useState(null)
  const [actError, setActError] = React.useState(null)
  const [reload, setReload] = React.useState(0)

  React.useEffect(() => {
    let alive = true
    setState((s) => ({ ...s, loading: true, error: null }))
    tbApi('/signals/rules')
      .then((res) => { if (alive) setState({ loading: false, error: null, rules: tbListOf(res, ['items', 'rules']) }) })
      .catch(() => tbApi('/signals/profile')
        .then((res) => {
          if (!alive) return
          const rules = Array.isArray(res && res.rules) ? res.rules : []
          setState({ loading: false, error: null, rules })
        })
        .catch((e) => { if (alive) setState({ loading: false, error: e, rules: [] }) }))
    return () => { alive = false }
  }, [refreshKey, reload])

  async function addRule(e) {
    if (e && e.preventDefault) e.preventDefault()
    if (!String(draft.value || '').trim()) { setActError(new Error(t('positioning.rules.rulePh'))); return }
    setBusy(true); setActError(null); setNotice(null)
    try {
      await tbApi('/signals/rules', {
        method: 'POST',
        body: { facet: draft.facet, value: String(draft.value).trim(), stance: draft.stance, scope: String(draft.scope || '').trim() || '*' },
      })
      setDraft((d) => ({ ...d, value: '' }))
      setNotice(t('positioning.rules.added'))
      setReload((x) => x + 1)
      if (typeof onDataChanged === 'function') onDataChanged()
    } catch (err) { setActError(new Error(t('positioning.rules.addError') + ' ' + tbErrorText(t, err))) } finally { setBusy(false) }
  }

  async function removeRule(rule) {
    setBusy(true); setActError(null); setNotice(null)
    try {
      await tbApi('/signals/rules/' + encodeURIComponent(rule.id || rule.value || ''), { method: 'DELETE' })
      setNotice(t('positioning.rules.removed'))
      setReload((x) => x + 1)
      if (typeof onDataChanged === 'function') onDataChanged()
    } catch (err) { setActError(new Error(t('positioning.rules.removeError') + ' ' + tbErrorText(t, err))) } finally { setBusy(false) }
  }

  const rules = state.rules || []
  return tbEl('div', { className: 'tb-card', 'data-topicbar-panel': 'rules' },
    tbEl('div', { className: 'tb-section-title' }, t('positioning.rules.title')),
    tbEl('div', { className: 'tb-muted' }, t('positioning.rules.subtitle')),
    tbEl('div', { className: 'tb-toolbar' },
      tbEl('select', { className: 'tb-select', 'aria-label': t('positioning.rules.facet'), value: draft.facet, onChange: (e) => setDraft({ ...draft, facet: e.target.value }) },
        ['keyword', 'author', 'tag', 'platform'].map((f) => tbEl('option', { key: f, value: f }, t('positioning.rules.facet.' + f)))),
      tbEl('select', { className: 'tb-select', 'aria-label': t('positioning.rules.stance'), value: draft.stance, onChange: (e) => setDraft({ ...draft, stance: e.target.value }) },
        ['boost', 'demote', 'hide'].map((f) => tbEl('option', { key: f, value: f }, t('positioning.rules.stance.' + f)))),
      tbEl('input', { className: 'tb-input', 'aria-label': t('positioning.rules.rule'), placeholder: t('positioning.rules.rulePh'), value: draft.value, onChange: (e) => setDraft({ ...draft, value: e.target.value }) }),
      tbEl('input', { className: 'tb-input', 'aria-label': t('positioning.rules.scope'), placeholder: t('positioning.rules.scopePh'), value: draft.scope, onChange: (e) => setDraft({ ...draft, scope: e.target.value }) }),
      tbEl('button', { className: 'tb-btn', 'data-active': 'true', type: 'button', disabled: busy, onClick: addRule }, busy ? t('positioning.rules.adding') : t('positioning.rules.add'))),
    actError ? tbEl('div', { className: 'tb-error', role: 'alert' }, actError.message || String(actError)) : null,
    notice ? tbEl('div', { className: 'tb-ok', role: 'status' }, notice) : null,
    state.loading ? tbEl('div', { className: 'tb-muted' }, t('positioning.rules.loading'))
      : state.error ? tbEl('div', { className: 'tb-error', role: 'alert' }, t('positioning.rules.loadError') + ' ' + tbErrorText(t, state.error),
        tbEl('button', { className: 'tb-btn', type: 'button', onClick: () => setReload((x) => x + 1) }, t('common.retry')))
      : !rules.length ? tbEl('div', { className: 'tb-muted' }, t('positioning.rules.empty'))
      : tbEl('div', { className: 'tb-settings-list' }, rules.map((r, i) => tbEl('div', { className: 'tb-settings-item', key: r.id || i },
        tbEl('span', { className: 'tb-settings-grow' },
          tbEl('span', { className: 'tb-chip' }, t('positioning.rules.facet.' + r.facet) || r.facet),
          ' ' + (r.value || '') + ' · ' + (t('positioning.rules.stance.' + r.stance) || r.stance) + ' · ' + (r.scope || '*')),
        tbEl('button', { className: 'tb-btn', type: 'button', disabled: busy, onClick: () => removeRule(r) }, t('positioning.rules.remove'))))),
  )
}

function PositioningFeedbackPanel(props) {
  const { t, refreshKey } = props
  const [state, setState] = React.useState({ loading: true, error: null, items: [] })
  const [busy, setBusy] = React.useState(false)
  const [notice, setNotice] = React.useState(null)
  const [actError, setActError] = React.useState(null)
  const [confirmClear, setConfirmClear] = React.useState(false)
  const [reload, setReload] = React.useState(0)

  React.useEffect(() => {
    let alive = true
    setState((s) => ({ ...s, loading: true, error: null }))
    tbApi('/signals/feedback?limit=100')
      .then((res) => { if (alive) setState({ loading: false, error: null, items: tbListOf(res, ['items', 'feedback']) }) })
      .catch((e) => { if (alive) setState({ loading: false, error: e, items: [] }) })
    return () => { alive = false }
  }, [refreshKey, reload])

  async function clearAll() {
    setBusy(true); setActError(null); setNotice(null)
    try {
      const res = await tbApi('/signals/feedback', { method: 'DELETE' })
      setConfirmClear(false)
      setNotice(formatText(t('positioning.feedback.cleared'), { n: res && res.deleted != null ? res.deleted : 0 }))
      setReload((x) => x + 1)
    } catch (err) { setActError(new Error(t('positioning.feedback.clearError') + ' ' + tbErrorText(t, err))) } finally { setBusy(false) }
  }

  const items = state.items || []
  return tbEl('div', { className: 'tb-card', 'data-topicbar-panel': 'feedback' },
    tbEl('div', { className: 'tb-toolbar' },
      tbEl('strong', null, t('positioning.feedback.title')),
      confirmClear
        ? tbEl('span', { className: 'tb-result-actions' },
          tbEl('span', { className: 'tb-muted' }, t('positioning.feedback.clearConfirm')),
          tbEl('button', { className: 'tb-btn tb-btn-danger', type: 'button', disabled: busy, onClick: clearAll }, t('positioning.feedback.clear')),
          tbEl('button', { className: 'tb-btn', type: 'button', onClick: () => setConfirmClear(false) }, t('common.cancel')))
        : tbEl('button', { className: 'tb-btn', type: 'button', disabled: busy || !items.length, onClick: () => setConfirmClear(true) }, t('positioning.feedback.clear'))),
    tbEl('div', { className: 'tb-muted' }, t('positioning.feedback.subtitle')),
    actError ? tbEl('div', { className: 'tb-error', role: 'alert' }, actError.message || String(actError)) : null,
    notice ? tbEl('div', { className: 'tb-ok', role: 'status' }, notice) : null,
    state.loading ? tbEl('div', { className: 'tb-muted' }, t('positioning.feedback.loading'))
      : state.error ? tbEl('div', { className: 'tb-error', role: 'alert' }, t('positioning.feedback.loadError') + ' ' + tbErrorText(t, state.error),
        tbEl('button', { className: 'tb-btn', type: 'button', onClick: () => setReload((x) => x + 1) }, t('common.retry')))
      : !items.length ? tbEl('div', { className: 'tb-muted' }, t('positioning.feedback.empty'))
      : tbEl('div', { className: 'tb-settings-list' }, items.map((f, i) => tbEl('div', { className: 'tb-settings-item', key: f.id || i },
        tbEl('span', { className: 'tb-settings-grow' },
          tbEl('span', { className: 'tb-chip' }, f.action || '—'),
          ' ' + [f.itemId, f.topicId, f.dedupeKey].filter(Boolean).join(' · ')),
        tbEl('span', { className: 'tb-muted' }, f.createdAt ? tbFormatDate(f.createdAt) : '')))),
  )
}

function PositioningOnboardingPanel(props) {
  const { t, defaultProfile, onDone, onCancel, refreshKey } = props
  const [step, setStep] = React.useState(0)
  const [form, setForm] = React.useState({
    positioning: (defaultProfile && defaultProfile.positioning) || '',
    audience: (defaultProfile && defaultProfile.audience) || '',
    platforms: (defaultProfile && Array.isArray(defaultProfile.platforms) ? defaultProfile.platforms.join(', ') : ''),
  })
  const [templates, setTemplates] = React.useState([])
  const [picked, setPicked] = React.useState([])
  const [busy, setBusy] = React.useState(false)
  const [notice, setNotice] = React.useState(null)
  const [actError, setActError] = React.useState(null)

  React.useEffect(() => {
    let alive = true
    tbApi('/domains/templates')
      .then((res) => { if (alive) setTemplates(tbExtractTemplates(res)) })
      .catch(() => tbApi('/profile').then((res) => { if (alive) setTemplates(tbExtractTemplates(res)) }).catch(() => {}))
    return () => { alive = false }
  }, [refreshKey])

  function toggleTemplate(name) {
    setPicked((cur) => cur.includes(name) ? cur.filter((x) => x !== name) : cur.concat([name]))
  }

  async function submit() {
    setBusy(true); setActError(null); setNotice(null)
    const body = {
      positioning: String(form.positioning || '').trim() || null,
      audience: String(form.audience || '').trim() || null,
      platforms: String(form.platforms || '').split(/[,，]/).map((x) => x.trim()).filter(Boolean),
      templates: picked,
    }
    try {
      try {
        await tbApi('/profile/onboarding', { method: 'POST', body })
      } catch (err) {
        const code = err && err.code ? String(err.code) : ''
        if (code !== 'HTTP_404' && code !== 'HTTP_405') throw err
        await tbApi('/profile', { method: 'PUT', body: { positioning: body.positioning, audience: body.audience, platforms: body.platforms } })
      }
      setNotice(t('positioning.onboarding.done'))
      if (typeof onDone === 'function') onDone()
    } catch (e) { setActError(e) } finally { setBusy(false) }
  }

  const pTemplates = templates.filter((x) => x && x.name)
  return tbEl('div', { className: 'tb-card tb-onboarding', 'data-topicbar-panel': 'onboarding' },
    tbEl('div', { className: 'tb-toolbar' },
      tbEl('strong', null, t('positioning.onboarding.title')),
      tbEl('button', { className: 'tb-btn', type: 'button', onClick: onCancel }, t('positioning.onboarding.cancel'))),
    tbEl('div', { className: 'tb-muted' }, t('positioning.onboarding.desc')),
    tbEl('ol', { className: 'tb-steps' },
      tbEl('li', { className: step === 0 ? 'tb-step tb-step-active' : 'tb-step' }, t('positioning.onboarding.step.profile')),
      tbEl('li', { className: step === 1 ? 'tb-step tb-step-active' : 'tb-step' }, t('positioning.onboarding.step.platforms')),
      tbEl('li', { className: step === 2 ? 'tb-step tb-step-active' : 'tb-step' }, t('positioning.onboarding.step.domains'))),
    step === 0 ? tbEl('div', null,
      tbEl('input', { className: 'tb-input', 'aria-label': t('positioning.profile.positioning'), placeholder: t('positioning.profile.positioningPh'), value: form.positioning, onChange: (e) => setForm({ ...form, positioning: e.target.value }) }),
      tbEl('input', { className: 'tb-input', 'aria-label': t('positioning.profile.audience'), placeholder: t('positioning.profile.audiencePh'), value: form.audience, onChange: (e) => setForm({ ...form, audience: e.target.value }) }))
      : step === 1 ? tbEl('div', null,
        tbEl('input', { className: 'tb-input', 'aria-label': t('positioning.profile.platforms'), placeholder: t('positioning.onboarding.platformsPh'), value: form.platforms, onChange: (e) => setForm({ ...form, platforms: e.target.value }) }))
      : tbEl('div', null,
        !pTemplates.length ? tbEl('div', { className: 'tb-muted' }, t('positioning.onboarding.noTemplates'))
          : tbEl('div', { className: 'tb-checkbox-list' }, pTemplates.map((tpl) => tbEl('label', { className: 'tb-muted tb-checkbox', key: tpl.name },
            tbEl('input', { type: 'checkbox', checked: picked.includes(tpl.name), onChange: () => toggleTemplate(tpl.name) }),
            ' ' + tpl.name + (tpl.rule ? ' · ' + tpl.rule : ''))))),
    actError ? tbEl('div', { className: 'tb-error', role: 'alert' }, t('positioning.onboarding.error') + ' ' + tbErrorText(t, actError)) : null,
    notice ? tbEl('div', { className: 'tb-ok', role: 'status' }, notice) : null,
    tbEl('div', { className: 'tb-toolbar' },
      tbEl('button', { className: 'tb-btn', type: 'button', disabled: step === 0, onClick: () => setStep((s) => Math.max(0, s - 1)) }, t('positioning.onboarding.prev')),
      step < 2 ? tbEl('button', { className: 'tb-btn', 'data-active': 'true', type: 'button', onClick: () => setStep((s) => Math.min(2, s + 1)) }, t('positioning.onboarding.next'))
        : tbEl('button', { className: 'tb-btn', 'data-active': 'true', type: 'button', disabled: busy, onClick: submit }, busy ? t('positioning.onboarding.submitting') : t('positioning.onboarding.submit'))),
  )
}

function PositioningPage(props) {
  const { t, refreshKey, onDataChanged } = props
  const [onboarding, setOnboarding] = React.useState(false)
  const [nonce, setNonce] = React.useState(0)
  const [profile, setProfile] = React.useState(null)
  const [profileVersion, setProfileVersion] = React.useState(0)

  React.useEffect(() => {
    let alive = true
    tbApi('/profile').then((res) => { if (alive) { setProfile(tbNormalizeProfilePayload(res)); setProfileVersion((x) => x + 1) } }).catch(() => {})
    return () => { alive = false }
  }, [refreshKey, nonce])

  function changed() {
    setNonce((x) => x + 1)
    if (typeof onDataChanged === 'function') onDataChanged()
  }

  return tbEl('div', { 'data-topicbar-page': 'positioning' },
    tbEl('h2', { className: 'tb-page-title' }, t('page.positioning')),
    tbEl('div', { className: 'tb-muted' }, t('positioning.subtitle')),
    tbEl('div', { className: 'tb-toolbar' },
      tbEl('button', { className: 'tb-btn', type: 'button', 'aria-expanded': onboarding, onClick: () => setOnboarding((v) => !v) },
        onboarding ? t('positioning.onboarding.cancel') : t('positioning.onboarding.open'))),
    onboarding ? React.createElement(PositioningOnboardingPanel, {
      t, defaultProfile: profile, refreshKey: refreshKey + nonce,
      onCancel: () => setOnboarding(false),
      onDone: () => { setOnboarding(false); changed() },
    }) : null,
    React.createElement(PositioningProfilePanel, { t, refreshKey: refreshKey + nonce, onDataChanged: changed }),
    React.createElement(DomainsPanel, { t, refreshKey: refreshKey + nonce, onDataChanged: changed }),
    React.createElement(PositioningRulesPanel, { t, refreshKey: refreshKey + nonce, onDataChanged: changed }),
    React.createElement(PositioningFeedbackPanel, { t, refreshKey: refreshKey + nonce }),
  )
}



// ===== v7 accounts panel =====
// ---- v7 账号 / 对标：方向基线、账号分析、找对标 ----
function tbOwnArticlesCount(ownArticles) {
  const oa = ownArticles && typeof ownArticles === 'object' ? ownArticles : null
  if (!oa) return null
  if (Number.isFinite(Number(oa.total))) return Number(oa.total)
  const a = (oa.fromAccounts && Number.isFinite(Number(oa.fromAccounts.count))) ? Number(oa.fromAccounts.count) : 0
  const m = (oa.fromMaterials && Number.isFinite(Number(oa.fromMaterials.count))) ? Number(oa.fromMaterials.count) : 0
  if (!oa.fromAccounts && !oa.fromMaterials) return null
  return a + m
}

function tbBaselineWorksCount(entry) {
  if (!entry || typeof entry !== 'object') return null
  for (const key of ['worksCount', 'sampleSize', 'workCount', 'works']) {
    const v = entry[key]
    if (Array.isArray(v)) return v.length
    if (Number.isFinite(Number(v))) return Number(v)
  }
  return null
}

function BaselineCard(props) {
  const { t, refreshKey, ownCount } = props
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState(null)
  const [baseline, setBaseline] = React.useState(null)
  const [nonce, setNonce] = React.useState(0)
  React.useEffect(() => {
    let alive = true
    setLoading(true)
    setError(null)
    tbApi('/accounts/baseline').then((data) => {
      if (!alive) return
      setBaseline(data && typeof data === 'object' ? data : {})
      setLoading(false)
    }).catch((err) => {
      if (!alive) return
      setError(err)
      setLoading(false)
    })
    return () => { alive = false }
  }, [refreshKey, nonce])

  const b = baseline || {}
  const interactions = b.interactions && typeof b.interactions === 'object' ? b.interactions : {}
  const cadence = b.cadence && typeof b.cadence === 'object' ? b.cadence : {}
  const topTerms = Array.isArray(b.topTerms) ? b.topTerms : []
  const accounts = Array.isArray(b.accounts) ? b.accounts : []
  const perf = b.performanceProfile && typeof b.performanceProfile === 'object' ? b.performanceProfile : null
  const legacySampleSize = Number.isFinite(Number(b.sampleSize)) ? Number(b.sampleSize) : 0
  const perfSampleSize = perf && Number.isFinite(Number(perf.sampleSize)) ? Number(perf.sampleSize) : legacySampleSize
  const validInteractionCount = perf && Number.isFinite(Number(perf.validInteractionCount)) ? Number(perf.validInteractionCount) : (perfSampleSize > 0 ? perfSampleSize : 0)
  const validViewsCount = perf && Number.isFinite(Number(perf.validViewsCount)) ? Number(perf.validViewsCount) : null
  const hasAnyMetrics = perf ? perfSampleSize > 0 : legacySampleSize > 0
  const hasInteractions = perf ? validInteractionCount > 0 : legacySampleSize > 0
  const displaySample = perf ? perfSampleSize : legacySampleSize
  const sampleSize = hasAnyMetrics ? Math.max(displaySample, 1) : 0

  return tbEl('div', { className: 'tb-card', 'data-topicbar-baseline': 'true' },
    tbEl('div', { className: 'tb-section-title' }, t('accounts.baseline.title')),
    tbEl('div', { className: 'tb-muted tb-sub' }, t('accounts.baseline.subtitle')),
    loading ? tbEl('div', { className: 'tb-muted' }, t('accounts.baseline.loading')) : null,
    error ? tbEl('div', null,
      tbEl('div', { className: 'tb-error' }, tbErrorText(t, error, 'accounts.baseline.error')),
      tbEl('button', { type: 'button', className: 'tb-btn', onClick: () => setNonce((x) => x + 1) }, t('accounts.baseline.retry')),
    ) : null,
    !loading && !error && sampleSize === 0 && legacySampleSize === 0 ? tbEl('div', { className: 'tb-muted' }, t('accounts.baseline.empty')) : null,
    !loading && !error && (sampleSize > 0 || legacySampleSize > 0) ? tbEl('div', null,
      tbEl('div', { className: 'tb-metrics' },
        tbEl('div', null, tbEl('div', { className: 'tb-metric-label' }, t('accounts.baseline.sample')), tbEl('div', { className: 'tb-metric-value' }, String(displaySample))),
        tbEl('div', null, tbEl('div', { className: 'tb-metric-label' }, t('accounts.baseline.avg')), tbEl('div', { className: 'tb-metric-value' }, hasInteractions ? tbFormatNumber(interactions.mean !== undefined ? interactions.mean : b.avgInteractions) : '—')),
        tbEl('div', null, tbEl('div', { className: 'tb-metric-label' }, t('accounts.baseline.median')), tbEl('div', { className: 'tb-metric-value' }, hasInteractions ? tbFormatNumber(interactions.median) : '—')),
        tbEl('div', null, tbEl('div', { className: 'tb-metric-label' }, t('accounts.baseline.cadence')),
          tbEl('div', { className: 'tb-metric-value' }, cadence.avgIntervalDays !== undefined && cadence.avgIntervalDays !== null ? formatText(t('accounts.baseline.cadenceDays'), { days: tbFormatNumber(cadence.avgIntervalDays) }) : '—')),
      ),
      perf ? tbEl('div', { className: 'tb-muted tb-sub' }, '总体有效 ' + perfSampleSize + ' 条 · 互动有效 ' + validInteractionCount + ' 条' + (validViewsCount !== null ? ' · 播放有效 ' + validViewsCount + ' 条' : '')) : null,
      topTerms.length ? tbEl('div', { className: 'tb-sub' },
        tbEl('div', { className: 'tb-metric-label' }, t('accounts.baseline.terms')),
        tbEl('div', { className: 'tb-chip-row', style: { display: 'flex', flexWrap: 'wrap', gap: '6px' } }, topTerms.slice(0, 12).map((term, i) => {
          const label = typeof term === 'string' ? term : String((term && (term.term || term.text)) || '')
          const count = term && typeof term === 'object' && term.count !== undefined ? ' ×' + term.count : ''
          return tbEl('span', { key: 'term-' + i, className: 'tb-chip' }, label + count)
        })),
      ) : null,
      accounts.length ? tbEl('div', { className: 'tb-sub' },
        tbEl('div', { className: 'tb-metric-label' }, t('accounts.baseline.accounts')),
        tbEl('div', { className: 'tb-settings-list' }, accounts.map((entry, i) => {
          const e = entry && typeof entry === 'object' ? entry : {}
          const works = tbBaselineWorksCount(e)
          return tbEl('div', { key: 'baseline-acc-' + i, className: 'tb-settings-item' },
            tbEl('span', { className: 'tb-settings-grow' }, [tbPlatformName(t, e.platform), e.name || e.handle || e.accountId || ''].filter(Boolean).join(' · ')),
            works !== null ? tbEl('span', { className: 'tb-muted' }, formatText(t('accounts.analysis.workCount'), { n: works })) : null,
          )
        })),
      ) : null,
      ownCount !== null && ownCount !== undefined ? tbEl('div', { className: 'tb-muted tb-sub' }, formatText(t('accounts.baseline.ownCount'), { n: ownCount })) : null,
    ) : null,
  )
}

function tbAnalysisSummary(result) {
  const r = result && typeof result === 'object' ? result : {}
  const nested = r.analysis && typeof r.analysis === 'object' ? r.analysis : {}
  const merged = Object.assign({}, r, nested)
  const interactions = merged.interactions && typeof merged.interactions === 'object' ? merged.interactions : {}
  const viral = merged.viral && typeof merged.viral === 'object' ? merged.viral : {}
  const cadence = merged.cadence && typeof merged.cadence === 'object' ? merged.cadence : {}
  return {
    raw: r,
    sampleSize: Number.isFinite(Number(merged.sampleSize)) ? Number(merged.sampleSize) : (Number.isFinite(Number(r.sampleSize)) ? Number(r.sampleSize) : 0),
    insufficient: Boolean(r.insufficient) || merged.insufficient === true,
    generatedAt: r.generatedAt || merged.generatedAt || null,
    cached: r.cached === true,
    interactions,
    distribution: Array.isArray(viral.distribution) ? viral.distribution : [],
    viralCounts: viral.counts && typeof viral.counts === 'object' ? viral.counts : {},
    viralCount: Number.isFinite(Number(viral.viralCount)) ? Number(viral.viralCount) : null,
    topWorks: Array.isArray(merged.topWorks) ? merged.topWorks : [],
    topTerms: Array.isArray(merged.topTerms) ? merged.topTerms : [],
    topicClusters: Array.isArray(merged.topicClusters) ? merged.topicClusters : [],
    cadence,
    insights: Array.isArray(merged.insights) ? merged.insights : [],
  }
}

function AccountAnalysisPanel(props) {
  const { t, account } = props
  const [loading, setLoading] = React.useState(false)
  const [refreshing, setRefreshing] = React.useState(false)
  const [error, setError] = React.useState(null)
  const [result, setResult] = React.useState(null)
  const alive = React.useRef(true)
  React.useEffect(() => {
    alive.current = true
    return () => { alive.current = false }
  }, [])

  function run(force) {
    if (!account || !account.id) return
    if (force) setRefreshing(true); else setLoading(true)
    setError(null)
    tbApi('/accounts/' + encodeURIComponent(account.id) + '/analyze', { method: 'POST', body: force ? { refresh: true } : {} })
      .then((data) => {
        if (!alive.current) return
        setResult(data && typeof data === 'object' ? data : {})
        setLoading(false)
        setRefreshing(false)
      })
      .catch((err) => {
        if (!alive.current) return
        setError(err)
        setLoading(false)
        setRefreshing(false)
      })
  }

  const s = result ? tbAnalysisSummary(result) : null
  return tbEl('div', { className: 'tb-account-analysis', 'data-account-analysis': account && account.id ? String(account.id) : '' },
    tbEl('div', { className: 'tb-toolbar' },
      tbEl('button', { type: 'button', className: 'tb-btn', disabled: loading || refreshing, onClick: () => run(false) },
        loading ? t('accounts.analysis.analyzing') : t('accounts.analysis.analyze')),
      result ? tbEl('button', { type: 'button', className: 'tb-btn', disabled: loading || refreshing, onClick: () => run(true) },
        refreshing ? t('accounts.analysis.analyzing') : t('accounts.analysis.refresh')) : null,
    ),
    error ? tbEl('div', { className: 'tb-error' }, tbErrorText(t, error, 'accounts.analysis.error')) : null,
    s ? tbEl('div', { className: 'tb-analysis-result' },
      tbEl('div', { className: 'tb-muted tb-sub' },
        (s.cached ? t('accounts.analysis.cached') : t('accounts.analysis.fresh'))
        + (s.generatedAt ? ' · ' + t('accounts.analysis.generatedAt') + ' ' + tbFormatDate(s.generatedAt) : '')
        + ' · ' + t('accounts.analysis.sampleSize') + ' ' + String(s.sampleSize)),
      s.insufficient || s.sampleSize < 3
        ? tbEl('div', { className: 'tb-notice' }, formatText(t('accounts.analysis.insufficient'), { n: s.sampleSize }))
        : null,
      s.sampleSize > 0 ? tbEl('div', { className: 'tb-metrics' },
        tbEl('div', null, tbEl('div', { className: 'tb-metric-label' }, t('accounts.analysis.median')), tbEl('div', { className: 'tb-metric-value' }, tbFormatNumber(s.interactions.median))),
        tbEl('div', null, tbEl('div', { className: 'tb-metric-label' }, t('accounts.analysis.mean')), tbEl('div', { className: 'tb-metric-value' }, tbFormatNumber(s.interactions.mean))),
        tbEl('div', null, tbEl('div', { className: 'tb-metric-label' }, t('accounts.analysis.max')), tbEl('div', { className: 'tb-metric-value' }, tbFormatNumber(s.interactions.max))),
        tbEl('div', null, tbEl('div', { className: 'tb-metric-label' }, t('accounts.analysis.cadence')),
          tbEl('div', { className: 'tb-metric-value' }, s.cadence.avgIntervalDays !== undefined && s.cadence.avgIntervalDays !== null ? formatText(t('accounts.analysis.cadenceDays'), { days: tbFormatNumber(s.cadence.avgIntervalDays) }) : t('accounts.analysis.cadenceNone'))),
      ) : null,
      s.distribution.length || Object.keys(s.viralCounts).length ? tbEl('div', { className: 'tb-sub' },
        tbEl('div', { className: 'tb-metric-label' }, t('accounts.analysis.viral')),
        tbEl('div', { className: 'tb-chip-row', style: { display: 'flex', flexWrap: 'wrap', gap: '6px' } }, (s.distribution.length
          ? s.distribution.map((d) => ({ level: d.level, count: d.count }))
          : Object.keys(s.viralCounts).map((k) => ({ level: k, count: s.viralCounts[k] }))
        ).map((d, i) => tbEl('span', { key: 'viral-' + i, className: 'tb-chip' }, String(d.level || '') + ' ×' + String(d.count === undefined ? 0 : d.count)))),
      ) : null,
      s.topTerms.length ? tbEl('div', { className: 'tb-sub' },
        tbEl('div', { className: 'tb-metric-label' }, t('accounts.analysis.topTerms')),
        tbEl('div', { className: 'tb-chip-row', style: { display: 'flex', flexWrap: 'wrap', gap: '6px' } }, s.topTerms.slice(0, 12).map((term, i) => tbEl('span', { key: 'aterm-' + i, className: 'tb-chip' },
          (typeof term === 'string' ? term : String((term && (term.term || term.text)) || '')) + (term && term.count !== undefined ? ' ×' + term.count : '')))),
      ) : null,
      s.topicClusters.length ? tbEl('div', { className: 'tb-sub' },
        tbEl('div', { className: 'tb-metric-label' }, t('accounts.analysis.topicClusters')),
        tbEl('div', { className: 'tb-settings-list' }, s.topicClusters.slice(0, 8).map((cluster, i) => {
          const terms = Array.isArray(cluster && cluster.terms) ? cluster.terms.join(' ') : String((cluster && (cluster.term || cluster.label)) || '')
          const count = cluster && (cluster.workCount !== undefined ? cluster.workCount : cluster.count)
          return tbEl('div', { key: 'cluster-' + i, className: 'tb-settings-item' },
            tbEl('span', { className: 'tb-settings-grow' }, terms || '—'),
            count !== undefined ? tbEl('span', { className: 'tb-muted' }, '×' + String(count)) : null)
        })),
      ) : null,
      s.topWorks.length ? tbEl('div', { className: 'tb-sub' },
        tbEl('div', { className: 'tb-metric-label' }, t('accounts.analysis.topWorks')),
        tbEl('div', { className: 'tb-settings-list' }, s.topWorks.slice(0, 8).map((w, i) => {
          const work = w && typeof w === 'object' ? w : {}
          return tbEl('div', { key: 'topwork-' + i, className: 'tb-settings-item' },
            work.url ? tbEl('a', { href: work.url, target: '_blank', rel: 'noreferrer', className: 'tb-settings-grow' }, work.title || work.url)
              : tbEl('span', { className: 'tb-settings-grow' }, work.title || '—'),
            tbEl('span', { className: 'tb-muted' }, [work.level || '', work.interactions !== undefined ? t('accounts.analysis.interactions') + ' ' + tbFormatNumber(work.interactions) : ''].filter(Boolean).join(' · ')))
        })),
      ) : null,
      s.insights.length ? tbEl('div', { className: 'tb-sub' },
        tbEl('div', { className: 'tb-metric-label' }, t('accounts.analysis.insights')),
        tbEl('ul', { className: 'tb-list' }, s.insights.map((line, i) => tbEl('li', { key: 'insight-' + i }, String(line)))),
      ) : null,
    ) : null,
  )
}

function DiscoverAccountsPanel(props) {
  const { t, onAdded, onOpenAccounts } = props
  const [platforms, setPlatforms] = React.useState('')
  const [keywords, setKeywords] = React.useState('')
  const [limit, setLimit] = React.useState('10')
  const [loading, setLoading] = React.useState(false)
  const [error, setError] = React.useState(null)
  const [result, setResult] = React.useState(null)
  const [notice, setNotice] = React.useState('')
  const [adding, setAdding] = React.useState('')
  const [addErrors, setAddErrors] = React.useState({})
  const [addedKeys, setAddedKeys] = React.useState({})
  const alive = React.useRef(true)
  React.useEffect(() => {
    alive.current = true
    return () => { alive.current = false }
  }, [])

  function search() {
    const params = []
    const p = platforms.split(/[,，\s]+/).map((x) => x.trim()).filter(Boolean).join(',')
    // 方案 §5.5：每平台每次调用只发 1 条查询 → 多个关键词合成一条查询文本。
    const k = keywords.split(/[,，\s]+/).map((x) => x.trim()).filter(Boolean).join(' ')
    const lim = Math.max(1, Math.min(50, Number(limit) || 10))
    if (p) params.push('platforms=' + encodeURIComponent(p))
    if (k) params.push('keyword=' + encodeURIComponent(k))
    params.push('limit=' + encodeURIComponent(String(lim)))
    setLoading(true)
    setError(null)
    setNotice('')
    tbApi('/accounts/discover?' + params.join('&')).then((data) => {
      if (!alive.current) return
      setResult(data && typeof data === 'object' ? data : { candidates: [], platformStatuses: [] })
      setLoading(false)
    }).catch((err) => {
      if (!alive.current) return
      setError(err)
      setLoading(false)
    })
  }

  function addCandidate(candidate) {
    const c = candidate && typeof candidate === 'object' ? candidate : {}
    const key = String(c.platform || '') + '|' + String(c.authorId || c.authorName || '')
    // 方案 §5.5：可添加目标是 addInput（平台账号 id/handle），可直接交给 accounts.add。
    const addInput = String(c.addInput || '')
    const legacyUrl = Array.isArray(c.sampleWorks) && c.sampleWorks[0] ? c.sampleWorks[0].url : null
    if (!addInput && !legacyUrl) return
    setAdding(key)
    setAddErrors((prev) => { const next = Object.assign({}, prev); delete next[key]; return next })
    const body = addInput
      ? { platform: c.platform, handle: addInput, role: 'benchmark' }
      : { platform: c.platform, url: legacyUrl, role: 'benchmark' }
    tbApi('/accounts', { method: 'POST', body }).then(() => {
      if (!alive.current) return
      setAdding('')
      setAddedKeys((prev) => Object.assign({}, prev, { [key]: true }))
      setNotice(formatText(t('accounts.discover.added'), { n: 1 }))
      if (typeof onAdded === 'function') onAdded()
    }).catch((err) => {
      if (!alive.current) return
      setAdding('')
      setAddErrors((prev) => Object.assign({}, prev, { [key]: err }))
    })
  }

  const candidates = Array.isArray(result && result.candidates) ? result.candidates : []
  const rawStatuses = result && result.platformStatuses ? result.platformStatuses : []
  // 平台状态为数组（方案 §5.5）；兼容旧的对象形态。
  const statusList = Array.isArray(rawStatuses)
    ? rawStatuses
    : (rawStatuses && typeof rawStatuses === 'object'
      ? Object.keys(rawStatuses).map((p) => ({ platform: p, ...(rawStatuses[p] && typeof rawStatuses[p] === 'object' ? rawStatuses[p] : {}) }))
      : [])
  const statusLabel = (status) => t('accounts.discover.status.' + (['ok', 'empty', 'cooling', 'not_logged_in', 'failed', 'unsupported'].includes(String(status)) ? String(status) : 'failed'))

  return tbEl('div', { 'data-topicbar-accounts-discover': 'true' },
    tbEl('div', { className: 'tb-card' },
      tbEl('div', { className: 'tb-muted tb-sub' }, t('accounts.discover.subtitle')),
      tbEl('div', { className: 'tb-toolbar' },
        tbEl('input', { className: 'tb-input', placeholder: t('accounts.discover.platformsPh'), 'aria-label': t('accounts.discover.platforms'), value: platforms, onChange: (e) => setPlatforms(e.target.value) }),
        tbEl('input', { className: 'tb-input', placeholder: t('accounts.discover.keywordsPh'), 'aria-label': t('accounts.discover.keywords'), value: keywords, onChange: (e) => setKeywords(e.target.value) }),
        tbEl('input', { className: 'tb-input', style: { width: '72px' }, type: 'number', min: '1', max: '50', 'aria-label': t('accounts.discover.limit'), value: limit, onChange: (e) => setLimit(e.target.value) }),
        tbEl('button', { type: 'button', className: 'tb-btn', 'data-active': 'true', disabled: loading, onClick: search }, loading ? t('accounts.discover.searching') : t('accounts.discover.search')),
      ),
      !result && !loading && !error ? tbEl('div', { className: 'tb-muted' }, t('accounts.discover.hint')) : null,
      loading ? tbEl('div', { className: 'tb-muted' }, t('accounts.discover.loading')) : null,
      error ? tbEl('div', { className: 'tb-error' }, tbErrorText(t, error, 'accounts.discover.error')) : null,
      notice ? tbEl('div', { className: 'tb-notice', role: 'status' }, notice) : null,
      statusList.length ? tbEl('div', { className: 'tb-sub' },
        tbEl('div', { className: 'tb-metric-label' }, t('accounts.discover.status')),
        tbEl('div', { className: 'tb-chip-row', style: { display: 'flex', flexWrap: 'wrap', gap: '6px' } }, statusList.map((st, si) => {
          const s = st && typeof st === 'object' ? st : {}
          const p = String(s.platform || '')
          return tbEl('span', { key: 'pstatus-' + si + '-' + p, className: 'tb-chip', title: s.message ? String(s.message) : undefined },
            tbPlatformName(t, p) + ' · ' + statusLabel(s.status) + (s.cached ? ' · ' + t('accounts.discover.status.cached') : ''))
        })),
        (() => {
          const notLogged = statusList.filter((st) => st && st.status === 'not_logged_in').map((st) => tbPlatformName(t, String(st.platform || '')))
          if (!notLogged.length) return null
          return tbEl('div', { className: 'tb-notice', role: 'status', 'data-login-hint': 'discover', style: { marginTop: '6px' } },
            tbEl('span', null, formatText(t('login.discoverNotLoggedInHint'), { platforms: notLogged.join('、') })),
            onOpenAccounts ? tbEl('button', { type: 'button', className: 'tb-btn', style: { marginLeft: '8px' }, onClick: onOpenAccounts }, t('login.goAccounts')) : null,
          )
        })(),
      ) : null,
    ),
    result && !loading && candidates.length === 0 ? tbEl('div', { className: 'tb-muted tb-sub' }, t('accounts.discover.empty')) : null,
    candidates.length ? tbEl('div', { className: 'tb-sub' },
      tbEl('div', { className: 'tb-muted' }, formatText(t('accounts.discover.total'), { n: candidates.length })),
      tbEl('div', { className: 'tb-account-grid' }, candidates.map((cand, i) => {
        const c = cand && typeof cand === 'object' ? cand : {}
        const key = String(c.platform || '') + '|' + String(c.authorId || c.authorName || '')
        const isAdded = c.added === true || Boolean(addedKeys[key])
        const samples = Array.isArray(c.topWorks) ? c.topWorks : (Array.isArray(c.sampleWorks) ? c.sampleWorks : [])
        const addErr = addErrors[key]
        const worksCount = c.postCount !== undefined
          ? c.postCount
          : (c.worksCount !== undefined ? c.worksCount : (c.workCount !== undefined ? c.workCount : samples.length))
        const reasonList = Array.isArray(c.reasons)
          ? c.reasons.map((x) => String(x ?? '')).filter(Boolean)
          : (c.reason ? [String(c.reason)] : [])
        return tbEl('div', { key: 'cand-' + i, className: 'tb-card', 'data-discover-candidate': key },
          tbEl('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' } },
            tbEl('span', { className: 'tb-chip' }, tbPlatformName(t, c.platform)),
            tbEl('span', null, String(c.authorName || c.authorId || '—')),
            tbEl('span', { className: 'tb-muted' }, formatText(t('accounts.discover.worksCount'), { n: worksCount })),
          ),
          reasonList.length ? tbEl('div', { className: 'tb-muted' }, t('accounts.discover.reason') + '：' + reasonList.join('；')) : null,
          samples.length ? tbEl('div', { className: 'tb-sub' },
            tbEl('div', { className: 'tb-metric-label' }, t('accounts.discover.sampleWorks')),
            tbEl('ul', { className: 'tb-list' }, samples.slice(0, 5).map((w, wi) => {
              const work = w && typeof w === 'object' ? w : { title: String(w) }
              return tbEl('li', { key: 'sw-' + wi }, work.url
                ? tbEl('a', { href: work.url, target: '_blank', rel: 'noreferrer' }, work.title || work.url)
                : (work.title || '—'))
            })),
          ) : null,
          tbEl('div', { className: 'tb-toolbar' },
            isAdded
              ? tbEl('span', { className: 'tb-chip', 'data-state': 'ok' }, t('accounts.discover.addedOne'))
              : (c.addable && (c.addInput || c.target))
                ? tbEl('button', { type: 'button', className: 'tb-btn', disabled: adding === key, onClick: () => addCandidate(c) }, adding === key ? t('accounts.discover.adding') : t('accounts.discover.add'))
                : tbEl('span', { className: 'tb-muted' }, (c.needs_profile_url || c.addReason === 'needs_profile_url') ? t('accounts.discover.needsProfileUrl') : t('accounts.discover.cannotAdd')),
          ),
          addErr ? tbEl('div', { className: 'tb-error' }, tbErrorText(t, addErr, 'accounts.discover.addError')) : null,
        )
      })),
    ) : null,
  )
}

function AccountsHomePage(props) {
  const { t, refreshKey } = props
  const [nonce, setNonce] = React.useState(0)
  const [ownCount, setOwnCount] = React.useState(null)

  React.useEffect(() => {
    let alive = true
    tbApi('/topics/context?windowHours=72').then((data) => {
      if (!alive) return
      setOwnCount(tbOwnArticlesCount(data && data.ownArticles))
    }).catch(() => { if (alive) setOwnCount(null) })
    return () => { alive = false }
  }, [refreshKey, nonce])

  return tbEl('div', { 'data-topicbar-page': 'accounts' },
    tbEl('h2', { className: 'tb-page-title' }, t('page.accounts')),
    tbEl('div', { className: 'tb-sub tb-muted' }, t('accounts.subtitle')),
    tbEl(BaselineCard, { t, refreshKey: refreshKey + ':' + nonce, ownCount }),
    tbEl(MyAccountsPanel, { t, refreshKey: refreshKey + ':' + nonce }),
  )
}

function BenchmarksAccountsPage(props) {
  const { t, refreshKey, onOpenAccounts } = props
  const [tab, setTab] = React.useState('following')
  const [nonce, setNonce] = React.useState(0)

  return tbEl('div', { 'data-topicbar-page': 'benchmarks' },
    tbEl('h2', { className: 'tb-page-title' }, t('page.benchmarks')),
    tbEl('div', { className: 'tb-sub tb-muted' }, t('benchmarks.subtitle')),
    tbEl('div', { className: 'tb-tabs', role: 'tablist' },
      ['following', 'discover'].map((k) => tbEl('button', {
        key: k, type: 'button', role: 'tab', 'aria-selected': tab === k,
        className: 'tb-tab',
        'data-accounts-tab': k,
        onClick: () => setTab(k),
      }, t('accounts.tab.' + k)))),
    tab === 'following' ? tbEl('div', null,
      tbEl(BenchmarksPanel, { t, refreshKey: refreshKey + ':' + nonce }),
    ) : null,
    tab === 'discover' ? tbEl(DiscoverAccountsPanel, {
      t,
      onAdded: () => setNonce((x) => x + 1),
      onOpenAccounts,
    }) : null,
  )
}

function TopicBarApp(ctx) {
  function App() {
    useLocaleTick(ctx)
    const t = ctx.locale.bind(NS)
    const [page, setPage] = React.useState('discover')
    const [query, setQuery] = React.useState('')
    const [refreshKey, setRefreshKey] = React.useState(0)
    const [focusTab, setFocusTab] = React.useState(null)
    const [focusNonce, setFocusNonce] = React.useState(0)
    const [unreadTotal, setUnreadTotal] = React.useState(0)
    const [quickOpen, setQuickOpen] = React.useState(false)
    const [offline, setOffline] = React.useState(() => typeof navigator !== 'undefined' && navigator.onLine === false)
    React.useEffect(() => {
      const update = () => setOffline(typeof navigator !== 'undefined' && navigator.onLine === false)
      const onKeyDown = (e) => {
        if ((e.ctrlKey || e.metaKey) && !e.altKey && String(e.key || '').toLowerCase() === 'k') {
          e.preventDefault()
          setQuickOpen((v) => !v)
        }
      }
      if (typeof window !== 'undefined') {
        window.addEventListener('online', update)
        window.addEventListener('offline', update)
        window.addEventListener('keydown', onKeyDown)
        update()
      }
      return () => {
        if (typeof window !== 'undefined') {
          window.removeEventListener('online', update)
          window.removeEventListener('offline', update)
          window.removeEventListener('keydown', onKeyDown)
        }
      }
    }, [])
    const go = (p) => () => setPage(p)
    const openAccounts = () => setPage('accounts')
    const pageTitle = page === 'settings' ? t('page.settings') : t('page.' + page)
    let body
    if (page === 'settings') body = React.createElement(SettingsPage, { t, refreshKey })
    else if (page === 'discover') body = React.createElement(DiscoverPage, {
      t, query, refreshKey, offline, focusTab, focusNonce,
      onUnreadChange: (n) => setUnreadTotal(Number(n) || 0),
      onDataChanged: () => setRefreshKey((x) => x + 1),
      onOpenAccounts: openAccounts,
    })
    else if (page === 'library') body = React.createElement(LibraryPage, { t, refreshKey, offline })
    else if (page === 'topics') body = React.createElement(TopicsPage, { t, refreshKey })
    else if (page === 'benchmarks') body = React.createElement(BenchmarksAccountsPage, { t, refreshKey, onOpenAccounts: openAccounts })
    else if (page === 'accounts') body = React.createElement(AccountsHomePage, { t, refreshKey })
    else if (page === 'positioning') body = React.createElement(PositioningPage, {
      t, refreshKey, onDataChanged: () => setRefreshKey((x) => x + 1),
    })
    else body = React.createElement('div', { 'data-topicbar-page': page, 'key': page + refreshKey },
      React.createElement('h2', { className: 'tb-page-title' }, pageTitle),
      React.createElement('div', { className: 'tb-card' }, React.createElement('div', { className: 'tb-muted' }, t('placeholder.soon'))),
    )
    return React.createElement('div', { id: 'dsh-topicbar-root', 'data-topicbar-root': 'true' },
      React.createElement(TopBar, {
        t, page, setPage, query, setQuery,
        onRefresh: () => setRefreshKey((x) => x + 1),
        onSettings: go('settings'),
        onSearch: () => { setPage('discover'); setFocusTab('search'); setFocusNonce((x) => x + 1) },
      }),
      offline ? React.createElement('div', { className: 'tb-offline', role: 'status', 'data-topicbar-offline': 'true' }, t('app.offline')) : null,
      React.createElement('div', { className: 'tb-body' },
        React.createElement('nav', { className: 'tb-nav', 'aria-label': t('meta.title') },
          NAV_ITEMS.map(([id, key]) => React.createElement('button', { key: id, className: 'tb-nav-item', 'data-active': String(page === id), 'aria-current': page === id ? 'page' : undefined, onClick: go(id) }, t(key) + (id === 'discover' && unreadTotal > 0 ? ' (' + unreadTotal + ')' : ''))),
        ),
        React.createElement('main', { className: 'tb-content' }, body),
      ),
      React.createElement(QuickCommandPalette, {
        t, open: quickOpen, onClose: () => setQuickOpen(false),
        onSubmitSearch: (kw) => { setQuery(kw); setPage('discover'); setFocusTab('search'); setFocusNonce((x) => x + 1) },
        onOpenLibrary: () => { setPage('library'); setRefreshKey((x) => x + 1) },
      }),
    )
  }
  return App
}

exports.inject = ['slots', 'locale']

exports.__test = {
  markdownTokens,
  tbApi,
  tbErrorText,
  tbCreateRequestGate,
  SettingsPage,
  zh,
  en,
  NAV_ITEMS,
  tbBuildIdeationPrompt,
  tbExtractTemplates,
  tbCountOf,
  tbListOf,
  tbMarkDomainHit,
  tbDomainStatusLabel,
  tbDomainStateLabel,
  tbRefreshedCount,
  tbDupTopicId,
  tbDupTopicTitle,
  tbCandidateEvidence,
  tbCandidateBriefText,
  tbNormalizeProfilePayload,
  tbOwnArticlesCount,
  tbBaselineWorksCount,
  tbAnalysisSummary,
  tbIsHttpUrl,
  tbClassifyQuickInput,
  tbDomainLoginSkippedList,
  tbPrepareBatchImportFiles,
  QuickCommandPalette,
}

exports.apply = function apply(ctx) {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'topicbar: locale')
  ctx.effect(() => {
    const el = document.createElement('style')
    el.id = 'dsh-topicbar-style'
    el.textContent = CSS
    document.head.appendChild(el)
    return () => { el.remove() }
  }, 'topicbar: styles')
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist', id: 'topicbar', order: 40,
    label: () => ctx.locale.bind(NS)('meta.title'),
  }, TopicBarIcon))
  ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main', key: 'topicbar', locale: NS,
  }, TopicBarApp(ctx)))
}
