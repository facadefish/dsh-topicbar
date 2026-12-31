# 选题吧（TopicBar）产品需求文档

- 文档版本：v1.0（实现基线）
- 日期：2026-12-26（最后更新 2026-12-29）
- 状态：v1.0.1 + v2.1 方向修正已实现（schema v6 / 21 表 / 8 工具 / 358 项测试）
- 插件包名：`dsh-topicbar`
- 插件显示名：选题吧
- 项目目录：本仓库根目录
- 目标运行环境：DeepSeek Harness Web（DSH）个人本机

---

## 0. 一句话

**选题吧是一个完全独立、数据统一、长期可维护的本地「选题工作台」**：把全网热点、平台搜索、对标账号、素材收藏收进同一个数据库，围绕「选题」串成一条可追溯的证据链，既能在侧边栏里点着用，也能被 Agent 直接调用。

它**不读取、不调用、不依赖任何其他 DSH 插件**；所有采集能力随插件内置。其他开源项目只作为调研参考与可借鉴实现，代码按许可改造后聚合进本插件。

---

## 1. 产品定位与命名

### 1.1 为什么叫选题吧

- 中文名「选题吧」：吧既是“来吧”的语气，也是“主题栏/工作台”的意象——打开就是选题。
- 英文名 **TopicBar**：Topic（选题） + Bar（吧/工作台），与中文名一一对应，短、可读、可做品牌。
- 包名 `dsh-topicbar`：符合 DSH 插件命名习惯，同时不与其他插件产生命名关系。

### 1.2 产品定位

面向个人自媒体运营者、产品经理、独立开发者的**本地情报搜集与信号转化工作台**。

**第一性原理优先级**：
1. **核心**：**情报搜集、聚合与信号转化**——足够多、真实、高质量、干净的热点、关键词推送、搜索、阅读、对标作品与趋势信号，是好选题的唯一来源。
2. **复利**：**创作者自己的判断与偏好沉淀**——没有统一选题规则，只有创作者本人的意见（收藏、采用、改写、打标、忽略、硬屏蔽、已用）。
3. **附带**：**个性化灵感推荐**——基于「真实信号 × 创作者偏好」提供启发，绝不代替创作者决定。

### 1.3 设计信条

1. **独立**：装这一个插件就够了。不要求、不提示、不探测、不复用其他插件。
2. **统一**：所有平台、所有来源、所有素材、所有选题共用一套领域模型和一个数据库。
3. **可追溯**：每个选题都能回到具体素材、原文链接、抓取时间和数据快照。
4. **可长期**：开放格式、稳定 ID、版本化迁移、随时导出；不把用户锁进任何服务或插件。
5. **克制**：只读、限速、可停手；不做平台写操作，不绕过验证码；不做未经授权的外部消息推送。

---

## 2. 目标与非目标

### 2.1 目标

| 编号 | 目标 | 可验证结果 |
|---|---|---|
| G1 | 情报搜集与质量 | 内置 57 路热榜源、30 分钟刷新，失败源不拖垮整体；提供源健康、24h 新增、正文完整率与双样本趋势覆盖率报告 |
| G2 | 关键词推送与聚合 | TrendRadar 风格词组订阅（普通词、`+必须词`、`!/-排除词`）+ 本地收件箱（`unread/read/saved/dismissed`）；跨平台有界事件聚合与同口径升温趋势 |
| G3 | 一处搜与读 | 17 搜索源 / 21 阅读源统一成 `ContentItem`，结果与热榜共享采集与订阅命中链路 |
| G4 | 素材与对标沉淀 | 粘贴链接、搜索结果、热榜与订阅命中一键入素材库；对标账号资料、作品列表、快照与异常爆款识别 |
| G5 | 创作者偏好与灵感参考 | 显式 `creator_signals` 行为账本 + NewsBlur 启发的三态规则（`boost`/`demote`/`hide`，`hide` 硬优先）；附带灵感参考仅作启发，须创作者确认才建卡；既有四维评分仅作基线参考 |
| G6 | 架构可长期 | 零插件依赖、Node 内置能力优先、SQLite（schema v6 / 21 表）+ 文件、版本化迁移、全量导出与 8 个 Agent 工具 |

### 2.2 非目标

- ❌ 不做创作、排版、配图、视频生成。
- ❌ 不做发布、评论、点赞、关注、私信等任何平台写操作。
- ❌ 不做多租户、云同步、团队协作。
- ❌ 不依赖付费数据接口作为核心能力；不把付费源设成默认。
- ❌ 不绕过验证码、不破解签名、不伪造设备指纹、不批量注册。
- ❌ 不做“全网爬虫”：只覆盖明确列出的平台与源，超出范围的用“粘贴链接”兜底。

---

## 3. 用户与场景

### 3.1 用户

- 主要用户：一个人运营 1–3 个自媒体账号的创作者/产品经理。
- 使用环境：Windows 本机、DSH Web、单用户。
- 技术水平：不需要懂命令行；安装与登录由插件界面引导。

### 3.2 典型场景

1. **早间扫热点**：打开选题吧 → 今日热点按平台分组 → 按领域关键词过滤 → 收藏 3 条。
2. **找对标**：添加 3 个同赛道账号 → 看最近作品（最多 20 条，受平台公开上限约束） → 标出高于账号中位数 2 倍的爆款 → 拆解标题/选题角度。
3. **攒素材**：刷到好文章/视频 → 粘贴链接 → 自动抓标题、正文、作者、封面 → 打标签、写备注。
4. **做选题**：选中 5 条素材 → 生成选题卡 → 看评分与证据 → 调整角度 → 标记“调研中/可写/已用”。
5. **复盘**：按平台/标签/时间筛选素材与选题 → 导出 Markdown/JSON 给创作工具或归档。

---

## 4. 领域模型与数据统一（核心）

> 这一节是“数据统一”的唯一真源。所有适配器、UI、Agent 工具、导出都必须使用这里的模型，不得各自发明字段。

### 4.1 统一实体

#### Platform（平台）

固定枚举，新增平台只能追加、不改旧值：

**核心平台（8）**：`xiaohongshu`、`wechat`（公众号）、`douyin`、`bilibili`、`zhihu`、`x`、`weibo`、`web`（通用网页/其他）。

**扩展平台**：`kuaishou`、`tieba`、`toutiao`、`juejin`、`v2ex`、`hackernews`、`sspai`、`github`、`bluesky`、`mastodon`、`youtube`、`xueqiu`、`rsshub`、`telegram`、`baidu`、`36kr`、`ithome`、`thepaper`、`zaobao`、`cankaoxiaoxi`、`sputniknewscn`、`ifeng`、`tencent`、`hupu`、`dongqiudi`、`douban`、`steam`、`coolapk`、`nowcoder`、`freebuf`、`solidot`、`producthunt`、`aihot`、`chongbuluo`、`qqvideo`、`iqiyi`、`wallstreetcn`、`cls`、`gelonghui`、`jin10`、`fastbull`、`mktnews`、`kaopu`。

