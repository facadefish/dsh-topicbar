# 选题吧（TopicBar）架构设计

- 版本：v1.0（实现基线）
- 日期：2026-12-27（最后更新 2026-12-29）
- 对应 PRD：[PRD.md](PRD.md)
- 状态：v1.0.1 + v2.1 实现（schema v6 / 21 表 / 8 工具 / 358 项测试，`scripts/check.mjs` 退出 0）。本文只描述当前实现与约束。

---

## 1. 架构总览

### 1.1 目标

用一套**单插件、零插件依赖、单数据库、开放格式**的架构，支撑「热点 → 搜索/阅读 → 素材 → 对标/账号 → 选题」的完整闭环，并保证：

- 平台再多，核心不膨胀；
- 数据结构再变，用户数据不丢；
- 五年、十年后仍能打开、导出、迁移。

### 1.2 分层（依赖只能向下）

```
┌──────────────────────────────────────────────────────────────┐
│ Interface（接口层）                                          │
│  DSH Agent Tools   │   Host HTTP API   │   React Client UI   │
└──────────────────────────────┬───────────────────────────────┘
                               │ 只调用 Application
┌──────────────────────────────▼───────────────────────────────┐
│ Application（应用层）                                        │
│  HotService SearchService ReadService LibraryService        │
│  AccountService BenchmarkService TopicService ExportService  │
└──────────────────────────────┬───────────────────────────────┘
                               │ 只依赖 Domain + Port
┌──────────────────────────────▼───────────────────────────────┐
│ Domain（领域层，纯函数，无 I/O）                             │
│  ContentItem Material TopicCard Account Metric ValueObjects  │
│  Policies: dedupe / scoring / evidence / canonical-url      │
└──────────────────────────────┬───────────────────────────────┘
                               │ 定义接口
┌──────────────────────────────▼───────────────────────────────┐
│ Port（端口层）                                               │
│  SourcePort AccountPort StoragePort HttpPort BrowserPort     │
│  FileStorePort ClockPort LoggerPort                          │
└──────────────────────────────┬───────────────────────────────┘
                               │ 实现
┌──────────────────────────────▼───────────────────────────────┐
│ Adapter / Infrastructure（适配器与基础设施层）               │
│  sources/<platform>  accounts/<platform>                     │
│  sqlite/  http/  files/  browser/  scheduler/  logging/      │
└──────────────────────────────────────────────────────────────┘
```

**硬规则**

1. Domain 不 `import` Node 内置模块、不 `import` 适配器、不读配置。
2. Application 只依赖 Domain + Port 接口，不依赖具体 SQLite/HTTP/浏览器实现。
3. Adapter 之间不互相调用；共享逻辑放 `lib/infra/` 或 `lib/domain/`。
4. UI 与 Agent 工具共用 Application 服务，不各自写业务逻辑。
5. 任何跨层 import 均在 CI 检查（`scripts/check-layers.mjs`）。

---

## 2. 模块与目录

```
lib/
├── domain/
│   ├── models.js          # 实体工厂与类型校验（JSDoc typedef）
│   ├── value-objects.js   # Platform / ContentKind / SourceKind / ErrorCode
│   ├── ids.js             # 稳定 ID、canonicalUrl、contentHash
│   ├── dedupe.js          # 平台内/跨平台去重策略
│   ├── scoring.js         # 热点分、爆款分、选题分
│   ├── evidence.js        # 选题证据规则与统一 DTO（buildEvidenceView）
│   ├── normalize.js       # 纯函数内容归一化（显式 ISO 时间）
│   ├── settings.js        # 运行期设置键与默认值
│   └── errors.js          # 领域错误（可映射到 HTTP/Tool 错误码）
├── ports/
│   ├── source-port.js     # SourceAdapter 接口（仅校验 meta 与 hot/search/read 方法存在）
│   └── account-port.js    # AccountAdapter 接口（登录态适配器测试使用）
├── app/
│   ├── async-utils.js     # 纯 JS 超时辅助（无 node: 依赖）
│   ├── hot-service.js
│   ├── search-service.js
│   ├── read-service.js
│   ├── library-service.js
│   ├── account-service.js # 薄门面，组合 accounts/ 子模块
│   ├── accounts/          # dto / self-sync / benchmark-sync / session-manager
│   ├── topic-service.js
│   ├── export-service.js
│   └── settings-service.js
├── adapters/
│   ├── registry.js        # 自动发现 + 元数据清单
│   ├── sources/
│   │   ├── newsnow/       # 41 路 NewsNow 热榜源（MIT）
│   │   ├── bilibili/      # 原生热榜源（另有 zhihu/weibo/douyin/kuaishou/tieba/toutiao/
│   │   ├── ...            # juejin/v2ex/hackernews/sspai/github/bluesky/mastodon/xueqiu/rsshub）
│   │   ├── search/        # 公开搜索源
│   │   ├── read/          # 公开阅读源
│   │   └── login/         # 登录态搜索/阅读源
├── accounts/                # 8 平台账号适配器 + public-benchmark.js（注册见 lib/accounts/index.js）
├── browser/                 # 系统 Chrome/Edge 发现、CDP、egress-proxy.js、page.js
├── infra/
│   ├── sqlite/
│   │   ├── db.js
│   │   ├── migrate.js
│   │   ├── sql-utils.js       # escapeLike / quoteFtsMatch / chunkArray
│   │   ├── migrations/
│   │   │   ├── 0001_init.sql
│   │   │   └── ...            # 当前至 0006_subscriptions_and_feedback.sql
│   │   └── repositories/
│   ├── http/
│   │   ├── client.js      # 超时/重试/UA/代理隔离/错误映射
│   │   └── rate-limiter.js
│   ├── files/store.js     # 内容寻址文件库（含 zip.js / text-extract.js）
│   ├── backup/data-manager.js # VACUUM INTO、ZIP、staging 校验与原子替换
│   ├── scheduler/
│   │   └── interval-scheduler.js # 单飞周期调度（backup/retention/autoSync 共用）
│   └── logger.js
├── config.js              # 运行期配置规范化与默认值再导出
├── api/                   # /topicbar/api 路由
├── tools/                 # 8 个 Agent 工具
└── index.js               # 组合根（装配仓储/适配器/服务/路由/工具/调度）
```

---

## 3. 端口接口

### 3.1 SourcePort

