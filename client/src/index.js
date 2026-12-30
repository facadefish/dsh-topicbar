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
  'nav.library': '素材库',
  'nav.topics': '选题',
  'nav.benchmarks': '对标',
  'nav.accounts': '账号',
  'page.discover': '发现热点',
  'page.search': '搜索与阅读',
  'page.library': '素材库',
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
  'topics.generate': '从素材生成',
  'topics.generatePrompt': '素材 ID（逗号分隔；留空用最新素材）',
  'topics.generateDone': '已生成 {n} 条选题',
  'topics.empty': '暂无选题。先新建，或从素材库生成。',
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
  'guide.step3': '在「选题」从素材生成候选，补证据、评分并推进状态。',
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
  'topics.generateHint': '勾选素材作为生成来源（可多选）；不选则使用最新素材。',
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
  'topics.generate': 'Generate from materials',
  'topics.generatePrompt': 'Material IDs (comma separated; blank = latest materials)',
  'topics.generateDone': 'Generated {n} topics',
  'topics.empty': 'No topics yet. Create one or generate from materials.',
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
  'guide.step3': 'Generate topic ideas from materials in Topics, add evidence and scores, then move status.',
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
  'topics.generateHint': 'Select materials as sources (multi-select); leave empty to use the latest materials.',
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
  ['search', 'nav.search', 'M2'],
  ['library', 'nav.library', 'M4'],
  ['topics', 'nav.topics', 'M4'],
  ['benchmarks', 'nav.benchmarks', 'M5'],
  ['accounts', 'nav.accounts', 'M5'],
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