#### Source（来源）

一条可抓取的“源”，例如 `bilibili.hot`、`weibo.search`、`zhihu.read`。

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | string | 稳定 ID，格式 `<platform>.<kind>` 或 `<platform>.<kind>.<name>`（同一平台同一 kind 多源时用三段，如 `36kr.hot.quick`、`bilibili.hot`）；一个平台可注册多个 descriptor |
| `platform` | Platform | 所属平台 |
| `kind` | enum | `hot` / `search` / `read` / `account` |
| `name` | string | 展示名，如“B站热门” |
| `auth` | enum | `none` / `cookie` / `login` / `api_key` |
| `enabled` | boolean | 是否启用 |
| `rate_profile` | string | 限速配置名 |
| `category` | string | 分类（综合/科技/财经/社区/视频/游戏/体育等，热榜分组用） |
| `last_success_at` | ISO8601 | 最近成功 |
| `last_error_at` | ISO8601 | 最近失败 |
| `error_count` | number | 连续失败次数 |

#### ContentItem（内容条目）

所有平台内容统一成这一种结构，**不允许在业务层出现平台专属字段**；平台原始字段放 `raw`。

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `id` | string | ✅ | `platform:native_id`；无 native_id 时用 canonical_url 的 sha256 前 16 位 |
| `platform` | Platform | ✅ | 平台 |
| `native_id` | string |  | 平台内 ID（BV 号、note id、answer id 等） |
| `kind` | enum | ✅ | `article` / `video` / `note` / `post` / `answer` / `thread` / `page` |
| `url` | string | ✅ | 原始链接 |
| `canonical_url` | string | ✅ | 去追踪参数后的规范链接 |
| `title` | string | ✅ | 标题（无标题用正文首句截断） |
| `summary` | string |  | 摘要/简介 |
| `body_md` | string |  | 正文 Markdown；列表页可为空，详情抓取后补齐 |
| `author_id` | string |  | 平台作者 ID |
| `author_name` | string |  | 作者名 |
| `author_avatar` | string |  | 头像 URL 或本地路径 |
| `published_at` | ISO8601 |  | 发布时间 |
| `fetched_at` | ISO8601 | ✅ | 抓取时间 |
| `cover_path` | string |  | 本地封面文件相对路径 |
| `stats` | object |  | 当前统计快照：`views/likes/comments/shares/favorites/danmaku/duration` |
| `tags` | string[] |  | 平台话题标签（不是用户标签） |
| `raw` | object |  | 原始返回 JSON，保真存档 |
| `content_hash` | string | ✅ | 标题+正文+作者的 sha256，用于跨平台近似去重 |

> 来源关联（评审修订）：内容与来源多对多，存 `content_item_sources(item_id, source_id, first_seen_at, last_seen_at, fetch_run_id, rank)`；同一内容可同时出现在热榜、搜索与账号作品下，按来源/分类筛选走该表。

#### MetricsSnapshot（指标快照）

只追加、不覆盖。用于看趋势、算爆款、做复盘。

| 字段 | 说明 |
|---|---|
| `item_id` | 内容 ID |
| `captured_at` | 抓取时间 |
| `views/likes/comments/shares/favorites/danmaku` | 数值 |
| `extra` | 平台特有指标 JSON |

#### Account（账号）

| 字段 | 说明 |
|---|---|
| `id` | `platform:native_id` |
| `platform` | 平台 |
| `handle` | 平台账号名/ID |
| `display_name` | 昵称 |
| `avatar_path` | 头像本地路径 |
| `is_self` | 是否本人账号 |
| `group` | 对标分组（如“AI 工具”“母婴”） |
| `login_state` | `logged_in` / `logged_out` / `expired` / `unverified` |
| `last_sync_at` | 最近同步 |
| `meta` | 简介、认证、地区等 JSON |

#### AccountSnapshot（账号快照）

`account_id + captured_at` 主键，记录 `followers`、`following`、`posts`、`likes` 等。用于增长曲线。

#### Material（素材）

用户主动收藏的最小单元。可以指向一个 `ContentItem`，也可以是一段纯文本/上传文件/图片。

| 字段 | 说明 |
|---|---|
| `id` | uuid |
| `item_id` | 可空；来自内容条目时关联 |
| `type` | `link` / `text` / `image` / `file` |
| `title` | 标题 |
| `text_content` | 纯文本素材正文，或上传文件提取的文本（参与 `material_fts`） |
| `note` | 用户备注 |
| `source_url` | 原始链接 |
| `created_at` / `updated_at` | 时间 |

#### MaterialAsset（素材附件）

`material_id`、`path`（内容寻址）、`sha256`、`mime`、`bytes`、`kind`（cover/media/content/attachment）。

#### TopicCard（选题卡）

| 字段 | 说明 |
|---|---|
| `id` | uuid |
| `title` | 选题标题 |
| `angle` | 切入角度 |
| `audience` | 目标读者 |
| `platform` | 主投平台（可空=全平台） |
| `score` | 评分对象：`{relevance,freshness,heat,competition,total}` |
| `keywords` | 持久化关键词数组（存储于 `topics.keywords_json`，独立于 `score_json`；缺省或空数组时按标题回退） |
| `rationale` | 推荐理由（可解释） |
| `status` | `idea` / `researching` / `ready` / `used` / `archived` |
| `created_at` / `updated_at` | 时间 |

#### TopicEvidence（选题证据）

`topic_id` + `item_id`（可空）+ `material_id`（可空）+ `quote` + `weight`。`item_id` 与 `material_id` 恰一非空（CHECK 约束）；纯文本/上传文件素材通过 `material_id` 成为证据；一个选题至少 1 条证据；`quote` 为原文摘录，保证可追溯。

#### FetchRun（抓取记录）

每次抓取一行：`source_id`、`started_at`、`finished_at`、`status`、`items_count`、`error_code`、`error_message`、`duration_ms`。用于排障和“失败源”展示。

#### Event（事件日志）

只追加：`type`、`entity_type`、`entity_id`、`payload`、`created_at`。用于审计、回放、未来迁移；不参与主查询。

### 4.2 统一 ID 与去重

1. 内容主键：`platform:native_id`，例如 `bilibili:BV1xx411c7mD`、`zhihu:answer:123486`。
2. 无 native_id：`platform:sha256(canonical_url)[0:16]`。
3. `canonical_url` 去除 `utm_*`、`spm`、`from`、`share_source` 等追踪参数；保留平台必需参数。
4. `content_hash = sha256(title + '\n' + body_md + '\n' + author_name)`；相同 hash 的条目归为同一 `dedupe_group`，默认只展示最早一条，其余在详情里合并展示。
5. 平台别名（如 xiaohongshu/xhs、wechat/weixin/gzh）统一在 `Platform` 规范化层处理。