```ts
interface RawItem {
  platform: Platform;
  nativeId?: string;
  url: string;
  kind: ContentKind;
  title: string;
  summary?: string;
  bodyMd?: string;
  authorId?: string;
  authorName?: string;
  publishedAt?: string;
  coverUrl?: string;
  stats?: Metrics;
  tags?: string[];
  raw: unknown;
}

interface SourceAdapter {
  meta: {
    id: string;                 // 'bilibili.hot'
    platform: Platform;
    kind: 'hot' | 'search' | 'read';
    name: string;
    auth: 'none' | 'cookie' | 'login' | 'api_key';
    rateProfile: string;
    capabilities: string[];
  };
  hot?(ctx: SourceContext): Promise<RawItem[]>;
  search?(query: string, opts: SearchOptions, ctx: SourceContext): Promise<RawItem[]>;
  read?(ref: string, ctx: SourceContext): Promise<RawItem | null>;
}
```

`SourceContext` 只读。适配器实际读取的字段：`{ http, browser, logger, clock, config, signal, lookup, headless, browserTimeoutMs }`（`headless` / `browserTimeoutMs` 目前仅部分登录态/公众号路径使用）。适配器不得写库。

> 契约现状：`lib/ports/source-port.js` 只校验 `meta` 与“至少存在 hot/search/read 之一”；三种调用签名（`hot(ctx)`、`search(query, opts, ctx)`、`read(url, ctx)`）、可选 `canHandle` 与 ctx 字段由 runner / search-service / read-service 分别组装，尚未在 port 中强制。新增适配器时以这三处真实调用为准。

### 3.1A 登录态源适配器

- `lib/adapters/sources/login/search.js` 提供 6 路登录态搜索：zhihu、weibo、xiaohongshu、douyin、kuaishou、x；`lib/adapters/sources/search/wechat.js` 提供公开公众号搜索（Google News RSS 公开索引 + 浏览器跳转解析 mp.weixin 链接，`auth: 'none'`，不需要登录）；`login/read.js` 提供 9 路登录态读取：zhihu 回答、zhihu 主页、weibo、xiaohongshu、douyin、kuaishou、x、wechat 历史、bilibili 空间。
- 登录态适配器声明 `auth: 'login'` 与 `loginUrl`，经 `AccountAdapter.status()` + CDP `PageSession` 执行；只有明确 `logged_in` 才解析页面，`unknown` / `logged_out` / 跳转登录页 / 导航失败均返回 `NOT_LOGGED_IN`，不得把登录墙当空成功。
- `SearchService` / `ReadService` 接收 `browser` 与 `accountRegistry`；登录态读取适配器排在公开读取之前按 `canHandle` 认领，`web.read` 兜底；`ReadService` 的错误响应保留 `details.loginUrl`。
- 登录态源未登录时不泄露 Cookie，不写库；`process-utils` 的 profile 进程匹配按路径边界处理，避免 `.../x` 误匹配 `.../xiaohongshu`。
- SSRF 防护分层：`lib/infra/http/client.js` 连接前固定已审核 IP（直连用 pinned lookup，代理环境经 `HTTP(S)_PROXY`/`ALL_PROXY` CONNECT 到该 IP），TLS SNI/证书仍按原始主机名校验，防 DNS rebinding；拒绝私网/环回/链路本地/组播与 IPv4-mapped/压缩 IPv6，重定向逐跳重新校验；代理环境默认用 Cloudflare DoH（固定 1.1.1.1 连接、同时查 A/AAAA 并逐项做公网校验）解析，失败回退系统 lookup，避免本机 DNS 污染；仅同仓固定可信源（NewsNow Fastbull）可显式传 `proxyHostname: true` 让 CONNECT 使用主机名，连接目标仍限 80/443 且来自固定源表。浏览器侧所有页面/子资源先经本地受控出口代理 `lib/browser/egress-proxy.js`（启动参数禁用回环绕过与 QUIC，代理审核并固定公网 IP、仅允许 80/443，HTTPS 经 CONNECT 透传由 Chrome 完成 SNI/证书校验；上游 CONNECT 有独立超时），再叠加 `shared.js` 的 `installRequestGuard`：CDP `Fetch.enable('*')` 阶段 document 走 `guardNavigationUrl`（公网 IP + 平台 host 白名单 + 80/443），子资源只放行公网 HTTP(S)，守卫缺失或启用失败按 fail-closed 抛 `BROWSER_UNAVAILABLE`；登录态页面和 `wechat.search` 都接入该守卫，`CdpConnection.on` 支持持久事件监听；`BrowserRuntime` 共享代理按引用计数与串行队列启停，`launch` 失败时释放占位并清理无实例代理。

### 3.1B 热榜源补充

- 57 路热榜 = 16 路原生（`sspai`、`github`、`bluesky`、`mastodon`、`xueqiu`、`rsshub` 及原有 10 路）+ 41 路 NewsNow 协议兼容解析器。NewsNow 上游请求/解析逐源重写在 `lib/adapters/sources/newsnow/`，不依赖外部 NewsNow 服务（`config.rsshubUrl` 仅给原生 `rsshub.hot` 兜底；未配置时该源返回明确 `INVALID_INPUT`）。
- 41 路每源都有独立录制 fixture：`fixtures/newsnow/<upstream>.json`，包含请求序列、状态/响应头/正文或二进制 base64、`expected` 计数/首条/归一化行数；`tests/adapters-newsnow.test.mjs` 逐源离线回放，不以代表源代替。
- `lib/adapters/sources/newsnow/helpers.js` 统一时间解析（ISO、Unix 秒/毫秒、`HH:mm`、`MM月DD日`）与 HTML 实体/标签清洗、空白归一；`xueqiu`/`gelonghui`/`aihot` 等有定制解析；Fastbull 主域名对公网 IP 直连返回 `accessDenied`，因此该固定源使用 `proxyHostname: true` 经出口代理按主机名 CONNECT。
- 来源口径：注册 57 路，其中 NewsNow 41 路；`rsshub.hot` 需配置 `rsshubUrl`。逐源唯一性除 `producthunt.hot` 50 条/48 唯一 URL/50 唯一 ID（有意保留同 URL 不同产品 ID）外，成功源均 `uniqueUrls === uniqueIds === count`。

### 3.1C 设置与诊断

- `SettingsService` 运行期设置存 `settings` 表并热生效：`rateLimitProfile`（conservative/standard/loose）、`disabledSources`（同时过滤热榜、搜索、读取源，启动时校验为已知源 ID）、`autoSync`（自动同步已登录账号，30 分钟周期）、`uiPrefs`；profile 级配置仍只读。`/sources/:id` PATCH 走同一校验；来源开关覆盖三类 registry 的并集。
- 设置页 5 分区（存储、采集、账号、界面、诊断）：运行状态/DB/文件数/保留天数、备份/全量导出/导入/清理缓存/清理日志、来源开关与限速档保存、账号自动同步与退出、诊断源健康/失败源/冷却/事件/日志；`/settings/cleanup` 需确认参数。
- 诊断 API：`GET /health`、`/diagnostics`、`/runs`（可按 source 过滤）、`/events`、`/settings`；`topicbar_settings` 提供 `get/set/health/export` 与备份动作。诊断对运行错误/事件 payload 脱敏，日志/源健康/冷却/运行记录聚合展示；成功抓取清理平台冷却，解除冷却同步账号 meta；每日保留任务在 `retentionDays>0` 时清理过期抓取缓存，日志按天切割保留 30 天，均不触碰素材、选题、账号、备份。