function AccountsPage(props) {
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
  return React.createElement('div', { 'data-topicbar-page': 'accounts' },
    React.createElement('h2', { className: 'tb-page-title' }, t('page.accounts')),
    React.createElement('div', { className: 'tb-sub tb-muted' }, t('accounts.subtitle')),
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

function BenchmarksPage(props) {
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
  return React.createElement('div', { 'data-topicbar-page': 'benchmarks' },
    React.createElement('h2', { className: 'tb-page-title' }, t('page.benchmarks')),
    React.createElement('div', { className: 'tb-sub tb-muted' }, t('benchmarks.subtitle')),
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

function DiscoverSignalsPanel(props) {
  const { mode, t, refreshKey, onUnreadChange } = props
  const [data, setData] = React.useState({ loading: true, error: null, payload: null, quality: null })
  const [subs, setSubs] = React.useState({ items: [], unreadTotal: 0 })
  const [hitState, setHitState] = React.useState('unread')
  const [minPlatforms, setMinPlatforms] = React.useState(2)
  const [loadingMore, setLoadingMore] = React.useState(false)
  const [ruleDraft, setRuleDraft] = React.useState({ name: '', rule: '', platforms: '' })
  const [busy, setBusy] = React.useState(false)
  const [actError, setActError] = React.useState(null)
  const [notice, setNotice] = React.useState(null)
  const [tick, setTick] = React.useState(0)

  React.useEffect(() => {
    let alive = true
    setData((s) => ({ ...s, loading: true, error: null }))
    if (mode === 'clusters') {
      Promise.all([
        tbApi('/signals/clusters?windowHours=72&minPlatforms=' + encodeURIComponent(minPlatforms) + '&limit=40'),
        tbApi('/signals/quality').catch(() => null),
      ]).then(([payload, quality]) => {
        if (alive) setData({ loading: false, error: null, payload, quality })
      }).catch((e) => { if (alive) setData({ loading: false, error: e, payload: null, quality: null }) })
    } else if (mode === 'rising') {
      Promise.all([
        tbApi('/signals/rising?windowHours=72&limit=30'),
        tbApi('/signals/quality').catch(() => null),
      ]).then(([payload, quality]) => {
        if (alive) setData({ loading: false, error: null, payload, quality })
      }).catch((e) => { if (alive) setData({ loading: false, error: e, payload: null, quality: null }) })
    } else if (mode === 'push') {
      const qs = new URLSearchParams({ limit: '50', offset: '0' })
      if (hitState) qs.set('state', hitState)
      Promise.all([
        tbApi('/subscriptions'),
        tbApi('/subscriptions/inbox?' + qs.toString()),
      ]).then(([subRes, inboxRes]) => {
        if (!alive) return
        setSubs(subRes || { items: [], unreadTotal: 0 })
        if (onUnreadChange) onUnreadChange(subRes?.unreadTotal ?? inboxRes?.unreadTotal ?? 0)
        setData({ loading: false, error: null, payload: inboxRes, quality: null })
      }).catch((e) => { if (alive) setData({ loading: false, error: e, payload: null, quality: null }) })
    }
    return () => { alive = false }
  }, [mode, hitState, minPlatforms, refreshKey, tick])

  async function loadMoreHits() {
    const cur = data.payload
    if (!cur || !cur.hasMore || loadingMore) return
    const curItems = cur.items || []
    setLoadingMore(true); setActError(null)
    try {
      const qs = new URLSearchParams({ limit: '50', offset: String(curItems.length) })
      if (hitState) qs.set('state', hitState)
      const next = await tbApi('/subscriptions/inbox?' + qs.toString())
      const seen = new Set(curItems.map((h) => h.subscriptionId + ':' + h.itemId))
      const merged = curItems.slice()
      for (const h of (next?.items || [])) {
        const k = h.subscriptionId + ':' + h.itemId
        if (!seen.has(k)) { seen.add(k); merged.push(h) }
      }
      if (onUnreadChange && next?.unreadTotal !== undefined) onUnreadChange(next.unreadTotal)
      setData((s) => ({
        ...s,
        payload: { ...(next || cur), items: merged },
      }))
    } catch (err) { setActError(err) } finally { setLoadingMore(false) }
  }

  async function addSubscription(e) {
    if (e && e.preventDefault) e.preventDefault()
    if (!ruleDraft.rule.trim()) { setActError(new Error('请输入订阅词规则（支持普通词、+必须词、!排除词）')); return }
    setBusy(true); setActError(null); setNotice(null)
    try {
      const platforms = ruleDraft.platforms.split(/[,，]/).map((x) => x.trim()).filter(Boolean)
      const res = await tbApi('/subscriptions', {
        method: 'POST',
        body: { name: ruleDraft.name.trim() || null, rule: ruleDraft.rule.trim(), platforms: platforms.length ? platforms : null },
      })
      setRuleDraft({ name: '', rule: '', platforms: '' })
      const bf = res?.backfill
      setNotice(bf ? ('已添加订阅并回填命中 ' + bf.matched + ' 条（扫描 ' + bf.scanned + ' 条）') : '已添加订阅')
      setTick((x) => x + 1)
    } catch (err) { setActError(err) } finally { setBusy(false) }
  }

  async function toggleSub(sub) {
    setBusy(true); setActError(null)
    try {
      await tbApi('/subscriptions/' + encodeURIComponent(sub.id), { method: 'PATCH', body: { enabled: !sub.enabled } })
      setTick((x) => x + 1)
    } catch (err) { setActError(err) } finally { setBusy(false) }
  }

  async function backfillSub(sub) {
    setBusy(true); setActError(null); setNotice(null)
    try {
      const res = await tbApi('/subscriptions/' + encodeURIComponent(sub.id) + '/backfill', { method: 'POST', body: { limit: 500 } })
      setNotice('回填完成：新增 ' + res.matched + ' 条（跳过 ' + res.skipped + ' 条）')
      setTick((x) => x + 1)
    } catch (err) { setActError(err) } finally { setBusy(false) }
  }

  async function removeSub(sub) {
    setBusy(true); setActError(null); setNotice(null)
    try {
      await tbApi('/subscriptions/' + encodeURIComponent(sub.id), { method: 'DELETE' })
      setNotice('已删除订阅及其历史命中记录')
      setTick((x) => x + 1)
    } catch (err) { setActError(err) } finally { setBusy(false) }
  }

  async function markHit(hit, state) {
    setBusy(true); setActError(null); setNotice(null)
    try {
      const res = await tbApi('/subscriptions/hits', {
        method: 'POST',
        body: { subscriptionId: hit.subscriptionId, itemId: hit.itemId, state },
      })
      if (onUnreadChange && typeof res?.unreadTotal === 'number') onUnreadChange(res.unreadTotal)
      setNotice(state === 'saved' ? '已收藏到素材库并记录偏好' : (state === 'dismissed' ? '已忽略并记录偏好' : '已标记已读'))
      setTick((x) => x + 1)
    } catch (err) { setActError(err) } finally { setBusy(false) }
  }

  const quality = data.quality
  const qualityBar = quality ? React.createElement('div', { className: 'tb-card tb-muted', 'data-topicbar-quality': 'true' },
    '情报质量 · 健康源 ' + quality.sources.healthy + '/' + quality.sources.enabled
    + ' · 失败 ' + quality.sources.failing
    + ' · 冷却 ' + quality.sources.cooling
    + ' · 近 24h 新增 ' + quality.content.fetchedLast24h
    + ' · 正文完整率 ' + (quality.content.bodyCoveragePercent === null ? '—' : quality.content.bodyCoveragePercent + '%')
    + ' · 双样本趋势覆盖率 ' + (quality.content.multiSnapshotCoveragePercent === null ? '—' : quality.content.multiSnapshotCoveragePercent + '%')) : null

  if (data.loading) return React.createElement('div', { className: 'tb-muted', role: 'status' }, t('discover.loading'))
  if (data.error) return React.createElement('div', { className: 'tb-notice tb-error', role: 'alert' },
    tbErrorText(t, data.error), ' ',
    React.createElement('button', { className: 'tb-btn', type: 'button', onClick: () => setTick((x) => x + 1) }, t('common.retry')))

  if (mode === 'clusters') {
    const items = data.payload?.items || []
    return React.createElement('div', { 'data-topicbar-panel': 'clusters' },
      qualityBar,
      React.createElement('div', { className: 'tb-toolbar', style: { marginBottom: '8px' } },
        [[2, '仅跨平台 (≥2)'], [1, '全部事件 (≥1)']].map(([val, label]) =>
          React.createElement('button', {
            key: String(val), type: 'button',
            className: 'tb-btn', 'data-active': String(minPlatforms === val),
            'aria-pressed': minPlatforms === val,
            onClick: () => setMinPlatforms(val),
          }, label))),
      !items.length ? React.createElement('div', { className: 'tb-card tb-muted' },
        minPlatforms >= 2
          ? React.createElement('span', null, '当前时间窗内暂无跨平台共振簇。 ',
            React.createElement('button', { className: 'tb-btn', type: 'button', onClick: () => setMinPlatforms(1) }, '查看全部事件 (≥1)'))
          : '当前时间窗内暂无事件簇，先刷新热榜积累情报。')
        : React.createElement('div', { className: 'tb-list' }, items.map((cl) => React.createElement('div', { className: 'tb-card', key: cl.clusterKey },
          React.createElement('div', { className: 'tb-item-head' },
            React.createElement('span', { className: 'tb-badge' }, cl.platformCount + ' 平台 · ' + cl.itemCount + ' 条'),
            React.createElement('strong', { className: 'tb-item-title' }, cl.title),
            cl.bestRank ? React.createElement('span', { className: 'tb-rank' }, '#' + cl.bestRank) : null,
          ),
          React.createElement('div', { className: 'tb-item-meta' },
            ...cl.platforms.map((p) => React.createElement('span', { className: 'tb-chip', key: p }, p)),
            ...(cl.reasons || []).map((r, i) => React.createElement('span', { className: 'tb-lib-tag', key: 'r' + i }, r)),
          ),
          React.createElement('div', { className: 'tb-muted', style: { marginTop: '6px' } },
            (cl.items || []).map((it, idx) => React.createElement('div', { key: it.id || idx },
              React.createElement('a', { href: it.url, target: '_blank', rel: 'noreferrer' }, '[' + it.platform + '] ' + it.title)))),
        ))),
    )
  }

  if (mode === 'rising') {
    const byMetric = data.payload?.byMetric || []
    const byRank = data.payload?.byRank || []
    return React.createElement('div', { 'data-topicbar-panel': 'rising' },
      qualityBar,
      React.createElement('div', { className: 'tb-muted', style: { marginBottom: '8px' } }, data.payload?.note || ''),
      React.createElement('h3', null, '计数升温（同源同口径）'),
      !byMetric.length ? React.createElement('div', { className: 'tb-card tb-muted' }, '暂无足够双样本计数升温条目，持续刷新几次热榜后会自动出现。')
        : React.createElement('div', { className: 'tb-list' }, byMetric.map((it) => React.createElement('div', { className: 'tb-card', key: it.itemId },
          React.createElement('a', { className: 'tb-item-title', href: it.url, target: '_blank', rel: 'noreferrer' }, it.title),
          React.createElement('div', { className: 'tb-item-meta' },
            React.createElement('span', null, it.platform),
            React.createElement('span', null, it.momentum.metric + ' +' + it.momentum.delta + '（' + (it.momentum.velocityPerHour ?? '-') + '/h）'),
            it.momentum.acceleration ? React.createElement('span', { className: 'tb-chip' }, it.momentum.acceleration) : null),
        ))),
      React.createElement('h3', { style: { marginTop: '12px' } }, '名次跃升（同源真实排名）'),
      !byRank.length ? React.createElement('div', { className: 'tb-card tb-muted' }, '暂无足够双样本名次跃升条目。')
        : React.createElement('div', { className: 'tb-list' }, byRank.map((it) => React.createElement('div', { className: 'tb-card', key: it.itemId },
          React.createElement('a', { className: 'tb-item-title', href: it.url, target: '_blank', rel: 'noreferrer' }, it.title),
          React.createElement('div', { className: 'tb-item-meta' },
            React.createElement('span', null, it.platform),
            React.createElement('span', null, '上升 ' + it.momentum.delta + ' 位（当前 #' + it.momentum.latestValue + '）')),
        ))),
    )
  }

  // push: 关键词订阅管理 + 本地收件箱
  const hits = data.payload?.items || []
  return React.createElement('div', { 'data-topicbar-panel': 'push' },
    React.createElement('form', { className: 'tb-card', onSubmit: addSubscription },
      React.createElement('div', { className: 'tb-muted', style: { marginBottom: '6px' } }, '关键词推送（本地收件箱 · 支持普通词、+必须词、!/-排除词、双引号短语；关闭程序期间无后台推送）'),
      React.createElement('div', { className: 'tb-toolbar' },
        React.createElement('input', { className: 'tb-input tb-search-input', placeholder: '例如：AI +agent !广告', value: ruleDraft.rule, onChange: (e) => setRuleDraft((d) => ({ ...d, rule: e.target.value })) }),
        React.createElement('input', { className: 'tb-input', placeholder: '名称（可选）', value: ruleDraft.name, onChange: (e) => setRuleDraft((d) => ({ ...d, name: e.target.value })) }),
        React.createElement('input', { className: 'tb-input', placeholder: '平台过滤（逗号分隔，可选）', value: ruleDraft.platforms, onChange: (e) => setRuleDraft((d) => ({ ...d, platforms: e.target.value })) }),
        React.createElement('button', { className: 'tb-btn', type: 'submit', disabled: busy }, '添加订阅'),
      ),
    ),
    actError ? React.createElement('div', { className: 'tb-notice tb-error', role: 'alert' }, tbErrorText(t, actError)) : null,
    notice ? React.createElement('div', { className: 'tb-notice tb-ok', role: 'status' }, notice) : null,
    (subs.items || []).length ? React.createElement('div', { className: 'tb-card' },
      React.createElement('strong', null, '我的订阅（' + subs.items.length + '）'),
      subs.items.map((sub) => React.createElement('div', { className: 'tb-lib-row', key: sub.id },
        React.createElement('span', null, (sub.name ? sub.name + ' · ' : '') + sub.rule),
        React.createElement('span', { className: 'tb-chip' }, '未读 ' + sub.unreadCount + ' / ' + sub.totalHits),
        React.createElement('button', { className: 'tb-btn', type: 'button', disabled: busy, onClick: () => toggleSub(sub) }, sub.enabled ? '暂停' : '启用'),
        React.createElement('button', { className: 'tb-btn', type: 'button', disabled: busy, onClick: () => backfillSub(sub) }, '回填历史'),
        React.createElement('button', { className: 'tb-btn', type: 'button', disabled: busy, title: '删除订阅同时清理该订阅的命中记录', onClick: () => removeSub(sub) }, '删除'),
      )),
    ) : React.createElement('div', { className: 'tb-card tb-muted' }, '还没有关键词订阅，添加一个开始自动捕获线索。'),
    React.createElement('div', { className: 'tb-toolbar' },
      [['unread', '未读'], ['read', '已读'], ['saved', '已收藏'], ['dismissed', '已忽略'], ['', '全部']].map(([val, label]) =>
        React.createElement('button', {
          key: val || 'all', type: 'button',
          className: 'tb-btn', 'data-active': String(hitState === val),
          onClick: () => setHitState(val),
        }, label)),
    ),
    !hits.length ? React.createElement('div', { className: 'tb-card tb-muted' }, '该筛选下暂无命中。')
      : React.createElement('div', { className: 'tb-list' }, hits.map((h) => React.createElement('div', { className: 'tb-card', key: h.subscriptionId + ':' + h.itemId },
        React.createElement('div', { className: 'tb-item-head' },
          React.createElement('span', { className: 'tb-badge' }, h.platform),
          React.createElement('a', { className: 'tb-item-title', href: h.url, target: '_blank', rel: 'noreferrer' }, h.title),
        ),
        React.createElement('div', { className: 'tb-item-meta' },
          React.createElement('span', null, '订阅：' + (h.subscriptionName || h.subscriptionRule)),
          ...(h.matchedTerms || []).map((mt) => React.createElement('span', { className: 'tb-lib-tag', key: mt }, mt)),
          React.createElement('span', { className: 'tb-muted' }, h.state),
        ),
        React.createElement('div', { className: 'tb-result-actions' },
          h.state === 'unread' ? React.createElement('button', { className: 'tb-btn', type: 'button', disabled: busy, onClick: () => markHit(h, 'read') }, '标已读') : null,
          h.state !== 'saved' ? React.createElement('button', { className: 'tb-btn', type: 'button', disabled: busy, onClick: () => markHit(h, 'saved') }, '收藏') : null,
          h.state !== 'dismissed' ? React.createElement('button', { className: 'tb-btn', type: 'button', disabled: busy, onClick: () => markHit(h, 'dismissed') }, '忽略') : null,
        ),
      ))),
    data.payload?.hasMore ? React.createElement('div', { className: 'tb-toolbar', style: { marginTop: '8px', justifyContent: 'center' } },
      React.createElement('button', { className: 'tb-btn', type: 'button', disabled: loadingMore || busy, onClick: loadMoreHits },
        loadingMore ? '加载中…' : ('加载更多（已显示 ' + hits.length + ' / ' + (data.payload.total ?? hits.length) + '）'))) : null,
  )
}

function DiscoverPage(props) {
  const { t, query, refreshKey, offline } = props
  const [tab, setTab] = React.useState('list')
  const [unreadTotal, setUnreadTotal] = React.useState(0)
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
  if (state.loading) content = React.createElement('div', { className: 'tb-muted', role: 'status' }, t('discover.loading'))
  else if (state.error) content = React.createElement('div', { className: 'tb-notice tb-error', role: 'alert' },
    React.createElement('div', null, tbErrorText(t, state.error, 'discover.error')),
    React.createElement('button', { className: 'tb-btn', type: 'button', onClick: () => setNonce((x) => x + 1) }, t('common.retry')))
  else if (!state.data || !state.data.items.length) content = React.createElement('div', { className: 'tb-empty' },
    React.createElement('span', null, t('discover.empty')),
    React.createElement('button', { className: 'tb-btn', type: 'button', disabled: refreshing || offline, onClick: () => refresh() }, t('discover.refresh')))
  else content = React.createElement('div', { className: 'tb-list' },
    state.data.items.map((item, i) => React.createElement('div', { className: 'tb-item', key: item.id },
    React.createElement('div', { className: 'tb-item-head' },
      React.createElement('span', { className: 'tb-rank' }, '#' + (item.rank ?? (i + 1))),
      React.createElement('a', { className: 'tb-item-title', href: item.url, target: '_blank', rel: 'noreferrer' }, item.title),
      React.createElement('button', {
        className: 'tb-btn tb-fav',
        disabled: favoriteBusy === item.id || favorites[item.id],
        onClick: () => favorite(item),
      }, favorites[item.id] ? t('discover.favorited') : t('discover.favorite')),
    ),
    itemSummaryText(item) ? React.createElement('div', { className: 'tb-item-summary', title: item.summary || '' }, itemSummaryText(item)) : null,
    React.createElement('div', { className: 'tb-item-meta' },
      React.createElement('span', null, item.platform),
      React.createElement('span', null, item.source_id || ''),
      itemTimeText(item) ? React.createElement('span', null, itemTimeText(item)) : null,
      ...itemStats(item).map((x) => React.createElement('span', { key: x }, x)),
    ),
    )),
    favoriteError ? React.createElement('div', { className: 'tb-error', role: 'alert' }, tbErrorText(t, favoriteError, 'discover.favoriteError')) : null,
  )

  React.useEffect(() => {
    let live = true
    tbApi('/subscriptions/unread')
      .then((res) => { if (live && typeof res?.unreadTotal === 'number') setUnreadTotal(res.unreadTotal) })
      .catch(() => {})
    return () => { live = false }
  }, [refreshKey, nonce])

  const tabBar = React.createElement('div', { className: 'tb-toolbar', role: 'tablist', 'aria-label': '热点视图' },
    [
      ['list', '热榜列表'],
      ['clusters', '跨平台共振'],
      ['rising', '升温信号'],
      ['push', '关键词推送' + (unreadTotal > 0 ? ' (' + unreadTotal + ')' : '')],
    ].map(([id, label]) => React.createElement('button', {
      key: id, type: 'button', role: 'tab', 'aria-selected': tab === id,
      className: 'tb-btn', 'data-active': String(tab === id),
      onClick: () => setTab(id),
    }, label)),
  )

  return React.createElement('div', { 'data-topicbar-page': 'discover' },
    React.createElement('h2', { className: 'tb-page-title' }, t('page.discover')),
    React.createElement('p', { className: 'tb-sub tb-muted' }, t('discover.subtitle')),
    tabBar,
    tab !== 'list' ? React.createElement(DiscoverSignalsPanel, { mode: tab, t, refreshKey: refreshKey + nonce, onUnreadChange: setUnreadTotal }) : React.createElement(React.Fragment, null,
    showGuide ? React.createElement('div', { className: 'tb-card tb-guide' },
      React.createElement('strong', null, t('guide.title')),
      React.createElement('ol', { className: 'tb-guide-steps' },
        React.createElement('li', null, t('guide.step1')),
        React.createElement('li', null, t('guide.step2')),
        React.createElement('li', null, t('guide.step3'))),
      React.createElement('div', { className: 'tb-guide-actions' },
        React.createElement('button', { className: 'tb-btn', type: 'button', onClick: dismissGuide }, t('guide.dismiss')))) : null,
    React.createElement('div', { className: 'tb-toolbar' },
      React.createElement('label', null, t('discover.category') + ' ',
        React.createElement('select', { className: 'tb-select', 'aria-label': t('discover.category'), value: category, onChange: (e) => { setCategory(e.target.value); setPage(1) } },
          React.createElement('option', { value: '' }, t('discover.all')),
          categories.map((x) => React.createElement('option', { key: x, value: x }, x)),
        )),
      React.createElement('label', null, t('discover.platform') + ' ',
        React.createElement('select', { className: 'tb-select', 'aria-label': t('discover.platform'), value: platform, onChange: (e) => { setPlatform(e.target.value); setPage(1) } },
          React.createElement('option', { value: '' }, t('discover.all')),
          platforms.map((x) => React.createElement('option', { key: x, value: x }, x)),
        )),
      React.createElement('label', null, t('discover.sort') + ' ',
        React.createElement('select', { className: 'tb-select', 'aria-label': t('discover.sort'), value: sort, onChange: (e) => { setSort(e.target.value); setPage(1) } },
          React.createElement('option', { value: 'rank' }, t('discover.sort.rank')),
          React.createElement('option', { value: 'latest' }, t('discover.sort.latest')),
          React.createElement('option', { value: 'heat' }, t('discover.sort.heat')),
        )),
      React.createElement('button', { className: 'tb-btn', onClick: () => refresh(), disabled: refreshing || offline }, refreshing ? t('discover.refreshing') : t('discover.refresh')),
      state.data ? React.createElement('span', { className: 'tb-muted', style: { fontSize: '12px' } }, formatText(t('discover.total'), { n: state.data.total })) : null,
    ),
    refreshError ? React.createElement('div', { className: 'tb-notice tb-error', role: 'alert' }, tbErrorText(t, refreshError, 'discover.refreshError')) : null,
    state.data?.sources?.length ? React.createElement('div', { className: 'tb-sourcebar' },
      state.data.sources.map((s) => {
        const [key, label] = sourceState(s)
        const extra = key === 'cooling' ? ' · ' + formatText(t('discover.cooling'), { t: s.coolingUntil }) : ''
        return React.createElement('span', { key: s.id, className: 'tb-chip', 'data-state': key, title: s.name + extra }, s.name)
      })
    ) : null,
    state.data?.sources?.length ? React.createElement('div', { className: 'tb-failures' },
      state.data.sources.filter((s) => ['error', 'cooling'].includes(sourceState(s)[0])).map((s) => {
        const [key, label] = sourceState(s)
        const remaining = key === 'cooling' && s.coolingUntil ? Math.max(0, Math.ceil((Date.parse(s.coolingUntil) - now) / 1000)) : null
        return React.createElement('div', { className: 'tb-card tb-failure', key: s.id, 'data-state': key },
          React.createElement('div', { className: 'tb-failure-head' },
            React.createElement('strong', null, s.name),
            React.createElement('span', { className: 'tb-chip', 'data-state': key }, t('discover.failureTitle')),
          ),
          React.createElement('div', { className: 'tb-error' },
            (s.lastErrorCode || (key === 'cooling' ? 'COOLDOWN' : 'SOURCE_DOWN')) + ': ' + (s.lastErrorMessage || t('discover.unknownError'))),
          remaining !== null ? React.createElement('div', { className: 'tb-muted' }, formatText(t('discover.cooldownLeft'), { s: remaining })) : null,
          React.createElement('div', { className: 'tb-failure-actions' },
            React.createElement('button', { className: 'tb-btn', onClick: () => refresh(s.id), disabled: refreshing || offline }, t('discover.retry')),
          ),
        )
      })
    ) : null,
    content,
    state.data && state.data.total > state.data.pageSize ? React.createElement('div', { className: 'tb-pager' },
      React.createElement('button', { className: 'tb-btn', disabled: page <= 1, onClick: () => setPage((p) => Math.max(1, p - 1)) }, t('discover.prev')),
      React.createElement('span', { className: 'tb-muted' }, formatText(t('discover.page'), { p: page }) + ' / ' + totalPages),
      React.createElement('button', { className: 'tb-btn', disabled: page >= totalPages, onClick: () => setPage((p) => p + 1) }, t('discover.next')),
    ) : null,
    ),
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
  const { t, query, searchNonce, setQuery, offline } = props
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
    const qs = new URLSearchParams()
    qs.set('query', q)
    if (selected.length) qs.set('platforms', selected.join(','))
    qs.set('sort', sort)
    qs.set('limit', String(limit))
    qs.set('page', String(page))
    setState((s) => ({ ...s, loading: true, error: null }))
    tbApi('/search?' + qs.toString())
      .then((data) => { if (live) setState({ loading: false, error: null, data }) })
      .catch((e) => { if (live) setState({ loading: false, error: e, data: null }) })
    return () => { live = false }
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

function LibraryPage(props) {
  const { t, refreshKey, offline } = props
  const [q, setQ] = React.useState('')
  const [type, setType] = React.useState('')
  const [tag, setTag] = React.useState('')
  const [platform, setPlatform] = React.useState('')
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
  const [showCreate, setShowCreate] = React.useState(false)
  const [form, setForm] = React.useState({ title: '', text: '', tags: '' })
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
  }, [reload, refreshKey, type, tag, platform, dateFrom, dateTo, sort])

  async function postJson(url, body, method) {
    return tbApi(url.replace('/topicbar/api', ''), { method: method || 'POST', body })
  }

  function submitSearch(e) { if (e && e.preventDefault) e.preventDefault(); setReload((x) => x + 1) }
  function toggle(id) { setSelected((xs) => xs.includes(id) ? xs.filter((x) => x !== id) : [...xs, id]) }
  async function openDetail(m) {
    const seq = ++detailSeqRef.current
    setDetail(m); setDetailLoading(true)
    setDraftNote(m.note || ''); setDraftTags((m.tags || []).join(', ')); setDraftType(m.type || 'text')
    setActionError(null); setNotice(null); setDetailCascade(false); setDetailDeleteOpen(false)
    try {
      const full = await tbApi('/library/' + encodeURIComponent(m.id))
      if (detailSeqRef.current !== seq) return
      if (full) {
        setDetail(full)
        setDraftNote(full.note || '')
        setDraftTags((full.tags || []).join(', '))
        setDraftType(full.type || 'text')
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
      await postJson('/topicbar/api/library', { type: 'text', title: form.title || form.text.slice(0, 60), text: form.text, tags: form.tags.split(/[,，]/).map((x) => x.trim()).filter(Boolean) })
      setForm({ title: '', text: '', tags: '' }); setShowCreate(false); setNotice(t('library.created')); setReload((x) => x + 1)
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
      await postJson('/topicbar/api/library/' + encodeURIComponent(targetId), { note: draftNote, type: draftType, tags: draftTags.split(/[,，]/).map((x) => x.trim()).filter(Boolean) }, 'PATCH')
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
        React.createElement('div', { className: 'tb-item-head' }, React.createElement('span', { className: 'tb-badge' }, t('library.type.' + m.type)), React.createElement('strong', { className: 'tb-item-title' }, m.title)),
        m.note ? React.createElement('div', { className: 'tb-item-summary' }, m.note) : null,
        React.createElement('div', { className: 'tb-item-meta' }, ...(m.tags || []).map((x) => React.createElement('span', { className: 'tb-lib-tag', key: x }, x)),
          m.duplicateCount > 0 ? React.createElement('span', { className: 'tb-chip', 'data-dup': 'true' }, formatText(t('library.duplicate'), { n: m.duplicateCount })) : null),
      )))
    : React.createElement('div', { className: 'tb-card' }, items.map((m) => React.createElement('div', { className: 'tb-lib-row', key: m.id },
        React.createElement('input', { type: 'checkbox', 'aria-label': t('library.detail') + ': ' + (m.title || m.id), checked: selected.includes(m.id), onChange: () => toggle(m.id) }),
        React.createElement('button', { className: 'tb-btn', onClick: () => openDetail(m) }, m.title),
        React.createElement('span', null, t('library.type.' + m.type)),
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
      React.createElement('input', { className: 'tb-input', type: 'date', title: t('library.dateFrom'), 'aria-label': t('library.dateFrom'), value: dateFrom, onChange: (e) => setDateFrom(e.target.value) }),
      React.createElement('input', { className: 'tb-input', type: 'date', title: t('library.dateTo'), 'aria-label': t('library.dateTo'), value: dateTo, onChange: (e) => setDateTo(e.target.value) }),
      React.createElement('select', { className: 'tb-select', 'aria-label': t('library.sort'), value: sort, onChange: (e) => setSort(e.target.value) }, ['created', 'updated', 'title', 'oldest'].map((x) => React.createElement('option', { key: x, value: x }, t('library.sort.' + x)))),
      React.createElement('button', { className: 'tb-btn', type: 'submit' }, t('library.search')),
      React.createElement('button', { className: 'tb-btn', type: 'button', onClick: () => setView('cards'), 'data-active': String(view === 'cards'), 'aria-pressed': view === 'cards' }, t('library.viewCards')),
      React.createElement('button', { className: 'tb-btn', type: 'button', onClick: () => setView('list'), 'data-active': String(view === 'list'), 'aria-pressed': view === 'list' }, t('library.viewList')),
      React.createElement('button', { className: 'tb-btn', type: 'button', onClick: () => setShowCreate((x) => !x) }, t('library.newText')),
      React.createElement('button', { className: 'tb-btn', type: 'button', disabled: busy, onClick: () => { if (uploadRef.current) uploadRef.current.click() } }, t('library.upload')),
      React.createElement('input', { ref: uploadRef, type: 'file', style: { display: 'none' }, tabIndex: -1, 'aria-hidden': 'true', onChange: uploadFile }),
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
      React.createElement('textarea', { 'aria-label': t('library.textField'), placeholder: t('library.textField'), value: form.text, onChange: (e) => setForm({ ...form, text: e.target.value }) }),
      React.createElement('button', { className: 'tb-btn', type: 'button', disabled: busy, onClick: createText }, t('library.save')),
    ) : null,
    selected.length ? React.createElement('div', { className: 'tb-lib-toolbar' },
      React.createElement('span', { className: 'tb-muted' }, formatText(t('library.selected'), { n: selected.length })),
      React.createElement('input', { className: 'tb-input', 'aria-label': t('library.bulkTag'), placeholder: t('library.bulkTagPlaceholder'), value: bulkTagDraft, onChange: (e) => setBulkTagDraft(e.target.value) }),
      React.createElement('button', { className: 'tb-btn', type: 'button', disabled: busy, onClick: () => bulkAction('tag') }, t('library.bulkTag')),
      React.createElement('select', { className: 'tb-select', 'aria-label': t('library.bulkType'), value: bulkTypeDraft, onChange: (e) => setBulkTypeDraft(e.target.value) }, ['text', 'link', 'file'].map((x) => React.createElement('option', { key: x, value: x }, t('library.type.' + x)))),
      React.createElement('button', { className: 'tb-btn', type: 'button', disabled: busy, onClick: () => bulkAction('setType') }, t('library.bulkType')),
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

function TopicsInspirationPanel(props) {
  const { t, refreshKey, onUseDraft } = props
  const [open, setOpen] = React.useState(false)
  const [data, setData] = React.useState({ loading: false, error: null, suggestions: [], profile: null })
  const [ruleDraft, setRuleDraft] = React.useState({ facet: 'keyword', value: '', stance: 'hide', scope: '*' })
  const [busy, setBusy] = React.useState(false)
  const [savedMap, setSavedMap] = React.useState({})
  const [notice, setNotice] = React.useState(null)
  const [actError, setActError] = React.useState(null)
  const [tick, setTick] = React.useState(0)

  React.useEffect(() => {
    if (!open) return
    let alive = true
    setData((s) => ({ ...s, loading: true, error: null }))
    Promise.all([
      tbApi('/signals/suggestions?windowHours=72&limit=10'),
      tbApi('/signals/profile'),
    ]).then(([sRes, pRes]) => {
      if (alive) setData({ loading: false, error: null, suggestions: sRes?.items || [], profile: pRes || null })
    }).catch((e) => { if (alive) setData((s) => ({ ...s, loading: false, error: e })) })
    return () => { alive = false }
  }, [open, refreshKey, tick])

  async function favoriteSuggestion(item) {
    setBusy(true); setActError(null); setNotice(null)
    try {
      await tbApi('/materials/favorite', { method: 'POST', body: { itemId: item.itemId } })
      setSavedMap((m) => ({ ...m, [item.itemId]: true }))
      setNotice('已收藏到素材库并记录偏好')
      setTick((x) => x + 1)
    } catch (e) { setActError(e) } finally { setBusy(false) }
  }

  async function dismiss(item) {
    setBusy(true); setActError(null); setNotice(null)
    try {
      await tbApi('/signals/feedback', {
        method: 'POST',
        body: { dedupeKey: 'dismiss:' + item.itemId, itemId: item.itemId, action: 'dismiss' },
      })
      setNotice('已记录“不感兴趣”，后续推荐会降低类似方向权重')
      setTick((x) => x + 1)
    } catch (e) { setActError(e) } finally { setBusy(false) }
  }

  async function addRule(e) {
    if (e && e.preventDefault) e.preventDefault()
    if (!ruleDraft.value.trim()) { setActError(new Error('请输入规则值')); return }
    setBusy(true); setActError(null); setNotice(null)
    try {
      await tbApi('/signals/rules', {
        method: 'POST',
        body: { facet: ruleDraft.facet, value: ruleDraft.value.trim(), stance: ruleDraft.stance, scope: ruleDraft.scope.trim() || '*' },
      })
      setRuleDraft((d) => ({ ...d, value: '' }))
      setNotice('已保存偏好规则（硬屏蔽规则优先级高于加权规则）')
      setTick((x) => x + 1)
    } catch (err) { setActError(err) } finally { setBusy(false) }
  }

  async function removeRule(id) {
    setBusy(true); setActError(null)
    try {
      await tbApi('/signals/rules/' + encodeURIComponent(id), { method: 'DELETE' })
      setTick((x) => x + 1)
    } catch (err) { setActError(err) } finally { setBusy(false) }
  }

  async function clearFeedback() {
    setBusy(true); setActError(null); setNotice(null)
    try {
      const res = await tbApi('/signals/feedback', { method: 'DELETE' })
      setNotice('已清空历史行为反馈（共 ' + (res?.deleted ?? 0) + ' 条）')
      setTick((x) => x + 1)
    } catch (err) { setActError(err) } finally { setBusy(false) }
  }

  const rules = data.profile?.rules || []
  return React.createElement('div', { className: 'tb-card', 'data-topicbar-inspiration': 'true' },
    React.createElement('div', { className: 'tb-toolbar' },
      React.createElement('strong', null, '灵感参考（附带 · 基于你的偏好与真实信号，不自动建卡）'),
      React.createElement('button', { className: 'tb-btn', type: 'button', 'aria-expanded': open, onClick: () => setOpen((x) => !x) }, open ? '收起' : '展开灵感参考'),
    ),
    open ? React.createElement('div', null,
      actError ? React.createElement('div', { className: 'tb-notice tb-error', role: 'alert' }, tbErrorText(t, actError)) : null,
      notice ? React.createElement('div', { className: 'tb-notice tb-ok', role: 'status' }, notice) : null,
      data.loading ? React.createElement('div', { className: 'tb-muted' }, t('topics.loading'))
        : data.error ? React.createElement('div', { className: 'tb-error', role: 'alert' }, tbErrorText(t, data.error))
          : !data.suggestions.length ? React.createElement('div', { className: 'tb-muted' }, '当前暂无推荐灵感，刷新热榜或添加订阅后会自动浮现。')
            : React.createElement('div', { className: 'tb-list', style: { marginTop: '8px' } }, data.suggestions.map((s) =>
              React.createElement('div', { className: 'tb-card', key: s.clusterKey },
                React.createElement('div', { className: 'tb-item-head' },
                  React.createElement('span', { className: 'tb-badge' }, s.platformCount + ' 平台'),
                  React.createElement('a', { className: 'tb-item-title', href: s.url, target: '_blank', rel: 'noreferrer' }, s.title),
                ),
                React.createElement('div', { className: 'tb-item-meta' },
                  ...(s.reasons || []).map((r, idx) => React.createElement('span', { className: 'tb-lib-tag', key: idx }, r))),
                React.createElement('div', { className: 'tb-result-actions' },
                  React.createElement('button', { className: 'tb-btn', type: 'button', onClick: () => onUseDraft(s) }, '填入草稿'),
                  React.createElement('button', { className: 'tb-btn', type: 'button', disabled: busy || savedMap[s.itemId], onClick: () => favoriteSuggestion(s) }, savedMap[s.itemId] ? '已收藏' : '收藏'),
                  React.createElement('button', { className: 'tb-btn', type: 'button', disabled: busy, onClick: () => dismiss(s) }, '不感兴趣'),
                ),
              ))),
      React.createElement('form', { className: 'tb-toolbar', style: { marginTop: '10px' }, onSubmit: addRule },
        React.createElement('span', { className: 'tb-muted' }, '偏好规则：'),
        React.createElement('select', { className: 'tb-select', value: ruleDraft.facet, onChange: (e) => setRuleDraft((d) => ({ ...d, facet: e.target.value })) },
          React.createElement('option', { value: 'keyword' }, '关键词'),
          React.createElement('option', { value: 'author' }, '作者'),
          React.createElement('option', { value: 'tag' }, '标签'),
          React.createElement('option', { value: 'platform' }, '平台'),
        ),
        React.createElement('input', { className: 'tb-input', placeholder: '值（如：广告 / bilibili）', value: ruleDraft.value, onChange: (e) => setRuleDraft((d) => ({ ...d, value: e.target.value })) }),
        React.createElement('select', { className: 'tb-select', value: ruleDraft.stance, onChange: (e) => setRuleDraft((d) => ({ ...d, stance: e.target.value })) },
          React.createElement('option', { value: 'hide' }, '硬屏蔽（hide）'),
          React.createElement('option', { value: 'demote' }, '降权（demote）'),
          React.createElement('option', { value: 'boost' }, '关注加权（boost）'),
        ),
        React.createElement('input', { className: 'tb-input', style: { maxWidth: '100px' }, placeholder: '作用域（*）', value: ruleDraft.scope, onChange: (e) => setRuleDraft((d) => ({ ...d, scope: e.target.value })) }),
        React.createElement('button', { className: 'tb-btn', type: 'submit', disabled: busy }, '保存规则'),
        React.createElement('button', { className: 'tb-btn', type: 'button', disabled: busy, onClick: clearFeedback }, '清空行为反馈'),
      ),
      rules.length ? React.createElement('div', { className: 'tb-item-meta', style: { marginTop: '6px' } },
        rules.map((r) => React.createElement('span', { className: 'tb-chip', key: r.id },
          r.stance + ' ' + r.facet + ':' + r.value + (r.scope !== '*' ? '@' + r.scope : '') + ' ',
          React.createElement('button', { type: 'button', className: 'tb-btn', style: { padding: '0 4px' }, 'aria-label': '删除规则', onClick: () => removeRule(r.id) }, '×')))) : null,
    ) : null,
  )
}

function TopicsPage(props) {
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
  return React.createElement('div', { 'data-topicbar-page': 'topics' },
    React.createElement('h2', { className: 'tb-page-title' }, t('topics.title')),
    React.createElement('div', { className: 'tb-muted' }, t('topics.subtitle')),
    React.createElement('div', { className: 'tb-toolbar' },
      React.createElement('select', { className: 'tb-select', 'aria-label': t('topics.allPlatforms'), value: filters.platform, onChange: (e) => setFilters({ ...filters, platform: e.target.value }) }, React.createElement('option', { value: '' }, t('topics.allPlatforms')), platformOptions.map((x) => React.createElement('option', { key: x, value: x }, x))),
      React.createElement('select', { className: 'tb-select', 'aria-label': t('topics.allTags'), value: filters.tag, onChange: (e) => setFilters({ ...filters, tag: e.target.value }) }, React.createElement('option', { value: '' }, t('topics.allTags')), tagOptions.map((x) => React.createElement('option', { key: x, value: x }, x))),
      React.createElement('input', { className: 'tb-input', type: 'date', title: t('topics.dateFrom'), 'aria-label': t('topics.dateFrom'), value: filters.from, onChange: (e) => setFilters({ ...filters, from: e.target.value }) }),
      React.createElement('input', { className: 'tb-input', type: 'date', title: t('topics.dateTo'), 'aria-label': t('topics.dateTo'), value: filters.to, onChange: (e) => setFilters({ ...filters, to: e.target.value }) }),
      React.createElement('a', { className: 'tb-btn', href: '/topicbar/api/topics/export?format=json' }, t('topics.exportJson')),
      React.createElement('a', { className: 'tb-btn', href: '/topicbar/api/topics/export?format=md' }, t('topics.exportMarkdown')),
      React.createElement('a', { className: 'tb-btn', href: '/topicbar/api/topics/export?format=zip' }, t('topics.exportZip')),
    ),
    React.createElement(TopicsInspirationPanel, {
      t,
      refreshKey: refreshKey + reload,
      onUseDraft: (s) => {
        setForm((cur) => {
          const hasDraft = Boolean(cur.title.trim())
          return {
            ...cur,
            title: hasDraft ? cur.title : (s.title || ''),
            quote: cur.quote || (s.title || ''),
            evidenceItem: { itemId: s.itemId, title: s.title || s.itemId },
          }
        })
        setNotice('已填入灵感证据草稿（未覆盖已有标题，请确认角度后点击「新建选题」保存）')
        if (titleRef.current) titleRef.current.focus()
      },
    }),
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
            React.createElement('div', null,
              React.createElement('select', { className: 'tb-select', 'aria-label': t('topics.status'), value: topic.status, disabled: busy, onChange: (e) => move(topic, e.target.value) }, STATUSES.map((s) => React.createElement('option', { key: s, value: s }, t('topics.status.' + s)))),
              React.createElement('button', { className: 'tb-btn', type: 'button', 'aria-expanded': expanded === topic.id, onClick: () => toggleTopic(topic) }, t('topics.evidence')),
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
          )),
        )))),
  )
}

function SettingsPage(props) {
  const { t, refreshKey } = props
  const [state, setState] = React.useState({ loading: true, error: null, settings: null, diag: null, backups: null, accounts: null, events: null })
  const [draft, setDraft] = React.useState({ rateLimitProfile: 'standard', autoSync: false, disabledSources: [] })
  const [notice, setNotice] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const fileRef = React.useRef(null)
  const actionRef = React.useRef(null)
  const mountedRef = React.useRef(true)
  const now = useTbNow(true)

  const loadAll = React.useCallback(async (signal) => {
    const [settings, diag, backups, accounts, events] = await Promise.all([
      tbApi('/settings', { signal }),
      tbApi('/diagnostics', { signal }),
      tbApi('/backups', { signal }).catch(() => null),
      tbApi('/accounts?role=my', { signal }).catch(() => ({ items: [] })),
      tbApi('/events?limit=20', { signal }).catch(() => ({ items: [] })),
    ])
    return { settings, diag, backups, accounts, events }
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
        React.createElement('div', { className: 'tb-section-title' }, t('settings.sources')),
        React.createElement('div', { className: 'tb-muted' }, t('settings.sourcesHint')),
        React.createElement('div', { className: 'tb-settings-source-list' },
          sources.map((s) => React.createElement('label', { key: s.id, className: 'tb-settings-source' },
            React.createElement('input', { type: 'checkbox', checked: !disabled.includes(s.id), onChange: () => toggleSource(s.id) }),
            React.createElement('span', null, s.name + (s.errorCount > 0 ? ' · !' + s.errorCount : '')),
            React.createElement('em', null, s.platform),
          )),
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

function TopicBarApp(ctx) {
  function App() {
    useLocaleTick(ctx)
    const t = ctx.locale.bind(NS)
    const [page, setPage] = React.useState('discover')
    const [query, setQuery] = React.useState('')
    const [refreshKey, setRefreshKey] = React.useState(0)
    const [searchNonce, setSearchNonce] = React.useState(0)
    const [offline, setOffline] = React.useState(() => typeof navigator !== 'undefined' && navigator.onLine === false)
    React.useEffect(() => {
      const update = () => setOffline(typeof navigator !== 'undefined' && navigator.onLine === false)
      if (typeof window !== 'undefined') {
        window.addEventListener('online', update)
        window.addEventListener('offline', update)
        update()
      }
      return () => {
        if (typeof window !== 'undefined') {
          window.removeEventListener('online', update)
          window.removeEventListener('offline', update)
        }
      }
    }, [])
    const go = (p) => () => setPage(p)
    const pageTitle = page === 'settings' ? t('page.settings') : t('page.' + page)
    let body
    if (page === 'settings') body = React.createElement(SettingsPage, { t, refreshKey })
    else if (page === 'discover') body = React.createElement(DiscoverPage, { t, query, refreshKey, offline })
    else if (page === 'search') body = React.createElement(SearchPage, { t, query, searchNonce, setQuery, offline })
    else if (page === 'library') body = React.createElement(LibraryPage, { t, refreshKey, offline })
    else if (page === 'topics') body = React.createElement(TopicsPage, { t, refreshKey })
    else if (page === 'accounts') body = React.createElement(AccountsPage, { t, refreshKey })
    else if (page === 'benchmarks') body = React.createElement(BenchmarksPage, { t, refreshKey })
    else body = React.createElement('div', { 'data-topicbar-page': page, 'key': page + refreshKey },
      React.createElement('h2', { className: 'tb-page-title' }, pageTitle),
      React.createElement('div', { className: 'tb-card' }, React.createElement('div', { className: 'tb-muted' }, t('placeholder.soon'))),
    )
    return React.createElement('div', { id: 'dsh-topicbar-root', 'data-topicbar-root': 'true' },
      React.createElement(TopBar, {
        t, page, setPage, query, setQuery,
        onRefresh: () => { if (page === 'search') setSearchNonce((x) => x + 1); else setRefreshKey((x) => x + 1) },
        onSettings: go('settings'),
        onSearch: () => { setPage('search'); setSearchNonce((x) => x + 1) },
      }),
      offline ? React.createElement('div', { className: 'tb-offline', role: 'status', 'data-topicbar-offline': 'true' }, t('app.offline')) : null,
      React.createElement('div', { className: 'tb-body' },
        React.createElement('nav', { className: 'tb-nav', 'aria-label': t('meta.title') },
          NAV_ITEMS.map(([id, key]) => React.createElement('button', { key: id, className: 'tb-nav-item', 'data-active': String(page === id), 'aria-current': page === id ? 'page' : undefined, onClick: go(id) }, t(key))),
        ),
        React.createElement('main', { className: 'tb-content' }, body),
      ),
    )
  }
  return App
}

exports.inject = ['slots', 'locale']

exports.__test = { markdownTokens, tbApi, tbErrorText, tbCreateRequestGate, SettingsPage }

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