### 4.3 数据统一原则

- **一个模型**：UI、Agent 工具、导出都只认 `ContentItem/Material/TopicCard`，不直接读平台接口。
- **一个数据库**：所有实体在同一 SQLite；跨实体查询用 SQL，不搞多库。
- **原始数据保真**：每条内容保留 `raw`，未来解析规则升级可重放。
- **快照与当前值分离**：`stats` 是当前值，`MetricsSnapshot` 是历史；趋势/爆款用快照算，列表用当前值。
- **只追加的关键事实**：指标、事件、抓取记录只增不改；内容主表允许更新（正文补全、标题修正），但每次更新写 Event。
- **v2.1 订阅与创作者偏好实体**（迁移 `0006_subscriptions_and_feedback.sql`，完整 DDL 见 `docs/ARCHITECTURE.md` §5.2）：
  - `KeywordSubscription`（`keyword_subscriptions`）：关键词词组规则、限定平台、启用状态、单轮命中上限。
  - `SubscriptionHit`（`subscription_hits`）：幂等命中记录与收件箱状态（`unread`/`read`/`saved`/`dismissed`），受 `cleanupCache` 保护。
  - `CreatorSignal`（`creator_signals`）：创作者显式行为账本（`save`/`adopt`/`edit`/`tag`/`dismiss`/`mark_used`），带 `dedupe_key` 部分唯一索引，不纳入自动 `generate()` 草稿。
  - `PreferenceRule`（`preference_rules`）：三态显式偏好规则（`facet`：`keyword`/`author`/`tag`/`platform`；`stance`：`boost`/`demote`/`hide`；`scope`：`*` 或平台），`hide` 永远硬优先压过 `boost`。

### 4.4 数据关系图

```
Source 1 ──< FetchRun
Source 1 ──< ContentItemSource >── ContentItem >──< MetricsSnapshot
ContentItem 1 ──< Material >──< MaterialAsset
Account 1 ──< AccountSnapshot
Account 1 ──< AccountWork >── ContentItem
TopicCard 1 ──< TopicEvidence >── ContentItem / Material
KeywordSubscription 1 ──< SubscriptionHit >── ContentItem
ContentItem / Material / TopicCard 1 ──< CreatorSignal
```

---

## 5. 功能需求

### 5.1 发现（热点）

- 内置 **57 路热榜源**：NewsNow 协议 41 路 + 原生 16 路（按源注册表实际数量为准，验收 ≥40 路可用）。
- 分组：按平台/类别（综合、科技、财经、社区、视频、游戏、汽车等）。
- 排序：热度、更新时间、来源；支持按关键词/领域过滤。
- 单源失败：显示“该源暂不可用 + 原因 + 重试”，不影响其他源。
- 刷新：默认 30 分钟；可手动刷新；同一源 30 分钟内不重复请求。
- 收藏：任意条目一键进素材库（自动抓详情，失败则先存链接卡）。

### 5.2 搜索与阅读

- 搜索覆盖 19 路：11 路公开（B站、V2EX、掘金、YouTube、GitHub、Hacker News、Bluesky、Mastodon、雪球、公众号公开索引、通用网页）+ 6 路登录态（知乎、微博、小红书、抖音、快手、X）+ 2 路预留（贴吧、头条仅热榜）。读取覆盖 21 路：12 路公开 + 9 路登录态。
- 搜索：关键词 + 平台多选 + 排序（相关/最新/最热）+ 数量。
- 结果：统一卡片（标题、作者、平台、时间、互动数、摘要、封面）。
- 阅读：点开或 Agent 调用 `read`，抓正文/详情并入库；阅读页显示原文链接、发布时间、抓取时间。
- 登录态平台：未登录时展示“需要登录”卡片，点击进入登录引导，不直接报错。
- 公众号搜索按公开 Google News RSS 索引 + 浏览器跳转解析 mp.weixin 链接实现，不要求登录；公众号历史文章读取仍需登录。快手登录态仅覆盖搜索/读取，不提供账号资料/作品。
- 粘贴链接：支持上述 7 平台 + 任意网页；自动识别平台，抓不到正文时保存链接卡。

### 5.3 素材库

- 收藏来源：热榜、搜索结果、阅读页、粘贴链接、上传文件/图片、Agent 工具。
- 字段：标题、正文/摘要、作者、平台、链接、封面、标签、备注、收藏时间。
- 检索：标题/正文/作者/标签/平台/时间范围；全文检索（FTS5）。
- 批量：多选打标签、导出、删除。
- 导出：Markdown（单条/批量）、JSON（结构化）、原文件（zip）。
- 去重：同一 `item_id` 不重复入库；重复收藏只更新备注/标签。

### 5.4 对标账号

- 添加：粘贴主页链接或搜索账号；支持 7 平台，**不要求登录**。
- 资料：昵称、头像、简介、粉丝数、作品数、认证信息。
- 作品：经无需登录的公开入口读取最近可见作品（最多 20 条；实际条数以平台公开上限为准并写入 `limitations`），统一成 `ContentItem`。
- 爆款识别：按该账号近 N 条作品的中位数计算，≥2× 标“潜力”、≥4× 标“爆款”、≥8× 标“现象级”；样本 <5 条标“样本不足”；互动 <20 标“数据偏低”。
- 趋势：粉丝/作品数按天快照，画增长曲线。
- 分组：按赛道分组，支持备注。

### 5.5 我的账号

- 登录：7 平台 + 快手（快手为 login-only 适配器，仅提供登录态搜索/读取），扫码/窗口内手动登录；插件只轮询状态，不接触、不存密码；每平台独立 profile。
- 数据：粉丝数、作品列表、收藏/点赞列表（以平台实际开放为准）。
- 健康：登录态、限流状态、最近同步时间；失效提醒重新登录。
- 账号池（P1）：多账号分组、独立冷却、轮换；默认关闭，启用前明确确认。

### 5.6 选题

- 来源：选中素材/热点 → “生成选题”；也可手写。
- 生成：标题、角度、目标读者、主投平台、推荐理由、评分（相关度/新鲜度/热度/竞争度）。
- 证据：必须挂 ≥1 条素材/内容；每条证据带原文摘录与链接。
- 看板：`idea → researching → ready → used → archived` 五列拖拽或按钮流转。
- 复盘：按平台/标签/时间筛选；统计“已用选题数、素材转化率”。
- 导出：选题卡 Markdown/JSON（含证据链接）。

### 5.7 设置

- 存储：数据目录、备份、导出、清理。
- 采集：刷新间隔、并发、限速档位、风控冷却、开关源。
- 账号：登录管理、退出登录、清除本地登录态。
- 界面：主题跟随 DSH、语言（中文默认）。
- 诊断：源健康、最近抓取、错误日志、版本信息。

### 5.8 优先级