### 3.2 AccountPort

```ts
interface AccountAdapter {
  meta: {
    platform: Platform;
    id: string;
    auth: 'login';
    rateProfile: string;
  };
  login(ctx: AccountContext): Promise<LoginSession>;     // 打开有头窗口，返回句柄
  status(ctx: AccountContext): Promise<LoginState>;      // logged_in/logged_out/expired
  profile(ctx: AccountContext): Promise<AccountProfile>;
  works(ctx: AccountContext, opts: PageOptions): Promise<RawItem[]>;
  favorites?(ctx: AccountContext, opts: PageOptions): Promise<RawItem[]>;
  download?(ctx: AccountContext, item: ContentItem, dest: string): Promise<DownloadResult>;
}
```

### 3.2A 对标账号公开读取（2026-12-28 用户裁决）

「对标账号」不是用户自己的账号：添加/同步对标账号不得要求登录、不得读取 Cookie。公开读取由 `lib/accounts/public-benchmark.js` 提供，与 `AccountPort` 分离；`AccountPort` 只服务「我的账号」的登录态资料/作品。

公开读取接口：

| 平台 | 资料 | 作品 | 当前能力说明 |
|---|---|---|---|
| B站 | ✅ 公开 card/relation | ✅ 公开动态 feed | 目标为 `space.bilibili.com/<mid>`，最多读取 20 条；匿名首访偶发只返回 12 条，做最多两次有界重试后按当次真实条数写入 `limitations` |
| 微博 | ✅ m.weibo.cn | ⚠️ 约 10 条 | 公开接口只稳定返回首屏，需在结果标注限制 |
| 抖音 | ✅ ies 公开 user/info | ⚠️ 首屏约 8 条 | 公开页反爬限制，需在结果标注限制 |
| X | ✅ FxTwitter | ⚠️ 受上游波动 | 通过浏览器会话调用 FxTwitter 公开 API；可到 20 条也可能不足或失败，条数以本次结果为准，上游不可用/限频时给明确错误 |
| 小红书 | ⚠️ 需 `xsec_token` | ⚠️ 需 `xsec_token` | 只接受带 token 的公开主页链接，无 token 时给 `PLATFORM_LIMITED` |
| 知乎/公众号/快手 | ❌ | ❌ | 知乎匿名请求被重定向到登录风控页（HTTP 403）；公众号没有公开账号主页且视频号需客户端登录；快手没有无需登录的公开主页（login-only）；明确返回 `PLATFORM_LIMITED`，不伪造数据 |

调用契约：公开读取需要传入匿名浏览器会话的 `page`；抖音与 X 的资料读取还需要传入 `http`（`fetchPublicBenchmark({ platform, target, http, page, limit })`）。若公开结果中带 `worksError`，`worksStopReason` 固定为 `error`。

公开读取结果统一为 `{ profile, works, worksCount, enoughWorks, limitations }`；不得把公开读取伪装成登录态成功。
`limitations` 必须由本次 `worksCount` / `worksStopReason` / 错误码驱动，不得写固定文案；小红书带 `xsec_token` 的分支在无法取得真实 token 时须如实标注未实测/受限，不得回退到登录态。

### 3.2B AccountService 与 BenchmarkService

- `lib/app/account-service.js` 为薄门面，组合 `lib/app/accounts/{dto,self-sync,benchmark-sync,session-manager}.js` 同时提供账号与对标能力；由 `lib/index.js` 组合根显式注入 `accountRegistry`、`accountPlatforms`、`benchmarkPlatforms`、`fetchPublicBenchmark`、`parsePublicTarget`、`installRequestGuard`、`guardNavigationUrl`、`enqueue` 等依赖（守卫缺失 fail-closed）。API 路由与 `topicbar_accounts` 共用同一 `services.accounts`，数据变更写 event 并保持 UI/工具一致。
- 登录会话：`login` 与 `sessionStatus`/`logout` 共用平台串行队列；`login` 先停止该平台无头实例，启动有头窗口，安装受控出口与 `Fetch` 请求守卫后打开平台登录页，返回 `pending`；`sessionStatus` 在本平台有头实例存在时调用适配器 `status()`，仅 `logged_in` 才同步资料/作品/按能力声明的收藏并创建或更新「我的账号」，随后关闭有头窗口；状态 `unknown` 对外映射 `failed`，已登录账号失效统一转 `expired`；`logout` 停止该平台并删除该平台与 `<platform>__public` 匿名 profile，账号行置 `logged_out`，不删除内容。未声明/未安装浏览器运行时统一 `BROWSER_UNAVAILABLE`。
- 我的账号：仅能由登录流程创建；`sync` 按适配器能力同步资料/作品/收藏并归一化/入库，作品按 `normalizeRawItem` + 爆款计算；收藏仅当 `capabilities.favorites === true` 且实现 `favorites()` 时调用，不支持或失败时写 `limitations`/`partialErrors`/`favoritesError`，不吞资料/作品结果；整体失败按 `markAccountError` 写冷却/错误；登录失效写 `expired`，限流按 30 分钟起指数退避（上限 360 分钟、等级封顶 5）写冷却时间，冷却期返回 `RATE_LIMITED`；已登录我的账号不可直接移除（`CONFLICT`）。
- 对标账号：`add` / `benchmark` / `refresh` 仅走公开无登录读取（`fetchPublicBenchmark`），不调用 `status()`、不读取 Cookie；公开读取使用独立的 `<platform>__public` 匿名 profile，不与会话 profile 共用；平台必须存在于公开对标白名单，实际作品数与 `limitations` / `worksStopReason` 由当次读取驱动；`add` 在队列内对已存在账号落 `meta.target`/分组/备注并刷新；`remove` 只删账号记录与关联，不删除已入库内容。
- 作品与趋势：`works` 由 `account_works` 关联读取，返回 `interactions`（赞 + 评 + 转 + 藏）与基于账号中位数的 `viralLevel`，支持 `latest|published|hot|interactions|viral|likes|comments|shares`（`recent` 为 `latest` 别名）排序，非法排序抛 `INVALID_INPUT`；`snapshots` 仅返回最近 90 条，按 `captured_at` 升序；同步时按天写入 `account_snapshots`（同账号同日覆盖）。
- HTTP API 均位于 `/topicbar/api` 下并仅 owner 可访问：`GET/POST /accounts`、`GET/PATCH/DELETE /accounts/:id`、`POST /accounts/:id/sync`、`GET /accounts/:id/works`、`GET /accounts/:id/snapshots`、`POST /account-sessions/:platform/login`、`GET /account-sessions/:platform/status`、`POST /account-sessions/:platform/logout`、`GET /benchmark`、`POST /benchmark/:id/refresh`；账号 id 含冒号时经 URL 编解码。

### 3.2C 账号页与对标页（客户端）

- 单文件客户端 `client/src/index.js`（无 JSX，`React.createElement`）在 `TopicBarApp` 中挂载 `AccountsPage`/`BenchmarksPage`；复用 DSH CSS 变量与既有 `tb-*` 组件，不引入新依赖或构建框架。
- 账号页固定渲染 8 平台卡片；会话状态来自 `login` 返回的 pending 与 `GET /account-sessions/:platform/status` 轮询后的 `loggedIn/running/state`，并映射到 `logged_in/logged_out/expired/failed/pending` 数据态；登录成功刷新账号并展示同步结果，关闭/超时/失败给出明确文案；快手/公众号不提供资料同步时显示限制说明，不提供同步按钮。
- 对标页以 `/benchmark` 返回的 `groups/accounts` 渲染分组 tabs 与卡片；添加、刷新（单项与全部）、编辑分组/备注、删除分别调用 `POST /accounts`、`POST /benchmark/:id/refresh`、`PATCH /accounts/:id`、`DELETE /accounts/:id`；作品来自 `/accounts/:id/works?sort=&limit=&offset=`，支持 `latest/hot/likes/viral`；趋势来自 `/accounts/:id/snapshots`，按时间升序绘制两条各自 min/max 归一化的 SVG 折线。
- 所有可变操作后以 `onChanged` 触发页面刷新；错误统一经 `tbErrorText` 将 `NOT_LOGGED_IN`/`BROWSER_UNAVAILABLE`/`PLATFORM_LIMITED` 等错误码映射为可操作提示；`1024/1440` 与 DSH 深色主题通过真实 Chrome CDP 检查。
- 请求竞态与取消：账号页/对标页列表、卡片作品与快照请求使用 `AbortController`；对标页列表与“刷新全部”共用 `tbCreateRequestGate()`（中止并作废旧请求、序号保护、成功/失败/中止按当前请求清理 `loading/busyAll`），仅最新响应落地，组件卸载会取消。登录状态轮询在 `document.hidden` 时暂停，`state='failed'` 或 `running:false` 且未登录时停止并清理会话；`adapter.status()` 抛异常时服务端也关闭守卫/页面并停止该平台浏览器。
- 无浏览器降级：B站/抖音/X 公开对标可通过 HTTP 读取公开资料；B站作品必须经浏览器读取，无浏览器时保留资料但作品返回 `worksError` / `worksStopReason='error'`，不伪造；微博/小红书公开对标及登录态账号同步/登录明确返回 `BROWSER_UNAVAILABLE`；页面展示不可用原因。账号/对标/作品 DTO 的 `url`、`canonicalUrl` 经分享令牌清理（数据库保留原值），不返回 `xsec_token`。
- 弹层：对标编辑分组/备注打开后可通过关闭按钮退出；账号退出确认与操作按钮在请求期间禁用，退出请求完成前保持等待文案。

### 3.3 存储与浏览器契约

存储接口没有单独的 port 文件：以 `lib/infra/sqlite/repositories/index.js` 返回的仓储集合（`items`、`metrics`、`materials`、`topics`、`accounts`、`sources`、`fetchRuns`、`events`、`settings`、`transaction`）为准，数据模型见 §5。

浏览器接口同样没有单独的 port 文件：以 `lib/browser/runtime.js` 的 `createBrowserRuntime`（`ensureBrowser` / `newSession` / `profileDir`）与 §7 为准；底层启动系统 Chrome/Edge（`--remote-debugging-port=0 --user-data-dir=<profileDir>`），Node 内置 `WebSocket` 连 CDP，不依赖 Playwright/Python/OpenCLI。

---

## 4. 采集运行流程

```
Scheduler / Manual
      │
      ▼
SourceRegistry.get(id) ──► AdapterRunner.run(adapter, params)
      │                          │
      │                          ├─ RateLimiter.acquire(kind:key)  // 热榜 hot:<sourceId>；搜索 search:<platform>；阅读 read:<platform>
      │                          ├─ HttpClient / BrowserSession
      │                          ├─ adapter.hot/search/read()
      │                          ├─ Normalizer.toContentItem()
      │                          ├─ Deduper.dedupe()
      │                          ├─ Repository.upsert + MetricsSnapshot
      │                          ├─ FetchRun + Event
      │                          └─ 返回统一结果
      ▼
Application Service（Hot/Search/Read）──► HTTP API / Agent Tool / UI
```

**错误分类**

| 错误码 | 触发 | 行为 |
|---|---|---|
| `NOT_LOGGED_IN` | 页面跳登录/接口 401 | 返回登录引导；不重试 |
| `RATE_LIMITED` | 429/300017/验证码页 | 平台冷却 + 指数退避 |
| `NOT_FOUND` | 404/内容删除 | 返回空，不重试 |
| `TIMEOUT` | 超时 | 重试 1 次后返回 |
| `PARSE_ERROR` | 结构变化/空结果 | 记录 raw 片段，提示适配器维护 |
| `SOURCE_DOWN` | 连续 5xx/网络错误 | 标记源不健康，30 分钟后重试 |
| `INVALID_INPUT` | 参数错误 | 直接返回 |
| `STORAGE_ERROR` | SQLite/文件失败 | 回滚事务，报错 |

---

## 5. 数据存储

### 5.1 目录

```
<dataDir>/
├── topicbar.db          # 主库（WAL）
├── topicbar.db-wal
├── topicbar.db-shm
├── files/               # 内容寻址文件
│   └── ab/cd/abcdef...  # sha256 前 4 位两级目录
├── exports/             # 导出临时文件
├── backups/             # 每日/迁移前备份
├── logs/                # 本地日志
├── runtime/             # 内置浏览器运行时（如需）
└── browser/             # 独立浏览器 profile（登录态）
```

### 5.2 完整 DDL（SQLite，STRICT）

> 所有时间用 ISO8601 UTC 文本；JSON 字段用 TEXT 存 `json_object`；金额/计数用 INTEGER。
> 共 **21 张普通表 + 2 张 FTS 虚表**（`content_fts`、`material_fts`）；以 `lib/infra/sqlite/migrations/0001_init.sql`–`0006_subscriptions_and_feedback.sql` 为唯一执行真源，本节汇总表结构。