- **P0（MVP）**：热点、搜索/阅读、素材库、我的账号（基础）、设置、Agent 工具、SQLite 存储、侧边栏页面。
- **P1**：对标账号与爆款、选题看板、账号池、定时刷新、导出增强。
- **P2**：剪藏/书签导入、全文检索高级语法、外部通知/日报（注：本地跨平台事件聚簇、同口径升温信号、关键词订阅收件箱、显式偏好规则已于 v2.1 落地）。

---

## 6. 交互与界面

### 6.1 入口

- 侧边栏新增「选题吧」入口（图标 + 名称），点击打开主页面。
- 主页面顶部：产品名、全局搜索、刷新、设置。
- 左侧导航：发现 / 搜索 / 素材库 / 选题 / 对标 / 账号 / 设置。
- 深浅色自动跟随 DSH 主题；1024 与 1440 宽无横向滚动。

### 6.2 关键页面

| 页面 | 核心内容 |
|---|---|
| 发现 | 热榜列表 / 跨平台共振 / 升温信号 / 关键词推送（未读计数）四页签、采集质量栏、平台筛选、收藏按钮 |
| 搜索 | 跨平台公开/登录态搜索、逐平台状态、同内容折叠、阅读抽屉 |
| 素材库 | 搜索栏、筛选器、卡片/列表切换、批量操作、详情抽屉 |
| 选题 | 可折叠「灵感参考」面板、三态偏好规则管理、五列看板、评分标签、证据数、新建选题、导出 |
| 对标 | 账号分组、账号卡片、作品列表、爆款标记、粉丝曲线 |
| 账号 | 我的账号列表、登录状态、同步按钮、登录引导 |
| 设置 | 存储/采集/账号/界面/诊断分区 |

### 6.3 状态与空态

- 首次使用：引导“先看热点 → 收藏 3 条 → 生成第一个选题”。
- 无数据：插画 + 一句话说明 + 主操作按钮。
- 失败：错误码 + 原因 + 重试；限流显示倒计时。
- 未登录：登录引导卡片，不遮挡其他功能。

---

## 7. Agent 工具

工具是 UI 的同一套应用服务，不是第二套逻辑；参数与返回结构统一。

| 工具 | 作用 | 主要参数 | 返回 |
|---|---|---|---|
| `topicbar_hot` | 热榜列表/刷新 | `platform?`, `source?`, `limit?`, `refresh?` | 统一 `ContentItem` 列表 + 源状态 |
| `topicbar_search` | 跨平台搜索 | `query`, `platforms?`, `sort?`, `limit?` | 统一列表 + 每平台状态 |
| `topicbar_read` | 读取链接/ID | `url` 或 `itemId`, `save?` | `ContentItem` 详情 |
| `topicbar_library` | 素材库 | `action`（list/search/save/get/tag/delete/export）, 其他按 action | 素材/结果 |
| `topicbar_topics` | 选题 | `action`（list/create/update/generate/evidence/export） | 选题卡 |
| `topicbar_accounts` | 账号/对标 | `action`（list/get/add/update/sync/status/login/logout/remove/benchmark/refresh/works/snapshots）, 其他按 action | 账号 DTO / 会话状态 / 对标分组 / 作品 / 快照 |
| `topicbar_settings` | 设置 | `action`（get/set/health/export） | 设置/诊断 |
| `topicbar_signals` | 情报信号/订阅/偏好 | `action`（subscriptions/subscribe/update_subscription/unsubscribe/backfill/inbox/unread/mark_hit/clusters/rising/quality/suggestions/profile/feedback/feedback_list/delete_feedback/clear_feedback/rules/set_rule/delete_rule） | 聚簇、升温、质量报告、灵感参考、订阅与规则 |

约定：

- 所有工具输出 `{ ok, data?, error? }`；错误 `code` 用统一枚举（`NOT_LOGGED_IN`、`RATE_LIMITED`、`NOT_FOUND`、`TIMEOUT`、`PARSE_ERROR`、`SOURCE_DOWN`、`INVALID_INPUT`、`STORAGE_ERROR`）。
- 工具调用产生的数据变更（收藏、生成选题、同步账号）必须与 UI 一致，并在 Event 表留痕。
- 不在工具返回里塞平台原始大 JSON；需要时给 `itemId` 让调用方再读。

---

## 8. 技术架构

### 8.1 设计目标

1. **零插件依赖**：不 import、不调用、不读取任何其他 DSH 插件；不依赖任何其他插件的配置或数据。
2. **零原生依赖**：Node 24 内置 `fetch`、`node:sqlite`、`node:crypto`、`node:fs` 等，不引入需要编译的 npm 包。
3. **平台隔离**：新增/删除/修改一个平台只动 `lib/adapters/<platform>/`，核心层不动。
4. **单一数据源**：一个 SQLite + 一个文件目录；UI 与 Agent 工具共用应用服务。
5. **可迁移**：schema 版本化，迁移前自动备份，永远可导出为开放格式。

### 8.2 分层架构

```
┌─────────────────────────────────────────────────────────────┐
│ Interface Layer                                             │
│  Host HTTP API (/topicbar/api/*) │ Agent Tools │ Client UI  │
├─────────────────────────────────────────────────────────────┤
│ Application Layer                                           │
│  HotService │ SearchService │ ReadService │ LibraryService  │
│  AccountService │ BenchmarkService │ TopicService │ Export  │
├─────────────────────────────────────────────────────────────┤
│ Domain Layer (pure, no I/O)                                 │
│  ContentItem │ Material │ TopicCard │ Account │ ValueObjects│
│  Policies: dedupe / scoring / evidence / rate rules         │
├─────────────────────────────────────────────────────────────┤
│ Port Layer (interfaces)                                     │
│  SourcePort │ AccountPort │ StoragePort │ HttpPort │ Clock  │
│  BrowserPort │ LoggerPort │ FileStorePort                   │
├─────────────────────────────────────────────────────────────┤
│ Adapter / Infrastructure Layer                              │
│  sources/<platform> │ accounts/<platform> │ sqlite │ files  │
│  http client │ browser runtime │ scheduler │ migrations     │
└─────────────────────────────────────────────────────────────┘
```

规则：

- 依赖只能向下：Interface → Application → Domain；Application 依赖 Port；Adapter 实现 Port。
- Domain 不 import Node API、不 import 任何适配器。
- UI 与工具不直接访问 Adapter 或 SQLite，只调用 Application。

### 8.3 目录结构（建议）