```sql
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  checksum TEXT NOT NULL,
  applied_at TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS sources (
  id TEXT PRIMARY KEY,
  platform TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('hot','search','read','account')),
  category TEXT,
  name TEXT NOT NULL,
  auth TEXT NOT NULL CHECK (auth IN ('none','cookie','login','api_key')),
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0,1)),
  rate_profile TEXT NOT NULL,
  config_json TEXT,
  last_success_at TEXT,
  last_error_at TEXT,
  error_count INTEGER NOT NULL DEFAULT 0
) STRICT;

CREATE TABLE IF NOT EXISTS content_items (
  id TEXT PRIMARY KEY,
  platform TEXT NOT NULL,
  native_id TEXT,
  kind TEXT NOT NULL CHECK (kind IN ('article','video','note','post','answer','thread','page')),
  url TEXT NOT NULL,
  canonical_url TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT,
  body_md TEXT,
  author_id TEXT,
  author_name TEXT,
  author_avatar TEXT,
  published_at TEXT,
  fetched_at TEXT NOT NULL,
  cover_path TEXT,
  stats_json TEXT,
  tags_json TEXT,
  content_hash TEXT NOT NULL,
  dedupe_group TEXT,
  raw_json TEXT,
  deleted_at TEXT
) STRICT;

CREATE INDEX IF NOT EXISTS idx_items_platform ON content_items(platform, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_items_hash ON content_items(content_hash);
CREATE INDEX IF NOT EXISTS idx_items_dedupe ON content_items(dedupe_group);

CREATE TABLE IF NOT EXISTS metrics_snapshots (
  item_id TEXT NOT NULL REFERENCES content_items(id) ON DELETE CASCADE,
  captured_at TEXT NOT NULL,
  views INTEGER,
  likes INTEGER,
  comments INTEGER,
  shares INTEGER,
  favorites INTEGER,
  danmaku INTEGER,
  extra_json TEXT,
  PRIMARY KEY (item_id, captured_at)
) STRICT;

CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  platform TEXT NOT NULL,
  native_id TEXT NOT NULL,
  handle TEXT,
  display_name TEXT,
  avatar_path TEXT,
  is_self INTEGER NOT NULL DEFAULT 0 CHECK (is_self IN (0,1)),
  group_name TEXT,
  login_state TEXT NOT NULL DEFAULT 'unverified'
    CHECK (login_state IN ('logged_in','logged_out','expired','unverified')),
  last_sync_at TEXT,
  meta_json TEXT
) STRICT;

CREATE TABLE IF NOT EXISTS account_snapshots (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  captured_at TEXT NOT NULL,
  followers INTEGER,
  following INTEGER,
  posts INTEGER,
  likes INTEGER,
  extra_json TEXT,
  PRIMARY KEY (account_id, captured_at)
) STRICT;

CREATE TABLE IF NOT EXISTS account_works (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL REFERENCES content_items(id) ON DELETE CASCADE,
  relation TEXT NOT NULL DEFAULT 'work' CHECK (relation IN ('work','favorite','like')),
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  PRIMARY KEY (account_id, item_id, relation)
) STRICT;

CREATE TABLE IF NOT EXISTS materials (
  id TEXT PRIMARY KEY,
  item_id TEXT REFERENCES content_items(id) ON DELETE SET NULL,
  type TEXT NOT NULL CHECK (type IN ('link','text','image','file')),
  title TEXT NOT NULL,
  text_content TEXT,                 -- 纯文本素材正文或文件提取文本
  note TEXT,
  source_url TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

-- 0002_material_item_unique.sql：每个 content item 至多一条素材
-- 0003_topic_evidence_restrict.sql：重建 topic_evidence，material_id 删除改为 RESTRICT（证据存在时禁止删素材）
CREATE UNIQUE INDEX IF NOT EXISTS idx_materials_item_unique
  ON materials(item_id) WHERE item_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS material_assets (
  material_id TEXT NOT NULL REFERENCES materials(id) ON DELETE CASCADE,
  path TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  mime TEXT,
  bytes INTEGER,
  kind TEXT NOT NULL CHECK (kind IN ('cover','media','content','attachment')),
  PRIMARY KEY (material_id, path)
) STRICT;

CREATE TABLE IF NOT EXISTS tags (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  color TEXT
) STRICT;

CREATE TABLE IF NOT EXISTS material_tags (
  material_id TEXT NOT NULL REFERENCES materials(id) ON DELETE CASCADE,
  tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY (material_id, tag_id)
) STRICT;

CREATE TABLE IF NOT EXISTS topics (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  angle TEXT,
  audience TEXT,
  platform TEXT,
  score_json TEXT,
  keywords_json TEXT,
  status TEXT NOT NULL DEFAULT 'idea'
    CHECK (status IN ('idea','researching','ready','used','archived')),
  rationale TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS topic_evidence (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  topic_id TEXT NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
  item_id TEXT REFERENCES content_items(id) ON DELETE CASCADE,
  material_id TEXT REFERENCES materials(id) ON DELETE CASCADE,
  quote TEXT,
  weight REAL NOT NULL DEFAULT 1.0,
  CHECK ((item_id IS NOT NULL) + (material_id IS NOT NULL) = 1)
) STRICT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_evidence_item ON topic_evidence(topic_id, item_id) WHERE item_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_evidence_material ON topic_evidence(topic_id, material_id) WHERE material_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_evidence_topic ON topic_evidence(topic_id);

CREATE TABLE IF NOT EXISTS fetch_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source_id TEXT NOT NULL,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  status TEXT NOT NULL CHECK (status IN ('running','ok','partial','error')),
  items_count INTEGER NOT NULL DEFAULT 0,
  error_code TEXT,
  error_message TEXT,
  duration_ms INTEGER
) STRICT;

-- 内容与来源的关联：同一内容可来自热榜/搜索/账号作品，多来源均可查
CREATE TABLE IF NOT EXISTS content_item_sources (
  item_id TEXT NOT NULL REFERENCES content_items(id) ON DELETE CASCADE,
  source_id TEXT NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  fetch_run_id INTEGER REFERENCES fetch_runs(id) ON DELETE SET NULL,
  rank INTEGER,
  PRIMARY KEY (item_id, source_id)
) STRICT;

CREATE INDEX IF NOT EXISTS idx_cis_source ON content_item_sources(source_id, last_seen_at DESC);
CREATE INDEX IF NOT EXISTS idx_cis_run ON content_item_sources(fetch_run_id, item_id);

CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  payload_json TEXT,
  created_at TEXT NOT NULL
) STRICT;

CREATE INDEX IF NOT EXISTS idx_events_entity ON events(entity_type, entity_id, created_at);

-- 0006_subscriptions_and_feedback.sql（普通表 17 -> 21）
CREATE TABLE IF NOT EXISTS keyword_subscriptions (
  id TEXT PRIMARY KEY CHECK (length(trim(id)) > 0),
  name TEXT,
  rule TEXT NOT NULL CHECK (length(trim(rule)) > 0),
  platforms_json TEXT,
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0,1)),
  max_hits_per_run INTEGER CHECK (max_hits_per_run IS NULL OR max_hits_per_run > 0),
  last_matched_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE INDEX IF NOT EXISTS idx_subscriptions_enabled ON keyword_subscriptions(enabled, updated_at DESC);

CREATE TABLE IF NOT EXISTS subscription_hits (
  subscription_id TEXT NOT NULL REFERENCES keyword_subscriptions(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL REFERENCES content_items(id) ON DELETE CASCADE,
  matched_at TEXT NOT NULL,
  matched_terms_json TEXT,
  state TEXT NOT NULL DEFAULT 'unread' CHECK (state IN ('unread','read','saved','dismissed')),
  PRIMARY KEY (subscription_id, item_id)
) STRICT;

CREATE INDEX IF NOT EXISTS idx_sub_hits_item ON subscription_hits(item_id);
CREATE INDEX IF NOT EXISTS idx_sub_hits_sub_state ON subscription_hits(subscription_id, state, matched_at DESC, item_id);
CREATE INDEX IF NOT EXISTS idx_sub_hits_state ON subscription_hits(state, matched_at DESC, subscription_id, item_id);

CREATE TABLE IF NOT EXISTS creator_signals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  dedupe_key TEXT,
  item_id TEXT REFERENCES content_items(id) ON DELETE SET NULL,
  material_id TEXT REFERENCES materials(id) ON DELETE SET NULL,
  topic_id TEXT REFERENCES topics(id) ON DELETE SET NULL,
  action TEXT NOT NULL CHECK (action IN ('save','adopt','edit','tag','dismiss','mark_used')),
  terms_json TEXT,
  note TEXT,
  created_at TEXT NOT NULL
) STRICT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_creator_signals_dedupe ON creator_signals(dedupe_key) WHERE dedupe_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_creator_signals_item ON creator_signals(item_id) WHERE item_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_creator_signals_material ON creator_signals(material_id) WHERE material_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_creator_signals_topic ON creator_signals(topic_id) WHERE topic_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_creator_signals_created ON creator_signals(created_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS preference_rules (
  id TEXT PRIMARY KEY CHECK (length(trim(id)) > 0),
  facet TEXT NOT NULL CHECK (facet IN ('keyword','author','tag','platform')),
  value TEXT NOT NULL CHECK (length(trim(value)) > 0),
  scope TEXT NOT NULL DEFAULT '*' CHECK (length(trim(scope)) > 0),
  stance TEXT NOT NULL CHECK (stance IN ('boost','demote','hide')),
  note TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (facet, value, scope)
) STRICT;

CREATE INDEX IF NOT EXISTS idx_preference_rules_scope ON preference_rules(scope, stance, facet);
```

### 5.3 全文检索

```sql
CREATE VIRTUAL TABLE IF NOT EXISTS content_fts USING fts5(
  title, summary, body_md, author_name,
  content='content_items', content_rowid='rowid',
  tokenize='trigram'
);

CREATE VIRTUAL TABLE IF NOT EXISTS material_fts USING fts5(
  title, note, text_content,
  content='materials', content_rowid='rowid',
  tokenize='trigram'
);
```

- 触发器：`content_items` 插入/更新/删除时同步 `content_fts`；`materials` 插入/更新/删除时同步 `material_fts`。
- 若 Node 内置 SQLite 的 FTS5 不支持 `trigram`，降级为 `unicode61` + `LIKE` 前缀；构建时做能力探测并记录。
- 两字查询（<3 字符）trigram 不命中，按方案降级 `LIKE`；三字及以上走 FTS。

### 5.4 迁移

- `migrations/0001_init.sql` 起，每个文件只追加。
- `migrate.js` 在启动时：
  1. 读 `schema_migrations` 最大版本；
  2. 按顺序执行未应用迁移（事务内）；
  3. 执行前备份 `topicbar.db` 到 `backups/pre-migrate-<version>.db`；
  4. 记录 checksum；失败回滚并提示。
- 版本号只增不减；不允许修改历史迁移文件。
- 每次 schema 变更必须更新 ARCHITECTURE 的 DDL 与 PRD 数据字典。
- 每日备份使用 SQLite 一致性快照（`VACUUM INTO` 或 online backup），不直接复制 WAL 中的三文件。
- 导入/恢复采用 staging：解包限额 → staging 还原 DB → 对 staging DB 迁移 → `integrity_check` + `foreign_key_check` + 行数与文件哈希校验 → 停写并原子替换；DB 快照是恢复真源，JSONL 仅用于开放读取与校验。
- 备份实现：`lib/infra/backup/data-manager.js`；`createBackup` 生成 `topicbar-YYYYMMDD-HHMMSS.db`（同日去重）并写 `manifest`/ZIP；`createDailyBackup` 使用 `VACUUM INTO` 当日快照，启动后 60 秒检查、之后每 24h；retention 按 mtime 保留最近 N 份（默认 7，含手动/每日）；`listBackups` 返回名称、时间、大小、kind。
- 设置/清理实现：`lib/infra/logger.js` 以 JSONL 写 `<dataDir>/logs/topicbar-*.log`，按天切割并保留 30 天，字段级脱敏不落 token/cookie/密码；`lib/app/data-service.js` 的 `cleanupCache` 只删除过期缓存内容/关联，不删素材、选题、账号；`cleanupLogs` 清空日志文件；`retentionDays` 每日任务同时执行日志保留。
- 全量导出 ZIP：`manifest.json`（format/version/createdAt/schemaVersion/app/tables/db/data/files/checksums）+ `db/topicbar.db` + `data/<table>.jsonl` + `files/**`；所有条目在 manifest 声明且 SHA-256 校验，导出/导入/恢复均交叉校验 `material_assets` 路径/哈希/字节数（`bytes IS NULL` 视为未知）；拒绝 `filesDir` 与 `browserProfileDir` 双向重叠；导出与导入统一受 `maxImportBytes`（默认 512 MiB）约束。ZIP 写时高压缩比自动回退 STORE，读时区分 DB/JSONL（2 GiB）与普通媒体（100 MiB）限额并对 `inflateRawSync` 施加 `maxOutputLength` 与剩余总预算保护。
- Schema 当前为 v6（21 张普通表 + 2 FTS 虚表）：
  - `0005_topic_keywords.sql` 为 `topics` 添加 `keywords_json TEXT`，`score_json` 保持固定五维结构（仅作基线参考，不代表所有创作者的客观标准）。
  - `0006_subscriptions_and_feedback.sql` 新增 4 张 `STRICT` 表：`keyword_subscriptions`、`subscription_hits`（受 `cleanupCache` 保护，防止清掉未读与已忽略墓碑）、`creator_signals`（显式创作者行为账本，不纳入自动 `generate()` 草稿）、`preference_rules`（三态显式规则 `boost/demote/hide`，本项目扩展 `hide` 硬优先压过 `boost`）。历史迁移只增不改。