```
dsh-topicbar/
├── index.js                 # host 入口：name/inject/apply
├── package.json
├── cordis.patch.yml
├── icon.svg
├── locale/{zh,en}.json
├── lib/
│   ├── domain/              # 实体、值对象、策略（纯函数）
│   │   ├── models.js
│   │   ├── ids.js
│   │   ├── dedupe.js
│   │   ├── scoring.js
│   │   └── errors.js
│   ├── ports/               # 实际使用的接口契约
│   │   ├── source-port.js
│   │   └── account-port.js
│   ├── app/                 # 应用服务（用例）
│   │   ├── hot-service.js
│   │   ├── search-service.js
│   │   ├── read-service.js
│   │   ├── library-service.js
│   │   ├── account-service.js    # 薄门面，组合 accounts/ 子模块
│   │   ├── accounts/             # dto / self-sync / benchmark-sync / session-manager
│   │   ├── topic-service.js
│   │   └── export-service.js
│   ├── adapters/
│   │   ├── sources/         # 57 路热榜 + 17 已注册搜索（另 2 预留）+ 21 读取
│   │   │   ├── search/      # 公开搜索源
│   │   │   ├── read/        # 公开阅读源
│   │   │   ├── login/       # 登录态搜索/阅读源
│   │   │   └── newsnow/     # 41 路热榜源（移植 MIT）
│   │   └── registry.js      # 自动发现 + 元数据
│   ├── accounts/            # 8 平台登录态（7 对标 + 快手 login-only，注册见 lib/accounts/index.js）
│   ├── browser/             # 内置 CDP 浏览器运行时（系统 Chrome/Edge、egress-proxy.js）
│   ├── infra/
│   │   ├── sqlite/          # db.js, migrations/ (0001–0006), repositories/
│   │   ├── http/            # fetch 封装、超时、重试、代理隔离
│   │   ├── files/           # 内容寻址文件库
│   │   ├── backup/          # VACUUM INTO、ZIP、staging 校验与原子替换
│   │   ├── scheduler/       # 定时、并发、限速
│   │   └── logger.js
│   ├── api/                 # HTTP 路由（/topicbar/api）
│   ├── tools/               # 8 个 Agent 工具定义
│   └── config.js
├── client/
│   ├── src/index.js         # React 源码
│   └── dist/client.js       # 构建产物
├── docs/                    # PRD / ARCHITECTURE / DETAIL / DEVELOPMENT
└── scripts/                 # 冒烟、迁移检查、导出校验
```

### 8.4 适配器契约

所有平台实现只暴露**元数据 + 纯数据方法**，由 `AdapterRunner` 统一做超时、重试、限速、归一化、入库。

```js
// 每个源适配器默认导出：
export default {
  meta: {
    id: 'bilibili.hot',
    platform: 'bilibili',
    kind: 'hot',
    name: 'B站热门',
    auth: 'none',
    rateProfile: 'bilibili-hot',
    capabilities: ['hot'],
  },
  async hot(ctx) { return [/* RawItem */]; },
  async search(query, opts, ctx) { return []; }, // 可选
  async read(ref, ctx) { return null; },          // 可选
};
```

- `RawItem` 允许平台字段；`Normalizer.normalize(raw, platform)` 统一转 `ContentItem`。
- 适配器不得直接写数据库、不得发事件、不得读设置；`ctx` 只提供 `http`、`browser`、`logger`、`clock`、`config`（只读）。
- 新增平台流程：新建目录 → 写 `meta` + 方法 → 在 `registry.js` 注册 → 写 fixture 测试；核心零改动。

### 8.5 统一数据层

- SQLite 文件：`<dataDir>/topicbar.db`，WAL 模式，`busy_timeout=5000`。
- 文件库：`<dataDir>/files/<sha256[0:2]>/<sha256[2:4]>/<sha256>`，内容寻址、天然去重。
- 表结构见 [ARCHITECTURE.md](ARCHITECTURE.md) 的完整 DDL。
- 仓储接口：`ItemRepository`、`ContentSourceRepository`、`AccountRepository`、`MaterialRepository`、`MaterialFtsRepository`、`TopicRepository`、`SourceRepository`、`MetricsRepository`、`EventRepository`。
- 事务边界：一个用例一个事务；批量导入分批提交（每 200 条）。
- 全文检索：`content_fts` + `material_fts` 两张 FTS5 虚表 + 触发器同步；中文优先用 trigram；若 SQLite 版本不支持，则降级为 LIKE 搜索（构建时能力探测）；<3 字符查询降级 LIKE。

### 8.6 HTTP API

统一前缀 `/topicbar/api`，JSON，响应 `{ok, data, error}`；单条 prefix 路由注册，静态路由优先于 `:id` 参数路由；所有路由校验 `peer.principal.kind === 'owner'`；Host/Origin 校验沿用宿主 Connection；采集类 URL 经 SSRF 校验。

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/health` | 版本、DB 状态、运行时状态 |
| GET | `/hot` | 热榜列表（platform/source/limit） |
| POST | `/hot/refresh` | 刷新指定源 |
| GET | `/search` | 搜索（query/platforms/sort/limit） |
| GET | `/items/:id` | 内容详情 |
| POST | `/items/read` | 按 URL 读取并入库（SSRF 校验） |
| GET/POST | `/library` | 素材列表/新增（支持 item/url、纯文本 `{type:'text',title,text}`、image/file 建卡） |
| PATCH/DELETE | `/library/:id` | 更新/删除素材（`?cascade=1` 仅删零引用文件） |
| GET/POST | `/topics` | 选题列表/新建 |
| PATCH | `/topics/:id` | 更新状态/评分/证据 |
| GET/POST | `/accounts` | 账号列表/添加对标账号（我的账号经登录流程创建） |
| GET/PATCH/DELETE | `/accounts/:id` | 账号详情/编辑分组与备注/移除（不删内容） |
| POST | `/accounts/:id/sync` | 同步账号（我的账号经登录态，对标账号走公开入口） |
| GET | `/accounts/:id/works` | 账号作品（排序、互动量与爆款等级） |
| GET | `/accounts/:id/snapshots` | 账号粉丝/作品数按日快照 |
| POST | `/account-sessions/:platform/login` | 停该平台无头实例并打开有头登录窗口 |
| GET | `/account-sessions/:platform/status` | 登录态检测（UI 轮询） |
| POST | `/account-sessions/:platform/logout` | 关闭该平台进程并只清除该平台 profile |
| GET | `/benchmark` | 对标总览（分组、账号卡） |
| POST | `/benchmark/:id/refresh` | 刷新对标账号（公开无登录读取） |
| GET/PUT | `/settings` | 设置读写（运行期：限速档、来源开关、自动同步、UI 偏好） |
| POST | `/export` | 导出（markdown/json/zip） |
| GET/POST | `/subscriptions` | 关键词订阅列表/创建（默认回填历史） |
| PATCH/DELETE | `/subscriptions/:id` | 更新/删除订阅（级联删命中） |
| POST | `/subscriptions/:id/backfill` | 手动回填订阅历史命中 |
| GET | `/subscriptions/inbox` | 订阅命中收件箱（`subscriptionId`/`state`/分页） |
| GET | `/subscriptions/unread` | 订阅未读命中计数 |
| POST | `/subscriptions/hits` | 更新命中状态（`unread`/`read`/`saved`/`dismissed`） |
| GET | `/signals/clusters` | 跨平台事件聚簇（先过滤 `hide`） |
| GET | `/signals/rising` | 同口径计数速率与名次跃升分榜 |
| GET | `/signals/quality` | 采集质量报告（健康源、`first_seen_at` 24h 新增、覆盖率） |
| GET | `/signals/suggestions` | 附带灵感参考（不自动建选题卡） |
| GET | `/signals/profile` | 创作者偏好画像汇总与显式规则 |
| GET/POST/DELETE | `/signals/feedback` | 查询/记录/清空创作者行为账本 |
| DELETE | `/signals/feedback/:id` | 删除单条创作者行为信号 |
| GET/POST | `/signals/rules` | 查询/新增或更新三态偏好规则 |
| DELETE | `/signals/rules/:id` | 删除单条偏好规则 |

> 其余备份/导出/导入/诊断/清理/来源/批量路由见 `lib/api/router.js`。

### 8.7 调度、限速与风控

- 全局并发 ≤4；单平台并发 1（详情/账号）；热榜源并发 ≤6。
- 热榜刷新：默认 30 分钟；单源超时 10 秒、重试 1 次。
- 搜索：同平台 30 秒最多 1 次；详情：同平台 8–18 秒随机；每平台每小时 ≤60 次、每账号每天 ≤300 次（可配置）。
- 触发 403/429/验证码：该平台冷却 30 分钟，连续触发翻倍至 6 小时；写 `fetch_runs` 并在 UI 显示倒计时。
- 只读白名单：适配器只允许读接口/读页面；不提供写方法（发布、评论、点赞、关注、私信、删除）。
- 浏览器引擎：默认无头；每平台独立 profile `<browserProfileDir>/<platform>/`；登录时才打开有头窗口（同一平台有头/无头互斥，登录前先停无头实例）；用户手动完成；退出登录只清除该平台 profile。

### 8.8 配置与凭据

`cordis.patch.yml` 配置项（全部有默认值）：

| 键 | 默认 | 说明 |
|---|---|---|
| `dataDir` | `~/.dsh/topicbar` | 数据目录 |
| `refreshIntervalMin` | `30` | 热榜刷新间隔；0 关闭 |
| `maxConcurrency` | `4` | 全局并发 |
| `browserProfileDir` | `<dataDir>/browser` | 登录态 profile 根目录（每平台子目录 `<platform>/`） |
| `retentionDays` | `0` | 0=永久保留；>0 清理超过天数的抓取缓存（不删素材/选题） |
| `locale` | `zh` | 界面语言 |

- 不保存任何平台密码/令牌/Cookie 文本；登录态只存在于 `<dataDir>/browser/<platform>/` 的独立浏览器 profile 中（不导出、不备份）；禁止调用 Cookie 读取类 CDP 方法。
- 不在代码、配置、导出、日志中存明文密码或 Cookie。

运行期用户可写设置存 `settings` 表并经设置页/API 热生效：`rateLimitProfile`（conservative/standard/loose）、`disabledSources`（来源 ID 列表，同时作用于热榜/搜索/读取源）、`autoSync`（每 30 分钟自动同步已登录账号）、`uiPrefs`；设置页按存储、采集、账号、界面、诊断 5 分区展示，来源开关校验为已知源 ID，`/sources/:id` PATCH 走同一校验。`retentionDays`、`dataDir` 等 profile 配置仍只读。

### 8.9 可观测性

- `fetch_runs`：每次抓取一行。
- `events`：收藏、选题生成、状态变化、账号登录等关键动作。
- 本地日志：`<dataDir>/logs/topicbar.log`，按天切割，保留 30 天。
- 诊断页：源健康（成功/失败/延迟）、失败源与最近错误、限流冷却、数据库大小/schema、FTS、文件数、事件流/日志、运行时版本；设置页提供备份/全量导出/导入、清理缓存/日志与冷却解除；清理接口需确认参数，清理日志/缓存不删素材、选题、账号。

### 8.10 “100 年”设计约束（硬规则）

> 这些是架构验收项，开发时不得违反；违反需在 ADR 里记录理由。

1. **数据可读**：SQLite 是公开格式；所有表可导出 JSONL；附件是普通文件；不加密、不打包私有格式。
2. **数据可带走**：任意时刻“全量导出”= 一个 zip（db + files + manifest.json + 版本号），可在新机器导入。
3. **ID 稳定**：内容 ID 由平台 + native_id 决定，与数据库自增无关；迁移/重建不改变。
4. **schema 版本化**：`schema_migrations` 表；每个迁移只向前，不修改历史迁移；迁移前自动备份。
5. **零插件依赖**：`package.json` 不声明任何 DSH 插件依赖；代码不 import 其他插件路径。
6. **零全局安装**：不在系统 PATH/全局 npm/pip 安装任何东西；浏览器只使用系统 Chrome/Edge，不下载/安装浏览器运行时；登录 profile 只存 `<dataDir>/browser/`。
7. **适配器隔离**：平台改动只影响一个目录；核心层测试不依赖网络。
8. **契约测试**：每个适配器有 fixture（录制响应）+ 归一化 golden test；新增平台必须带测试。
9. **可离线**：没有网络时，素材库/选题/导出/搜索本地数据全部可用；采集显示离线。
10. **可替换**：浏览器/HTTP/存储都在 Port 后面；换实现不改 Domain 与 Application。
11. **最小依赖**：生产依赖只允许 Node 内置模块；开发依赖仅构建/测试（esbuild、测试框架）。
12. **文档即代码**：数据字典、ADR、迁移说明与代码同仓；每次 schema 变更必须更新文档。

### 8.11 与参考实现的关系（只作为调研与借鉴，不引入依赖）

- 本插件不 import、不调用任何 DSH 插件。以下项目仅作为**调研参考/可借鉴实现**，按其许可证改造后聚合进本插件：
  - NewsNow（MIT）：41 路热榜源的抓取与解析思路。
  - `dsh-social-hub`（MIT）：原生 16 路热榜、19 搜索、21 读取适配器的实现参考。
  - OpenCLI（Apache-2.0）：登录态只读命令协议与风控参数参考，重写为内置浏览器执行器。
  - CloakBrowser（MIT）：独立浏览器 profile 的思路参考（不直接依赖 Python 运行时）。
  - social-account-doctor（MIT）、viral-topic-distill（MIT）、TrendScope（MIT）、adong-media-desk（MIT）：账号体检、选题蒸馏、评分、选题早报的流程参考。
  - TrendRadar（`sansan0/TrendRadar`）：v2.1 词组规则语法（普通词 / `+` 必须 / `!` 排除，本项目扩展 `-` 别名与双引号短语）与未读收件箱语义借鉴。
  - NewsBlur Intelligence Trainer：v2.1 透明多维规则与集中管理理念借鉴（官方为 like/dislike/neutral，本项目扩展为 `boost`/`demote`/`hide` 且 `hide` 硬优先）。
  - Celerum / RadarRSS：v2.1 有界倒排词桶 + 代表项加权相似度的事件聚簇思路借鉴（与精确 `content_hash` 去重严格分离）。
- 第三方来源与许可见 [THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md)。

---

## 9. 数据生命周期

### 9.1 写入

- 采集：适配器 → `Normalizer` → 去重 → `ItemRepository.upsert` + `MetricsSnapshot` + `FetchRun` + `Event`。
- 收藏：`MaterialRepository.create` + 文件落盘 + `Event`。
- 选题：`TopicRepository.create` + 证据校验（≥1 条）+ `Event`。

### 9.2 更新

- 内容允许更新：正文补全、标题修正、统计刷新；每次更新写 Event，保留旧值在 `MetricsSnapshot`/Event。
- 账号资料允许更新；粉丝数写 `AccountSnapshot`。

### 9.3 删除

- 素材删除默认只删素材卡，保留原文件（可配置为连带删除）。
- 内容条目被素材引用时不允许硬删，只标记 `deleted_at`。
- 选题删除为软删（`archived`）；硬删需二次确认。

### 9.4 备份与迁移

- 每日自动备份 `topicbar.db` 到 `<dataDir>/backups/`，保留最近 7 份。
- 迁移前强制备份；迁移失败自动回滚（用备份恢复）。
- 每日备份与导出均使用 SQLite 一致性快照（`VACUUM INTO` / online backup），不直接复制 WAL 三文件。
- 导出/导入格式：`manifest.json`（版本、时间、表清单、文件哈希）+ `db/topicbar.db`（恢复真源）+ `data/*.jsonl`（仅开放读取与校验）+ `files/`。
- 导入/恢复统一 staging：解包限额 → staging 还原 DB → 迁移 → `integrity_check` + `foreign_key_check` + 行数/文件哈希校验 → 停写原子替换；失败原库不动。

### 9.5 保留策略

- 默认永久保留；`retentionDays` 只清理抓取缓存（热榜/搜索结果副本），不清理素材、选题、账号。
- 用户可在设置里手动清理缓存与日志。

---

## 10. 安全与合规

- **只读**：所有适配器只有读方法；代码审查检查是否出现写接口。
- **不碰凭据**：登录由用户在独立浏览器窗口完成；插件不读取、不存密码、不导出 Cookie，不调用 Cookie 读取类 CDP 方法。
- **不绕过风控**：不实现验证码识别、不伪造指纹、不批量注册、不代理池轮换。
- **数据本地**：无云同步、无遥测、无外传（除用户主动发起的采集请求外不上传本地数据）；导出由用户主动触发。
- **权限**：数据目录仅当前用户可读写（Windows 用 `icacls` 校验，非 Windows `0o700`/`0o600`）；日志脱敏（URL 中的 token 参数、Cookie 不落日志）。
- **SSRF 防护**：采集 URL 仅允许 http/https、禁止 URL 凭据、DNS 解析后拒绝 loopback/私网/link-local/multicast/未指定地址、每次重定向复核（≤5 跳）、限制响应大小/时间/类型。
- **owner 校验**：所有 raw HTTP 路由校验 `peer.principal.kind === 'owner'`。
- **合规使用**：素材仅个人研究；尊重原作者版权；下载文件仅本地保存，不 redistributing。

---

## 11. 性能与容量

| 指标 | 目标 |
|---|---|
| 冷启动（DB 打开 + 首屏） | ≤1.5s（10 万条目） |
| 素材库全文搜索 | P95 ≤200ms（10 万条目，FTS5；首次建索引时间另记） |
| 热榜首屏 | ≤3s 返回已缓存数据；后台刷新不阻塞 |
| 57 路热榜全量刷新 | ≤90s（全局并发 ≤4，单源超时 10s） |
| 单条详情抓取 | ≤20s（含重试） |
| 数据库体积 | 10 万条内容 + 1 万素材 ≤2GB（不含媒体文件） |
| 文件库 | 按内容寻址去重；单文件默认上限 100MB |

> 基准机：Windows 11 / 16GB RAM / NVMe SSD / Node 24；性能数据须在固定基准机记录，并同时报告首次与 P95。

> 性能复测：`scripts/seed-perf.mjs` 覆盖 10 万内容 + 1 万素材 + 57 路热榜全量刷新。结果取决于硬件、网络和数据量；发布前在目标环境复测，不用开发机数字承诺低配结果。热榜限速按源 `hot:<sourceId>`，同平台多源不互相阻塞。

---

## 12. 验收标准

### MVP（P0）

1. **独立安装**：在一个**没有安装任何其他社媒/热榜插件**的 DSH profile 中安装本插件，侧边栏出现「选题吧」，所有核心功能可用。
2. **热榜**：内置 57 路源中 ≥40 路成功返回；失败源显示原因与重试；30 分钟内不重复请求。
3. **搜索**：公开搜索 11 源中 ≥6 个平台源可用（web 兜底必须可用）；登录态 6 路中 ≥3 路可用（知乎/微博/小红书，不强制快手；2026-12-28 用户裁决），且公众号公开搜索 1 路可用；搜索总计 ≥12 路可用；每路搜 1 个关键词返回 ≥5 条；每平台状态与失败原因可见。
4. **阅读**：公开阅读 12 源中 ≥8 源可用；登录态 9 路中 ≥5 路可用；读取总计 ≥15 路可用；粘贴链接后成功抓到标题/正文/作者/封面；失败有明确错误码。
5. **素材库**：收藏、去重、标签、备注、全文搜索、Markdown/JSON 导出全部通过。
6. **账号**：8 平台登录状态可检测（7 对标 + 快手 login-only）；7 平台各 1 个对标账号，均可经**无需登录的公开入口**读取账号资料与最近可见作品（最多 20 条；实际条数以平台公开上限为准并写入 `limitations`）；爆款标记正确；每平台独立 profile，退出只清该平台。
7. **选题**：选中 3 条素材生成 ≥3 个选题卡；每张卡 ≥1 条证据；状态流转正常。
8. **Agent 工具**：8 个工具在会话中可调用，返回与 UI 一致。
9. **数据统一**：任意列表/详情/导出中，同一内容字段一致；无平台专属字段泄漏到业务层。
10. **长期约束**：`package.json` 无其他 DSH 插件依赖；代码无其他插件 import；全量导出 zip 可在空库导入还原。
11. **界面**：深浅色正常；1024/1440 宽无横向滚动；空态/错误态/登录态齐全。
12. **安全**：插件 DB/日志/配置/导出中无密码/Cookie明文，浏览器 profile 不导出不备份；只读不写平台；除用户主动发起的采集请求外无对外数据发送、无遥测；所有 raw 路由校验 owner；采集 URL 做 SSRF 防护。
13. **离线**：断网时素材库/选题/导出/本地搜索可用，采集显示离线错误。
14. **去重展示**：同 `content_hash` 归入 `dedupe_group`，默认只显示最早一条，详情合并展示其余。
15. **保留策略**：`retentionDays>0` 时按日清理过期抓取缓存，不删素材、选题、账号。
16. **性能**：固定基准机上 10 万内容 + 1 万素材 DB ≤2GB、冷启动 ≤1.5s、FTS P95 ≤200ms、热榜首屏 ≤3s、57 路全量刷新 ≤90s、单条详情 ≤20s。
17. **运维**：卸载重装数据目录保留可恢复；备份/恢复/导出有 UI 与 CLI 两条路径；Windows 数据目录 ACL 仅当前用户可读写。

### P1

**已交付**：对标账号与爆款识别、定时刷新。

**未交付（后续增强）**：账号池（默认关闭、多账号独立冷却）、书签/文件剪藏导入。

> 对标账号不是用户自己的账号，不要求登录，也不要求其拥有 ≥20 条作品；验收按公开入口当次真实可得的资料与作品条数判定，要求如实标注限制，禁止伪造。

---

## 13. 交付状态

当前版本 `1.0.1`（含 v2.1 方向修正）已交付：插件骨架与数据层（schema v6 / 21 表）、57 路热榜、关键词订阅推送收件箱、跨平台事件聚合与同口径升温信号、采集质量报告、公开/登录态搜索与阅读、素材库、选题看板、创作者行为账本与三态偏好规则（`hide` 硬优先）、附带灵感参考、账号与公开对标、备份/恢复/导出、设置与诊断、离线与去重展示，8 个 Agent 工具，覆盖 358 项自动化测试。

---

## 14. 风险与对策

| 风险 | 影响 | 对策 |
|---|---|---|
| 平台改版/接口失效 | 采集失败 | 适配器隔离 + 错误分类 + 降级到通用抓取 + UI 明示 |
| 风控/验证码/限流 | 账号受限 | 只读、限速、冷却、指数退避、自动停手；不绕验证码 |
| 登录态失效 | 登录平台不可用 | 状态检测 + 重新登录引导；未登录不阻塞其他功能 |
| 未安装系统 Chrome/Edge | 登录态能力不可用 | 启动时探测并提示安装；公开内容仍可用，登录功能降级 |
| 数据量增长 | 搜索变慢 | FTS5、索引、分页、缓存清理 |
| 数据库损坏 | 数据丢失 | WAL、每日备份、迁移前备份、导出/导入 |
| 许可风险 | 侵权 | 只移植 MIT/Apache-2.0 并保留声明；GPL/AGPL/非商业只借鉴设计 |
| 上游参考项目停更 | 参考失效 | 代码已内置，不依赖上游；适配器可独立维护 |

---

## 15. 已定实现口径

1. **数据目录**：默认 `{DSH_HOME}/topicbar`（`~/.dsh/topicbar`），可在插件配置中修改；不写安装目录。
2. **界面语言**：首版中文；`locale/en.json` 保留骨架但不在首版验收范围。
3. **保留策略**：默认永久保留，提供手动清理与导出；不自动删除用户数据。

> 以上均已在本文档定稿，不再作为开放项。

---

## 16. 参考文档

- [ARCHITECTURE.md](ARCHITECTURE.md)：完整分层、DDL、适配器契约、测试策略、ADR。
- [THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md)：开源归属与许可。
- [DEVELOPMENT.md](DEVELOPMENT.md)：环境、安装/重载、开发顺序、验证命令、已知坑。
- 参考资料索引：详见本仓库 `docs/ARCHITECTURE.md` 与 `docs/DEVELOPMENT.md`（原 `research/` 快照目录已不在当前仓库中）。

---

## 附录 A：源与平台清单（实现基线）

### A.1 热榜 57 路

**原生 16 路（内置适配器）**

| # | 源 ID | 平台 | 获取方式 |
|---:|---|---|---|
| 1 | `bilibili.hot` | B站 | 排行榜接口 |
| 2 | `zhihu.hot` | 知乎 | 热榜接口 |
| 3 | `weibo.hot` | 微博 | 热搜接口 |
| 4 | `douyin.hot` | 抖音 | 热榜接口 |
| 5 | `kuaishou.hot` | 快手 | 热榜接口 |
| 6 | `tieba.hot` | 贴吧 | 热议接口 |
| 7 | `toutiao.hot` | 今日头条 | 热榜接口 |
| 8 | `juejin.hot` | 掘金 | 热榜接口 |
| 9 | `sspai.hot` | 少数派 | 热门接口 |
| 10 | `v2ex.hot` | V2EX | 热门主题 |
| 11 | `hackernews.hot` | Hacker News | Firebase API |
| 12 | `github.trending` | GitHub | Trending 页面 |
| 13 | `bluesky.hot` | Bluesky | 搜索/趋势 API |
| 14 | `mastodon.hot` | Mastodon | 实例趋势 API |
| 15 | `rsshub.hot` | 通用 RSS（RSSHub） | RSSHub 路由 |
| 16 | `xueqiu.hot` | 雪球 | 热帖/行情 |

**NewsNow 协议 41 路（内置解析器，MIT 思路重写）**

分类覆盖：综合、科技、财经、社区、视频、游戏、体育。**41 路最终清单、去重规则、平台映射与 source_id 以 `lib/adapters/sources/newsnow/sources.js` 为准**；每路独立 fixture + golden 测试；上游基线 commit 与 MIT 许可声明在 `lib/adapters/sources/newsnow/UPSTREAM.md`。当前 57 路全部注册，41 路 NewsNow 全部可配置。

### A.2 搜索源（19）

| 类型 | 平台 | 是否需要登录 |
|---|---|---|
| 公开 | B站、V2EX、掘金、YouTube、GitHub、Hacker News、Bluesky、Mastodon、雪球、公众号（Google News RSS 公开索引）、通用网页（360/必应兜底） | 否 |
| 登录态 | 知乎、微博、小红书、抖音、快手、X | 是 |

> 共 11 公开（10 个平台源 + 通用网页）+ 6 登录态 + 2 预留（贴吧、头条，仅热榜不承诺搜索）= 19。公开源与登录态源均已交付。

### A.3 读取源（21）

| 类型 | 平台/内容 |
|---|---|
| 公开 | B站视频/评论、V2EX 帖子、掘金文章、少数派文章、公众号文章、YouTube 字幕、GitHub README、HN 评论、Bluesky 帖、Mastodon 帖、Telegram 消息、通用网页正文 |
| 登录态 | 知乎问答、微博正文、小红书笔记、抖音视频、快手视频、X 推文、公众号历史文章、B站空间/收藏、知乎主页/收藏 |

> 共 12 公开 + 9 登录态 = 21。账号主页/收藏属于 `accounts` 能力，与 `read` 共用归一化层。