- v2.1 信号与偏好模块：
  - `lib/domain/signals.js`（零 I/O）：参考 Celerum/RadarRSS 的有界倒排词桶 + 代表项加权 Dice 事件聚合 `clusterEvents`、按 `sourceId` + 同口径指标/单位计算的 `computeMomentum`（旧无口径快照标 `unknown`）、借鉴 TrendRadar 词组语法并扩展 `-` 别名与双引号短语的无正则 `parseSubscriptionRule` / `matchSubscription`。
  - `lib/domain/preferences.js`（零 I/O）：借鉴 NewsBlur Intelligence Trainer 的多维集中管理理念，仅消费 `creator_signals` 与 `preference_rules` 构建画像并输出 `visibility/affinity/reasons[]`（`hide` 硬优先，具体平台 `scope` 优先于 `*`）。
  - `lib/app/subscription-service.js`、`lib/app/signal-service.js` 及 `lib/infra/sqlite/repositories/{subscriptions,preferences}-repository.js`；通过 `topicbar_signals`（第 8 个工具）与 `/topicbar/api/subscriptions*`、`/topicbar/api/signals*`（静态优先路由，owner 鉴权）对外提供统一能力。
- 导入/恢复：`restoreBackup(name)` 需确认；`importArchive(buffer)` 仅允许空库（空业务表/空文件目录），先校验当前空库，再在 staging 上校验并迁移，最后原子替换；任一阶段失败保留原库，备份替换失败从 staging 前备份恢复。旧 schema 版本在 staging 升级后写入；`sourceSchemaVersion` 与最终 `schemaVersion` 分别返回。
- 去重展示：`normalizer` 将 `dedupe_group` 设为 `content_hash`；迁移 `0004_backfill_dedupe.sql` 回填历史 `content_hash`；`items-repository` 热榜列表按组折叠、组内取最早主条目并返回 `duplicate_count`；`SearchService` 合并跨源同组结果；`ReadService.getItem` 返回 `mergedItems`/`duplicateCount`；`LibraryService.list/favoriteItem` 折叠处理并返回 `mergedMaterials`/`duplicateCount`。
- 离线：客户端 `App` 监听 `online/offline` 显示全局离线条；Discover/Search 离线时禁用联网操作并提示；素材库、选题、导出与本地搜索不依赖网络。`OFFLINE` 为统一错误码，服务端不产生该错误。

---

## 6. 查询与索引策略

| 场景 | 查询 | 索引 |
|---|---|---|
| 热榜列表 | `JOIN content_item_sources WHERE source_id=? ORDER BY rank/last_seen_at` | idx_cis_source |
| 热榜平台/分类 | `JOIN content_item_sources JOIN sources WHERE platform=?/category=?` | idx_cis_source + sources |
| 素材搜索 | `content_fts` / `material_fts` | content_fts / material_fts |
| 去重检查 | `WHERE content_hash=?` | idx_items_hash |
| 选题证据 | `JOIN topic_evidence` | PK |
| 账号作品 | `WHERE account_id=? ORDER BY published_at DESC` | account_works + items |
| 抓取健康 | `WHERE source_id=? ORDER BY started_at DESC LIMIT 1` | fetch_runs(source_id, started_at) |

查询原则：

- 列表页不加载 `body_md`；详情才加载，避免大字段拖慢。
- 分页用 `LIMIT/OFFSET`（<10 万条足够）；未来可换 keyset。
- 素材搜索默认只搜 `materials` 关联内容，不扫全库。

---

## 7. 浏览器运行时（零外部依赖）

### 7.1 目标

登录态平台需要真实浏览器；但不引入 Python、Playwright、OpenCLI、CloakBrowser 运行时依赖。

### 7.2 实现

1. **浏览器发现**：按顺序找 `msedge`、`chrome`、`chromium`（Windows 注册表/常见路径；macOS/linux 常见路径）；找不到时提示安装。
2. **启动**：`<browser> --remote-debugging-port=0 --user-data-dir=<browserProfileDir>/<platform> --no-first-run --no-default-browser-check`；解析 stderr 里的 `DevTools listening on ws://...`；每平台独立 profile 目录，互不复用。
3. **CDP**：Node 内置 `WebSocket` 连接；只允许只读页面操作：`Target.createTarget`、`Page.navigate`、`Runtime.evaluate`、`Page.captureScreenshot` 等；**禁止调用 Cookie 读取类方法（`Network.getAllCookies`、`Network.getCookies`、`Storage.getCookies` 等）**，由 `check-structure.mjs` 静态门禁扫描。
4. **登录**：`BrowserRuntime` 以 platform 为 key；登录前停止该平台无头实例（有头/无头互斥，同一 user-data-dir 不允许两个进程），`headless:false` 启动有头窗口；用户手动扫码/输入；轮询 `status()` 读页面 DOM 判断登录态；登录完成或窗口关闭后停止有头进程并按需重启无头实例。
5. **隔离与退出**：独立每平台 `user-data-dir`；不读取日常浏览器；退出登录先关该平台进程再只删除 `<browserProfileDir>/<platform>/`；Windows 用进程树清理（`taskkill /T /F`）避免残留锁。
6. **兜底**：若 CDP 不可用，平台适配器降级为公开 HTTP（仅公开内容）并提示。

### 7.3 平台账号适配器布局

账号适配器位于 `lib/accounts/`，统一在 `lib/accounts/index.js` 注册：

```
lib/accounts/
├── index.js             # 注册 8 平台账号适配器
├── common.js            # 通用辅助与登录态降级
├── public-benchmark.js  # 匿名公开对标入口
└── <platform>.js        # bilibili/zhihu/weibo/xiaohongshu/douyin/x；wechat 与 kuaishou（loginOnly）经 generic.js 注册
```

登录态搜索/读取只允许调用**页面内只读接口或 DOM 提取**；不点击发布/评论/点赞按钮。

---

## 8. 并发、限速与调度

### 8.1 令牌桶

- 热榜按源（限速 key `hot:<sourceId>`）、搜索/阅读按平台一个 `RateLimiter`：`capacity=1`，`refill` 按 `rateProfile`；同平台多个热榜源互不阻塞。
- 详情：8–18 秒随机间隔；搜索：30 秒/次；热榜：10 分钟/源（默认）。
- 全局信号量：`maxConcurrency`（默认 4）。

### 8.1B 性能基准

- `scripts/seed-perf.mjs`：生成 10 万内容 + 1 万素材 + 57 路热榜源（每源 20 条 links），测 FTS P95、DB 体积（db+wal+shm）、冷启动（`createRuntime` + 首屏 hot list）、热榜首屏 20 次 P95、公开详情、`--live` 57 路全量刷新；输出路径由 `--out` 指定，任一阈值失败退出 1。
- 阈值：冷启动 ≤1.5s、FTS P95 ≤200ms、热榜首屏 ≤3s、57 路全量 ≤90s（全局并发 ≤4、单源超时 10s）、详情 ≤20s、DB ≤2GB。
- 性能压测用 `scripts/seed-perf.mjs` 在目标环境复测；结果取决于硬件、网络和数据量，文档不固化开发机数值。
- 热榜限速按源 `hot:<sourceId>`，同平台多源不互相阻塞；搜索/阅读仍按平台限速。

### 8.2 调度

- 热榜：`setInterval(refreshIntervalMin)`；启动时延迟 5 秒执行一次。
- 账号同步：手动优先，定时可选（P1）。
- 任务队列：内存队列 + 持久化 `fetch_runs`（重启后可看到上次结果）；不引入外部队列。

### 8.3 风控

- 连续 `RATE_LIMITED` 2 次 → 平台冷却 30 分钟；再触发翻倍（60/120/240/360 分钟上限）。
- 冷却状态存 `settings`（`cooldown:<platform>`），UI 显示倒计时。
- 用户可手动“解除冷却”，但需确认风险。

---

## 9. 测试策略

| 层 | 测试 | 工具 |
|---|---|---|
| Domain | 纯函数单测：ID、去重、评分、证据规则 | `node:test` |
| Adapter | fixture 录制 → 归一化 golden test；错误码映射 | `node:test` + `fixtures/` |
| Repository | 临时 SQLite（`:memory:` 或 tmp）CRUD/迁移/事务 | `node:test` |
| Application | mock Port 的用例测试 | `node:test` |
| API | 路由级测试（http server） | `node:test` |
| E2E | headless DSH 安装插件 → 调用工具 → 查 DB | shell 脚本 |
| 性能 | 10 万条种子数据，搜索 P95 <200ms | 脚本 |

**契约测试**：每个适配器必须提供 `fixtures/*.json`（真实响应脱敏）与 `expected.json`；CI 比对归一化结果。新增平台未带 fixture 不允许合并。

---

## 10. ADR（架构决策记录）

| 编号 | 决策 | 理由 | 影响 |
|---|---|---|---|
| ADR-001 | 单插件、零插件依赖 | 用户明确要求；避免版本耦合与双路径 | 所有能力内置，体积更大但可控 |
| ADR-002 | SQLite + 文件目录，不引入外部数据库 | Node 24 内置 `node:sqlite`；零原生依赖；开放格式 | 单机上限高，备份简单 |
| ADR-003 | 生产依赖只用 Node 内置模块 | 100 年可维护；避免供应链与编译问题 | 开发量增加，但可控 |
| ADR-004 | 浏览器引擎用系统 Chrome/Edge + CDP | 零 Python/Playwright/扩展依赖；登录态隔离 | 需处理不同浏览器版本差异 |
| ADR-005 | 统一 `ContentItem` 模型 | 数据统一，UI/工具/导出不再分平台 | 平台字段进 `raw` |
| ADR-006 | 指标与事件只追加 | 可追溯、可复盘、可迁移 | 存储略增，换长期价值 |
| ADR-007 | FTS5 全文检索 | 本地、快、零依赖 | 中文分词需能力探测 |
| ADR-008 | UI 与 Agent 工具共用 Application | 避免两套逻辑 | 接口设计需先定 |
| ADR-009 | 只读白名单 | 低风险、合规 | 不做发布/互动 |
| ADR-010 | 数据全量导出 zip（db+files+manifest） | 永不锁定 | 导出/导入需版本兼容 |
| ADR-011 | 适配器自动发现 + 元数据 | 新增平台零核心改动 | 需约定目录规范 |
| ADR-012 | 产品名 TopicBar / 包名 dsh-topicbar | 与中文名对应、可品牌化 | 无 |
| ADR-013 | 内容—来源关联表 `content_item_sources` + `sources.category` | 同一内容多来源（热榜/搜索/账号作品），支持按源/分类筛选与抓取留痕 | 需维护关联表与索引 |
| ADR-014 | 一平台目录输出多个 Source descriptor；Source ID `<platform>.<kind>[.<name>]`；Platform 枚举追加扩展平台与 NewsNow 站点 | 能力独立注册、限速/评分语义不丢失 | 需维护平台与源映射表 |
| ADR-015 | Material 正文 + `material_fts`；TopicEvidence 支持 `material_id` | 纯文本/上传文件素材可检索、可成为证据 | 证据约束用 CHECK + 部分唯一索引 |
| ADR-016 | HTTP 采集 SSRF 防护 + raw 路由 owner 校验 | 防止 Agent 被诱导访问本机/内网；敏感操作仅 owner | 需 DNS 复核与重定向逐跳校验 |
| ADR-017 | 导入/恢复 staging 流程 + DB 快照为恢复真源 | 旧备份可迁移、失败可回滚、避免半新半旧 | 导入需停写与原子替换 |
| ADR-018 | 每平台独立浏览器 profile + 平台会话模型 + 快手 login-only | 退出只清该平台、避免 profile 锁、兑现 PRD 快手能力 | 进程管理复杂度上升 |

---

## 11. “100 年”检查清单（发布前逐项打勾）

- [ ] 数据目录可整体复制到新机器，打开即用。
- [ ] 全量导出 zip 在空库导入后，条目数/素材数/选题数/文件哈希一致。
- [ ] 所有表可导出 JSONL；字段有文档。
- [ ] `schema_migrations` 完整；迁移前有备份；回滚演练通过。
- [ ] `package.json` 无任何 DSH 插件依赖；`node_modules` 无生产依赖（除构建期）。
- [ ] 代码中无 `import` 其他插件路径；无全局安装命令。
- [ ] 断网状态下素材库/选题/导出可用。
- [ ] 卸载重装后，数据目录保留可恢复。
- [ ] 适配器契约测试全部通过；新增平台流程有文档。
- [ ] 备份/恢复/导出操作有 UI 与 CLI 两条路径。
- [ ] 所有平台写操作在代码层不存在（不是“注释掉”）。
- [ ] raw 路由校验 owner；采集 URL 通过 SSRF 拒绝测试（127.0.0.1/私网/重定向）。
- [ ] 41 路 NewsNow 逐源 fixture + golden 测试通过。
- [ ] 纯文本/上传文件素材可创建、FTS 搜索并成为选题证据。
- [ ] Windows 数据目录 ACL 仅当前用户可读写（`icacls` 校验）。
- [ ] 代码中不存在 Cookie 读取 CDP 方法（`Network.getAllCookies` 等）。
