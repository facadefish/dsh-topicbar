# 选题吧（TopicBar）产品需求文档

- 文档版本：v7（选题核心重构实现基线）
- 日期：2026-12-26（最后更新 2027-01-01）
- 状态：v7 选题核心重构与 M1–M3 精修已实现（schema v7 / 26 张普通表 + 2 张 FTS 虚表 / 9 个 Agent 工具 / 3 个 DSH 运行时技能 / 57 个测试文件 568 项测试）；设计背景与评审结论见 [TOPIC-CORE-REFACTOR.md](TOPIC-CORE-REFACTOR.md) 与 [TOPIC-OPTIMIZATION-PLAN.md](TOPIC-OPTIMIZATION-PLAN.md)
- 插件包名：`dsh-topicbar`
- 插件显示名：选题吧
- 项目目录：本仓库根目录
- 目标运行环境：DeepSeek Harness Web（DSH）个人本机

---

## 0. 一句话

**选题吧是一个完全独立、数据统一、长期可维护的本地「选题工作台」**：把全网热点、平台搜索、领域命中、对标账号、素材收藏、我的历史文章与创作者定位收进同一个数据库，围绕「选题」串成一条可追溯的证据链，既能在侧边栏里点着用，也能被 Agent 直接调用。

插件**只做选题、不创作**：不写正文、不生成成稿标题/文案/脚本/封面/配图，不发布、不排期。**不引入其他 agent 或 AI，只沿用 DSH 既有模型与能力**；插件不做 AI 判断，只提供确定性事实、评分与候选，是否值得做由当前会话已配置的 DSH 模型结合用户定位判断。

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
1. **核心**：**情报搜集、聚合与信号转化**——足够多、真实、高质量、干净的热点、领域流、搜索、阅读、对标作品、我的历史文章与趋势信号，是好选题的唯一来源。
2. **复利**：**创作者自己的判断与偏好沉淀**——没有统一选题规则，只有创作者本人的意见（收藏、采用、改写、打标、忽略、硬屏蔽、已用）。
3. **附带**：**候选池与选题方法**——基于「真实信号 × 创作者定位与偏好」给出可解释候选与确定性评分，选题方法由 3 个 DSH 运行时技能提供，绝不代替创作者决定。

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
| G2 | 领域流与聚合 | TrendRadar 风格词组规则的领域（普通词、`+必须词`、`!/-排除词`）+ 领域命中流（`unread/read/saved/dismissed`，合并热榜/搜索/阅读来源）；自动搜索默认关闭、开启后按预算受控运行；跨平台有界事件聚合与同口径升温趋势 |
| G3 | 一处搜与读 | 17 路已注册搜索源（另 2 路预留）/ 21 路阅读源统一成 `ContentItem`，结果与热榜、领域命中共享采集链路 |
| G4 | 素材与对标沉淀 | 粘贴链接、搜索结果、热榜与领域命中一键入素材库，素材带 `origin`（通用 / 我的历史文章）、`platform`、`published_at`；对标账号公开发现、资料、作品列表、快照、爆款拆解缓存与异常爆款识别；我的账号输出方向基线 |
| G5 | 定位、偏好与候选池 | `CreatorProfile` 定位画像（首次三步引导）+ 显式 `creator_signals` 行为账本 + 三态规则（`boost`/`demote`/`hide`，`hide` 硬优先）；选题候选池五类（领域/聚簇/升温/对标爆款/素材）确定性生成、可解释、可查重；3 个 DSH 运行时技能提供选题方法；评分 v2 含 `reasons`/`brief`/`score_version` |
| G6 | 架构可长期 | 零插件依赖、Node 内置能力优先、SQLite（schema v7 / 26 张普通表 + 2 张 FTS 虚表）+ 文件、版本化迁移与同事务迁移钩子、全量导出与 9 个 Agent 工具；不引入其他 agent 或 AI |

### 2.2 非目标

- ❌ 不做创作、排版、配图、视频生成：不写正文、不生成成稿标题/文案/脚本/封面/配图，不发布、不排期。
- ❌ 不引入其他 agent 或 AI；只沿用 DSH 既有模型与能力。插件不做 AI 判断，只提供确定性事实、评分与候选，定性判断由 DSH 既有模型完成。
- ❌ 不做收藏夹自动入库素材（favorites-to-material 未在当前版本交付，现有账号适配器均无 `favorites` 实现）。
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

1. **早间扫热点**：打开选题吧 → 发现页签「领域」看领域流未读、切「热榜」按平台分组、「搜索」跨平台搜、「信号」看集群与升温 → 收藏 3 条。
2. **找对标**：在对标页签「找对标」按平台与关键词发现候选 → 添加 3 个同赛道账号 → 看最近作品（最多 20 条，受平台公开上限约束） → 标出高于账号中位数 2 倍的爆款 → 拆解爆款主题簇并映射为选题候选或证据。
3. **攒素材**：刷到好文章/视频 → 粘贴链接 → 自动抓标题、正文、作者、封面 → 打标签、写备注；自己的历史文章按 `own_article` 入库，用于查重与延续。
4. **做选题**：在定位页签填写画像、管理领域与偏好规则 → 选题页签「候选」看五类候选与查重提示 → 「方法」读选题思考/复盘/对标拆解技能 → 打开候选落卡，查看评分解释与证据 → 标记“调研中/可写/已用”。
5. **复盘**：按平台/标签/时间筛选素材与选题 → 用选题方法查重、找领域空白与可延续选题 → 导出 Markdown/JSON 给创作工具或归档。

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

`account_works`（账号作品）记录 `account_id + item_id + relation`（`work`/`favorite`/`like`）与首次/最近发现时间；账号作品可作为选题的三态证据之一（`account_id + work_item_id + work_relation`）。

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
| `origin` | 素材来源：`general`（普通素材，默认）或 `own_article`（我的历史文章）；受 CHECK 约束，用于查重与延续 |
| `platform` | 平台（可空；来自内容条目时可由条目回填；用于历史文章匹配） |
| `published_at` | 发布时间（可空；我的历史文章的时间） |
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
| `score` | 评分对象：v1 为 `{relevance,freshness,heat,competition,total}`；v2 追加 `version:2` 与 `breakdown`（`keywordHit`/`diversity`/`fitBonus`/`latestAt`/`stats`/`bestRank`/`sameKeyword`/`sameDomainTopics`/`matchedDomains`/`competitionV1`/`weights`） |
| `keywords` | 持久化关键词数组（存储于 `topics.keywords_json`，独立于 `score_json`；缺省或空数组时按标题回退） |
| `rationale` | 推荐理由（可解释） |
| `reasons` | 评分理由列表 JSON（`reasons_json`，v7 新增，如领域/平台/共振/热度/对标/基线/素材/新鲜度/爆款等确定性依据） |
| `brief` | 选题简报 JSON（`brief_json`，v7 新增，固定枚举：`format` 图文/短视频/长文/清单/对比/问答、`length` 短/中/长、`nextStep` 补证据/补对标拆解/可进入大纲/先查证，另含 `evidenceCount`/`platform`） |
| `scoreVersion` | 评分版本（`score_version`，默认 2；历史行视为 v1，下次写入时重算为 v2） |
| `origin` | 选题来源信息 JSON（`origin_json`，v7 新增，记录候选/素材/领域等出处） |
| `status` | `idea` / `researching` / `ready` / `used` / `archived` |
| `created_at` / `updated_at` | 时间 |

#### TopicEvidence（选题证据）

三态证据（v7 重建）：`topic_id` + `item_id`（可空）+ `material_id`（可空）+ `account_id`/`work_item_id`/`work_relation`（可空）+ `quote` + `weight`。`item_id`、`material_id`、`work_item_id` **恰一非空**（CHECK 约束）；`work` 三列同空或同非空，并通过复合外键 `(account_id, work_item_id, work_relation) → account_works(account_id, item_id, relation)` 约束为 RESTRICT。`item_id` 级联删除，`material_id`/账号作品证据为 RESTRICT（被引用时不可硬删）；触发器 `trg_evidence_min_one` 保证直接删除最后一条证据（含删除被引用内容引起的级联）被拒绝，选题至少保留 1 条证据；`quote` 为原文摘录，保证可追溯。

#### FetchRun（抓取记录）

每次抓取一行：`source_id`、`started_at`、`finished_at`、`status`、`items_count`、`error_code`、`error_message`、`duration_ms`。用于排障和“失败源”展示。

#### Event（事件日志）

只追加：`type`、`entity_type`、`entity_id`、`payload`、`created_at`。用于审计、回放、未来迁移；不参与主查询。

#### v7 新增实体（迁移 `0007_topic_core.sql`）

#### CreatorProfile（创作者画像）

单行表 `creator_profile`（`id` 固定为 1）：`positioning`（定位）、`audience`（受众）、`platforms_json`（主投平台数组）、`notes`（备注/禁忌）、`onboarding_done`（是否完成引导）、`created_at`/`updated_at`。定位页签与三步引导读写该表；`positioning` + `platforms` 参与评分 v2 的 `fitBonus` 与候选偏好过滤。

#### Domain（领域）

表 `domains`：`id`、`name`、`rule`（TrendRadar 风格字面量词组规则：普通词、`+必须词`、`!/-排除词`、双引号短语）、`keywords_json`（由规则派生的关键词）、`platforms_json`、`auto_search`（是否自动搜索，默认 0）、`enabled`（默认 1）、`max_hits_per_run`、`last_matched_at`、`last_attempt_at`（自动搜索到期口径）、`last_searched_at`、`last_search_status`、`created_at`/`updated_at`。取代历史 `keyword_subscriptions`（旧表冻结只读、保留一版兼容）。

#### DomainItem（领域命中）

表 `domain_items`：`domain_id` + `item_id` 主键，合并记录领域命中条目；`origins_json`（来源集合 `hot`/`search`/`read`，空记 `unknown`）、`first_seen_at`、`matched_terms_json`、`state`（`unread`/`read`/`saved`/`dismissed`，默认 `unread`）。取代历史 `subscription_hits`。

#### TopicDomain（选题-领域归属）

表 `topic_domains`：`topic_id` + `domain_id` 主键；`source`（`manual` 人工保留 / `auto` 自动匹配，默认 `auto`）、`matched_at`。人工归属在重算时保留；自动归属由选题证据文本与启用领域规则确定性匹配。

#### AccountAnalysis（账号分析缓存）

表 `account_analyses`：`account_id` 主键（随账号同步/删除失效），`generated_at`、`sample_size`、`summary_json`（爆款拆解结果）。`accounts analyze` 默认读缓存，`refresh=true` 重算并落缓存。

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
  - `KeywordSubscription`（`keyword_subscriptions`）：v2.1 关键词词组订阅；v7 起由 `Domain` 承载，旧表冻结只读、保留一版兼容（历史口径）。
  - `SubscriptionHit`（`subscription_hits`）：v2.1 订阅命中与收件箱状态；v7 起由 `DomainItem` 承载，旧表冻结只读、保留一版兼容（历史口径）。
  - `CreatorSignal`（`creator_signals`）：创作者显式行为账本（`save`/`adopt`/`edit`/`tag`/`dismiss`/`mark_used`），带 `dedupe_key` 部分唯一索引，不纳入自动 `generate()` 草稿。
  - `PreferenceRule`（`preference_rules`）：三态显式偏好规则（`facet`：`keyword`/`author`/`tag`/`platform`；`stance`：`boost`/`demote`/`hide`；`scope`：`*` 或平台），`hide` 永远硬优先压过 `boost`。
- **v7 选题核心实体**（迁移 `0007_topic_core.sql` + 同事务钩子 `0007_topic_core.backfill.mjs`，完整 DDL 见 `docs/ARCHITECTURE.md` §5.2）：
  - `CreatorProfile`（`creator_profile`）：创作者定位、受众、主投平台、备注与引导完成标记（单行）。
  - `Domain`（`domains`）/ `DomainItem`（`domain_items`）：领域规则与合并后的领域命中流（默认 `auto_search=0`）。
  - `TopicDomain`（`topic_domains`）：选题与领域的归属（`manual`/`auto`）。
  - `AccountAnalysis`（`account_analyses`）：对标/账号爆款拆解缓存。
  - 列扩展：`topics` 增 `reasons_json`/`brief_json`/`score_version`（默认 2）/`origin_json`；`materials` 增 `origin`（`general`|`own_article`）/`platform`/`published_at`；`topic_evidence` 重建为三态证据 + 复合外键 RESTRICT + 至少一条证据触发器。
  - 旧表 `keyword_subscriptions`/`subscription_hits` 与旧路由 `/subscriptions*` 保留一版只读/兼容，新代码统一走领域模型。

### 4.4 数据关系图

```
Source 1 ──< FetchRun
Source 1 ──< ContentItemSource >── ContentItem >──< MetricsSnapshot
ContentItem 1 ──< Material >──< MaterialAsset
Account 1 ──< AccountSnapshot
Account 1 ──< AccountWork >── ContentItem
Account 1 ──< AccountAnalysis（1:0..1 缓存）
Domain 1 ──< DomainItem >── ContentItem
Domain 1 ──< TopicDomain >── TopicCard
TopicCard 1 ──< TopicEvidence >── ContentItem / Material / AccountWork
CreatorProfile 1 ── 单行（定位/平台）
CreatorSignal / PreferenceRule ── 消费 ContentItem / Material / TopicCard
KeywordSubscription 1 ──< SubscriptionHit >── ContentItem（历史冻结表，v7 仅回填来源）
```

---

## 5. 功能需求

### 5.1 发现（热点）

- 页面分四页签：**领域 / 热榜 / 搜索 / 信号**（见 §6.2）。
- 内置 **57 路热榜源**：NewsNow 协议 41 路 + 原生 16 路（按源注册表实际数量为准，验收 ≥40 路可用）。
- 分组：按平台/类别（综合、科技、财经、社区、视频、游戏、汽车等）。
- 排序：热度、更新时间、来源；支持按关键词/领域过滤。
- 单源失败：显示“该源暂不可用 + 原因 + 重试”，不影响其他源。
- 刷新：默认 30 分钟；可手动刷新；同一源 30 分钟内不重复请求。
- 收藏：任意条目一键进素材库（自动抓详情，失败则先存链接卡）。
- 领域：14 个内置领域模板 + 自建领域；规则用 TrendRadar 风格词组（普通词、`+必须词`、`!/-排除词`、双引号短语），命中条目合并进领域流（`unread`/`read`/`saved`/`dismissed`），来源合并热榜/搜索/阅读。
- 领域自动搜索：按领域 `auto_search` 开关运行，默认关闭；每 30 分钟调度一次（初始延迟 5 分钟），单轮最多 3 个到期领域、每领域每轮最多 6 个平台、每平台一次查询，`maxHitsPerRun` 未设时按 6，受日预算 `settings.domainSearch.dailyBudget`（默认 60，1–200）与过期预算（6 小时）约束；到期口径为 `last_attempt_at`。UI 领域上的「刷新」调用 `POST /domains/:id/refresh`，校验领域存在后触发一轮自动搜索（与定时同一 `runAutoSearch`，按到期与预算选取）。「回填」按规则扫描已有内容并补记领域命中。
- 信号：跨平台事件聚簇、同口径升温分榜、采集质量报告（`/signals/*`）；旧关键词订阅与收件箱由领域/领域流承载，旧表 `keyword_subscriptions`/`subscription_hits` 冻结只读，`/subscriptions*` 路由保留一版兼容（内部委托领域服务，读写映射到 `domains`/`domain_items`）。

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
- 找对标：`accounts/discover` 按领域/关键词/平台找候选账号（`domainId`/`keyword`/`platforms`/`windowHours`/`minWorks`/`limit`/`includeUndated`，兼容保留旧 `keywords` 与 `add`），每平台每次调用只发 1 条查询，按作者聚合互动并标注 `addable`；返回 `candidates`/`lowConfidence`/`undatedSkipped`/`platformStatuses`（数组）/`failures`/`skipped`。`add=true` 可自动添加可添加项并去重；也可在「找对标」页签手动添加为对标；添加后经同步写入账号与作品。
- 资料：昵称、头像、简介、粉丝数、作品数、认证信息。
- 作品：经无需登录的公开入口读取最近可见作品（最多 20 条；实际条数以平台公开上限为准并写入 `limitations`），统一成 `ContentItem`。
- 爆款识别：按该账号近 N 条作品的中位数计算，≥2× 标“潜力”、≥4× 标“爆款”、≥8× 标“现象级”；样本 <5 条标“样本不足”；互动 <20 标“数据偏低”。
- 爆款拆解：`accounts analyze` 读取账号作品并生成拆解摘要缓存（`account_analyses`），默认读缓存、`refresh=true` 重算；`accounts baseline` 提供选题分析基线数据。账号作品（`accountId + workItemId + workRelation`）可直接作为选题证据。
- 趋势：粉丝/作品数按天快照，画增长曲线。
- 分组：按赛道分组，支持备注。

### 5.5 我的账号

- 登录：7 平台 + 快手（快手为 login-only 适配器，仅提供登录态搜索/读取），扫码/窗口内手动登录；插件只轮询状态，不接触、不存密码；每平台独立 profile。
- 数据：粉丝数、作品列表、收藏/点赞列表（以平台实际开放为准）。
- 健康：登录态、限流状态、最近同步时间；失效提醒重新登录。
- 账号池（P1）：多账号分组、独立冷却、轮换；默认关闭，启用前明确确认。

### 5.6 选题

- 页面分三页签：**候选 / 看板 / 方法**，并带选题思考提示词（供 Agent 复用同一方法）。
- **候选池**：由确定性规则从领域命中、升温条目、跨平台聚簇、对标爆款、素材五类来源生成候选（`kind`：`domain`/`rising`/`cluster`/`benchmark`/`material`），带评分 v2 与理由、证据引用；旧版独立灵感面板已并入候选池，不再作为独立功能。候选不自动落卡，落卡需用户确认。
- **生成 / 落卡**：标题、角度、目标读者、主投平台、评分 v2（相关度/新鲜度/热度/竞争度 + `breakdown`）、确定性 `reasons` 列表与 `brief` 简报（`format`：图文/短视频/长文/清单/对比/问答；`length`：短/中/长；`nextStep`：补证据/补对标拆解/可进入大纲/先查证）、来源信息 `origin`。也可手写并挂已有证据。
- **证据**：至少 1 条（触发器强制），三态：内容条目、素材（含上传文件）、账号作品；每条带原文摘录 `quote` 与可追溯引用。删除最后一条证据会被拒绝；被引用素材/账号作品为 RESTRICT 不可硬删。
- **上下文（查重/延续）**：`context` 对候选给出 `duplicate`（标题与历史选题 Dice ≥ 0.6，或证据已被历史选题引用）与 `extension`（历史选题 overlap ∈ [0.2, 0.6)，或与我的历史文章 overlap ≥ 0.2）；默认取 30 条候选、30 条历史选题、30 条我的历史文章，窗口默认 72 小时（1–720 可调）。
- **解释与重算**：`explain` 返回确定性理由、简报、证据与上下文；`rescore` 按当前画像/领域/规则重算，保留人工 `manual` 领域归属。
- **方法**：`/methods` 与 `/methods/:name` 返回 3 个内置选题技能正文（`topicbar-topic-ideation`、`topicbar-topic-review`、`topicbar-benchmark-analysis`），只讲选题方法、不含创作。
- **评分 v2**：权重 `relevance` 0.35 / `freshness` 0.25 / `heat` 0.25 / `competition` 0.15；`fitBonus` = 领域命中 10 + 平台命中 10；存在命中领域时竞争度 = `0.6×v1 + 0.4×min(100, 20×近 30 天同领域非归档选题数)`。
- 看板：`idea → researching → ready → used → archived` 五列拖拽或按钮流转；支持删除选题（`DELETE /topics/:id`，级联证据）。
- 复盘：按平台/标签/时间筛选；统计“已用选题数、素材转化率”；`topicbar-topic-review` 技能提供重复/延续/归档/领域空白复盘。
- 导出：选题卡 Markdown/JSON（含证据链接）。

### 5.7 定位与领域

- **创作者画像**：定位、受众、主投平台、备注/禁忌；三步引导（画像 → 平台 → 领域）写入 `creator_profile`，`POST /profile/onboarding` 完成引导。
- **领域**：领域管理、规则、命中流、未读计数、手动刷新、按领域回填历史命中；领域归属进入选题（`manual`/`auto`）并参与评分 v2 的 `fitBonus`/竞争度与候选来源。
- **偏好规则与行为账本**：沿用 v2.1——偏好规则三态（`boost`/`demote`/`hide`，`hide` 硬优先）、行为账本（`save`/`adopt`/`edit`/`tag`/`dismiss`/`mark_used`）；定位页签承载两者管理（画像 / 领域 / 偏好规则 / 行为账本 / 重新引导）。
- **重新引导**：可随时重跑引导，不丢已有画像与领域数据。

### 5.8 设置

- 存储：数据目录、备份、导出、清理。
- 采集：刷新间隔、并发、限速档位、风控冷却、开关源。
- 账号：登录管理、退出登录、清除本地登录态。
- 领域搜索：自动搜索日预算（默认 60，1–200）与领域自动搜索开关。
- 能力视图：接 `/capabilities`，按来源与平台展示可用能力、健康/冷却状态与停用来源。
- 界面：主题跟随 DSH、语言（中文默认）。
- 诊断：源健康、最近抓取、错误日志、版本信息。

### 5.9 优先级

- **P0（MVP）**：热点、搜索/阅读、素材库、我的账号（基础）、设置、Agent 工具、SQLite 存储、侧边栏页面。
- **P1**：对标账号与爆款、选题看板、账号池、定时刷新、导出增强。
- **P2**：剪藏/书签导入、全文检索高级语法、外部通知/日报。
- 已落地：v2.1（跨平台聚簇、同口径升温信号、订阅收件箱、显式偏好规则、行为账本）、v7 选题重构（领域模型、定位、候选池与上下文/解释/重算、对标找号与爆款拆解、3 个选题技能、9 工具；订阅收件箱由领域承载）。

---

## 6. 交互与界面

### 6.1 入口

- 侧边栏新增「选题吧」入口（图标 + 名称），点击打开主页面。
- 主页面顶部：产品名、全局搜索、刷新、设置。
- 左侧导航 7 项：发现 / 素材 / 选题 / 对标 / 账号 / 定位 / 设置。
- 深浅色自动跟随 DSH 主题；1024 与 1440 宽无横向滚动。

### 6.2 关键页面

| 页面 | 核心内容 |
|---|---|
| 发现 | 领域 / 热榜 / 搜索 / 信号 四页签：领域管理与领域流（未读/已读/已存/忽略）、热榜列表与平台筛选、跨平台搜索与逐平台状态/阅读抽屉、聚簇/升温/采集质量信号；收藏按钮 |
| 素材 | 搜索栏、筛选器（含 `origin` 来源筛选：`general`/`own_article`）、卡片/列表切换、批量操作（含批量 `set_origin`）、详情抽屉 |
| 选题 | 候选 / 看板 / 方法 三页签 + 选题思考提示词：候选池（理由、评分、证据、重复/延续）、五列看板（评分标签、证据数、新建/导出/删除）、方法（3 个技能正文） |
| 对标 | 已关注 / 找对标 两页签：账号分组、账号卡片、作品列表、爆款标记、爆款拆解、粉丝曲线；找对标搜索候选并添加 |
| 账号 | 我的账号列表、登录状态、同步按钮、登录引导 |
| 定位 | 画像 / 领域 / 偏好规则 / 行为账本 / 重新引导：定位与受众编辑、主投平台、领域与规则、三态偏好规则、行为账本、三步引导 |
| 设置 | 存储/采集/账号/领域搜索/界面/诊断分区，能力视图接 `/capabilities` |

### 6.3 状态与空态

- 首次使用：引导“定位引导（画像 → 平台 → 领域）→ 看领域/热点 → 收藏 3 条 → 生成候选并确认落卡”。
- 无数据：插画 + 一句话说明 + 主操作按钮。
- 失败：错误码 + 原因 + 重试；限流显示倒计时。
- 未登录：登录引导卡片，不遮挡其他功能。

---

## 7. Agent 工具

共 **9 个** Agent 工具。工具是 UI 的同一套应用服务，不是第二套逻辑；参数与返回结构统一；所有工具描述统一声明「只做选题、不创作」。判断由 DSH 既有模型完成，插件只给确定性事实与候选；不引入其他 agent 或 AI。

| 工具 | 作用 | 主要参数 | 返回 |
|---|---|---|---|
| `topicbar_profile` | 定位与领域/偏好/反馈 | `action`（get/update/onboarding/domains/unread/create_domain/update_domain/delete_domain/backfill_domain/templates/baseline/preferences/rules/set_rule/delete_rule/feedback/feedback_list/delete_feedback/clear_feedback） | 画像、领域、未读、模板、方向基线、规则与行为账本 |
| `topicbar_hot` | 热榜与领域流 | `platform?`, `source?`, `limit?`, `refresh?`, `domainId?`, `state?`, `action`（list/refresh/mark/domains/domain_feed/domain_unread/mark_domain_item） | 统一 `ContentItem` 列表 + 源状态；领域流条目（含 domainId/domainName/domainRule） |
| `topicbar_search` | 跨平台搜索 | `query`, `platforms?`, `sort?`, `limit?` | 统一列表 + 每平台状态 |
| `topicbar_read` | 读取链接/ID | `url` 或 `itemId`, `save?`, `origin?`（`general`/`own_article`） | `ContentItem` 详情 |
| `topicbar_library` | 素材库 | `action`（list/search/get/create/save/upload/tag/update/delete/bulk/export/stats）；`bulk` 的 `bulkAction`（delete/tag/addTags/removeTags/setType/set_origin）；`origin`/`platform`/`publishedAt` 可选，list 可按 `origin` 过滤 | 素材/结果 |
| `topicbar_topics` | 选题看板与候选 | `action`（list/get/create/update/status/delete/generate/evidence/evidence-update/evidence-delete/stats/export/candidates/context/explain/rescore/methods/method；`inspirations` 为 `candidates` 别名） | 选题卡、候选池、上下文、解释、方法正文 |
| `topicbar_accounts` | 账号/对标 | `action`（list/get/add/update/sync/status/login/logout/remove/benchmark/refresh/works/snapshots/discover/analyze/baseline），其他按 action | 账号 DTO / 会话状态 / 对标分组 / 作品 / 快照 / 候选账号 / 爆款拆解 / 方向基线 |
| `topicbar_settings` | 设置 | `action`（get/set/health/export/capabilities） | 设置/诊断/能力视图 |
| `topicbar_signals` | 信号与（旧）订阅 | `action`（subscriptions/subscribe/update_subscription/unsubscribe/backfill/inbox/unread/mark_hit/clusters/rising/quality/suggestions/profile/feedback/feedback_list/delete_feedback/clear_feedback/rules/set_rule/delete_rule） | 聚簇、升温、质量报告、订阅（旧 DTO 保留一版）与规则 |

约定：

- 所有工具输出 `{ ok, data?, error? }`；错误 `code` 用统一枚举（`NOT_LOGGED_IN`、`RATE_LIMITED`、`NOT_FOUND`、`TIMEOUT`、`PARSE_ERROR`、`SOURCE_DOWN`、`INVALID_INPUT`、`STORAGE_ERROR`）。
- 工具调用产生的数据变更（收藏、生成选题、同步账号）必须与 UI 一致，并在 Event 表留痕。
- 不在工具返回里塞平台原始大 JSON；需要时给 `itemId` 让调用方再读。
- 判断（写什么、怎么切入、是否值得做）由 DSH 既有模型完成；插件只提供确定性事实、候选、理由与证据，不内置第二个 agent 或 AI。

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
│  AccountService │ TopicService │ ProfileService │ DomainSvc   │
│  CapabilityService │ CandidateService │ IdeationService     │
│  SubscriptionService │ SignalService │ ExportService        │
├─────────────────────────────────────────────────────────────┤
│ Domain Layer (pure, no I/O)                                 │
│  ContentItem │ Material │ TopicCard │ Account │ CreatorProfile│
│  Domain │ AccountAnalysis │ ValueObjects                    │
│  Policies: dedupe / scoring(v2) / evidence(3态) / candidates│
│            ideation-context / reasons / preferences / signals│
├─────────────────────────────────────────────────────────────┤
│ Port Layer (interfaces)                                     │
│  SourcePort │ AccountPort │ StoragePort │ HttpPort │ Clock  │
│  BrowserPort │ LoggerPort │ FileStorePort                   │
├─────────────────────────────────────────────────────────────┤
│ Adapter / Infrastructure Layer                              │
│  sources/<platform> │ accounts/<platform> │ sqlite │ files  │
│  http client │ browser runtime │ scheduler │ migrations+hook│
│  skills/content（3 个选题技能正文）                          │
└─────────────────────────────────────────────────────────────┘
```

规则：

- 依赖只能向下：Interface → Application → Domain；Application 依赖 Port；Adapter 实现 Port。
- Domain 不 import Node API、不 import 任何适配器。
- UI 与工具不直接访问 Adapter 或 SQLite，只调用 Application。

### 8.3 目录结构

```
dsh-topicbar/
├── index.js                 # host 入口：name/inject/apply
├── package.json
├── cordis.patch.yml
├── icon.svg
├── locale/{zh,en}.json
├── lib/
│   ├── domain/              # 实体、值对象、策略（纯函数）
│   │   ├── models.js / ids.js / value-objects.js / errors.js
│   │   ├── normalize.js / platform.js / canonical-url.js / hash.js / dedupe.js
│   │   ├── scoring.js       # 评分 v2 与 v1 兼容
│   │   ├── evidence.js      # 三态证据校验
│   │   ├── candidates.js / ideation-context.js / reasons.js / benchmark-analysis.js
│   │   ├── profile.js / domain-templates.js / settings.js / preferences.js / signals.js
│   │   └── cooldown.js / redact.js
│   ├── ports/               # 实际使用的接口契约
│   │   ├── source-port.js
│   │   └── account-port.js
│   ├── app/                 # 应用服务（用例）
│   │   ├── hot-service.js / search-service.js / read-service.js
│   │   ├── library-service.js / settings-service.js
│   │   ├── account-service.js    # 薄门面，组合 accounts/ 子模块
│   │   ├── accounts/             # dto / self-sync / benchmark-sync / session-manager / discover / analysis
│   │   ├── topic-service.js / ideation-service.js / candidate-service.js
│   │   ├── profile-service.js / domain-service.js / capability-service.js
│   │   ├── subscription-service.js / signal-service.js
│   │   ├── export-service.js / data-service.js / diagnostics-service.js / async-utils.js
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
│   │   ├── sqlite/          # db.js, migrations/ (0001–0007 + 0007_topic_core.backfill.mjs), repositories/
│   │   ├── http/            # fetch 封装、超时、重试、代理隔离
│   │   ├── files/           # 内容寻址文件库
│   │   ├── backup/          # VACUUM INTO、ZIP、staging 校验与原子替换
│   │   ├── scheduler/       # 定时、并发、限速
│   │   └── logger.js
│   ├── api/                 # HTTP 路由（/topicbar/api）
│   ├── tools/               # 9 个 Agent 工具定义（lib/tools/index.js）
│   ├── skills/              # register.js + content/ 3 个选题技能（运行时注册，随 lib/ 打包）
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
- schema v7：26 张普通表 + 2 张 FTS5 虚表（`content_fts`、`material_fts`）。
- 仓储：`items`、`sources`、`accounts`、`account-analyses`、`materials`（含 FTS）、`topics`、`topic-domains`、`domains`、`preferences`、`profile`、`settings`、`events`、`metrics`、`fetch-runs`、`subscriptions`（旧表兼容）；见 `lib/infra/sqlite/repositories/index.js`。
- 事务边界：一个用例一个事务；批量导入分批提交（每 200 条）。
- 迁移钩子：`0007_topic_core.backfill.mjs` 的 `up(db)` 由 `migrate.js` 在同一事务内紧跟 SQL 执行，失败整体回滚。
- 全文检索：`content_fts` + `material_fts` 两张 FTS5 虚表 + 触发器同步；中文优先用 trigram；若 SQLite 版本不支持，则降级为 LIKE 搜索（构建时能力探测）；<3 字符查询降级 LIKE。

### 8.6 HTTP API

统一前缀 `/topicbar/api`，JSON，响应 `{ok, data, error}`；单条 prefix 路由注册（当前 **101 条**），静态路由优先于 `:id` 参数路由；所有路由校验 `peer.principal.kind === 'owner'`；Host/Origin 校验沿用宿主 Connection；采集类 URL 经 SSRF 校验。以下为核心路由摘要，完整清单以 `lib/api/router.js` 为准。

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
| GET/PUT | `/settings` | 设置读写（运行期：限速档、来源开关、自动同步、UI 偏好、`domainSearch.dailyBudget`） |
| POST | `/export` | 导出（markdown/json/zip） |
| GET | `/profile` | 定位聚合（画像、领域、未读、引导状态） |
| PUT | `/profile` | 更新画像；带 `domains`/`done` 时走引导完成逻辑 |
| POST | `/profile/onboarding` | 完成三步定位引导（画像/平台/领域） |
| GET | `/domains/templates` | 14 个内置领域模板 |
| GET | `/domains`；POST | 领域列表（`enabled` 过滤）/ 新建领域 |
| GET/PATCH/DELETE | `/domains/:id` | 领域详情 / 更新规则与开关 / 删除 |
| GET | `/domains/feed`、`/domains/:id/feed` | 领域流（`domainId`/`state`/分页） |
| GET | `/domains/unread` | 领域未读计数（`domainId`，兼容 `subscriptionId`） |
| POST | `/domains/hits` | 标记领域命中状态（`domainId`/`itemId`/`state`：`unread`/`read`/`saved`/`dismissed`） |
| POST | `/domains/:id/refresh` | 校验领域存在后触发一轮自动搜索（`runAutoSearch`，到期 + 预算） |
| POST | `/domains/:id/backfill` | 按规则回填历史命中的领域项 |
| GET | `/topics/candidates` | 候选池（`windowHours`/`domainId`/`platform`/`includeUsed`/`limit`） |
| GET | `/topics/context` | 选题思考上下文（`windowHours`/`candidateLimit`/`historyLimit`/`ownArticleLimit`/`domainId`） |
| GET | `/topics/:id/explain` | 选题解释（理由、简报、证据、重复/延续） |
| POST | `/topics/rescore` | 按当前画像/领域/规则重算评分（`ids?`） |
| DELETE | `/topics/:id` | 删除选题（级联证据；至少一条证据约束仍生效） |
| GET | `/methods`、`/methods/:name` | 3 个选题方法技能正文 |
| GET/POST | `/accounts/discover` | 按领域/关键词/平台找对标候选（`domainId`/`keyword`/`platforms`/`windowHours`/`minWorks`/`limit`/`includeUndated`，兼容旧 `keywords`/`add`；`platformStatuses` 为数组） |
| POST | `/accounts/:id/analyze` | 爆款拆解（默认读缓存，`refresh=true` 重算） |
| GET | `/accounts/baseline` | 我的账号方向基线 |
| GET | `/capabilities` | 能力视图（来源/平台能力、健康、冷却、停用来源） |
| GET/POST/PATCH/DELETE | `/subscriptions*`（`inbox`/`unread`/`hits`、`:id/backfill`） | **deprecated**：旧关键词订阅/收件箱，映射领域同形字段，保留一版兼容；新调用用 `/domains*` |
| GET | `/signals/clusters` | 跨平台事件聚簇（先过滤 `hide`） |
| GET | `/signals/rising` | 同口径计数速率与名次跃升分榜 |
| GET | `/signals/quality` | 采集质量报告（健康源、`first_seen_at` 24h 新增、覆盖率） |
| GET | `/signals/suggestions` | 信号建议（保留接口；v7 选题候选改由 `/topics/candidates` 提供，不自动建选题卡） |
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
- 领域自动搜索调度：`domainSearchScheduler` 每 30 分钟执行一次（初始延迟 5 分钟），调 `domainService.runAutoSearch()`；仅处理 `auto_search=1` 且 `enabled=1`、`last_attempt_at` 距今 ≥6 小时（或为空）的领域，按 `last_attempt_at` 升序公平选取，单轮 ≤3 个领域；每领域串行、最多 6 个平台、每平台一次查询；全局自然日预算 `domainSearch.dailyBudget`（默认 60，1–200）计数持久化在内部键 `domainSearchBudget`（只存当日 `{date, used}`，跨日重置；每次查询前先落盘计数）；预算耗尽即停，不写 `last_attempt_at`。无可用平台/无搜索后端/关键词无法组成查询的领域记 `skipped_disabled`，不耗预算；平台冷却/未登录记 `skipped_cooldown`/`skipped_not_logged_in`。`onItemsIngested` 只调 `domainService.matchItems(rows, 'hot')`；搜索与阅读入库经各自回调以 `search`/`read` 来源匹配领域。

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

运行期用户可写设置存 `settings` 表并经设置页/API 热生效：`rateLimitProfile`（conservative/standard/loose）、`disabledSources`（来源 ID 列表，同时作用于热榜/搜索/读取源）、`autoSync`（每 30 分钟自动同步已登录账号）、`uiPrefs`、`domainSearch`（仅 `{dailyBudget}`，1–200 整数，默认 60）；内部键 `domainSearchBudget` 由 `domainService` 经 settings 仓储直接读写，不在 `settings.set` 白名单内。设置页按存储、采集、账号、领域搜索、界面、诊断分区展示，来源开关校验为已知源 ID，`/sources/:id` PATCH 走同一校验。`retentionDays`、`dataDir` 等 profile 配置仍只读。

### 8.9 可观测性

- `fetch_runs`：每次抓取一行。
- `events`：收藏、选题生成、状态变化、账号登录等关键动作。
- 本地日志：`<dataDir>/logs/topicbar.log`，按天切割，保留 30 天。
- 诊断页：源健康（成功/失败/延迟）、失败源与最近错误、限流冷却、数据库大小/schema（v7 / 26 普通表 + 2 FTS）、FTS、文件数、事件流/日志、运行时版本；设置页提供备份/全量导出/导入、清理缓存/日志与冷却解除；清理接口需确认参数，清理日志/缓存不删素材、选题、账号。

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
13. **迁移钩子同事务**：数据回填类迁移以 `NNNN_*.backfill.mjs` 导出 `up(db)`，由 `lib/infra/sqlite/migrate.js` 在对应 SQL 同一事务内执行，失败整体回滚；钩子不得自行开事务或写事务外状态。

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
  - v7 选题核心：领域词组规则与领域流延续 TrendRadar 词组语法；选题评分理由/简报、候选查重（Dice 重叠）、对标爆款拆解均为插件内确定性实现，设计背景见 [TOPIC-CORE-REFACTOR.md](TOPIC-CORE-REFACTOR.md)；判断由 DSH 既有模型完成，不引入其他 agent 或 AI。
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

- 素材删除默认只删素材卡并保留原文件（`cascade=true` 才删零引用文件）；被选题证据引用的素材受 RESTRICT 保护，不可硬删。
- 内容条目被素材引用时不允许硬删，只标记 `deleted_at`；被选题引用的内容条目同样受 `topic_evidence` 外键 RESTRICT 保护。
- 选题删除（`DELETE /topics/:id`）为硬删并级联删除自身证据（事件留痕）；归档仍走状态流转 `archived`。
- 账号作品证据（`account_works` 复合外键）为 RESTRICT，被引用时不可硬删；删除选题的最后一条证据（含通过删除内容引发的级联）由触发器 `trg_evidence_min_one` 拒绝。

### 9.4 备份与迁移

- 每日自动备份 `topicbar.db` 到 `<dataDir>/backups/`，保留最近 7 份。
- 迁移前强制备份；迁移失败自动回滚（用备份恢复）。
- `0007_topic_core`：`0007_topic_core.sql` 与同事务钩子 `0007_topic_core.backfill.mjs`（`up(db)` / `backfillTopicDomains(db,{now})`）由 `migrate.js` 在同一事务执行——建表/加列/重建 `topic_evidence` 后，回填既有选题对启用领域的 `topic_domains` 归属；钩子失败整体回滚。库升级到 v7 后，历史选题 `score_version` 默认 2，旧评分按 v1 兼容读取并在下次重算时写为 v2。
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
7. **选题**：候选池（五类来源）可读、候选不自动落卡；选中 3 条素材或候选生成 ≥3 个选题卡；每张卡 ≥1 条证据（三态证据任一），删除最后一条证据被拒绝；状态流转、删除、导出正常；`context` 给出重复/延续，`explain` 给出确定性理由与简报，`rescore` 保留人工领域归属。
8. **Agent 工具**：9 个工具（新增 `topicbar_profile`，各工具 v7 动作见 §7）在会话中可调用，返回与 UI 一致；工具描述均声明「只做选题、不创作」。
9. **数据统一**：任意列表/详情/导出中，同一内容字段一致；无平台专属字段泄漏到业务层。
10. **长期约束**：`package.json` 无其他 DSH 插件依赖；代码无其他插件 import；全量导出 zip 可在空库导入还原。
11. **界面**：深浅色正常；1024/1440 宽无横向滚动；空态/错误态/登录态齐全。
12. **安全**：插件 DB/日志/配置/导出中无密码/Cookie明文，浏览器 profile 不导出不备份；只读不写平台；除用户主动发起的采集请求外无对外数据发送、无遥测；所有 raw 路由校验 owner；采集 URL 做 SSRF 防护。
13. **离线**：断网时素材库/选题/导出/本地搜索可用，采集显示离线错误。
14. **去重展示**：同 `content_hash` 归入 `dedupe_group`，默认只显示最早一条，详情合并展示其余。
15. **保留策略**：`retentionDays>0` 时按日清理过期抓取缓存，不删素材、选题、账号。
16. **性能**：固定基准机上 10 万内容 + 1 万素材 DB ≤2GB、冷启动 ≤1.5s、FTS P95 ≤200ms、热榜首屏 ≤3s、57 路全量刷新 ≤90s、单条详情 ≤20s。
17. **运维**：卸载重装数据目录保留可恢复；备份/恢复/导出有 UI 与 CLI 两条路径；Windows 数据目录 ACL 仅当前用户可读写。

### v7 选题核心

1. **schema v7**：26 张普通表 + 2 张 FTS 虚表；迁移 0007 + 同事务回填钩子成功，回滚路径经测试覆盖。
2. **定位与领域**：画像/引导可写可读；14 个领域模板；领域 CRUD、领域流状态流转、未读计数、回填可用；自动搜索默认关闭，开启后受到期/单轮 ≤3 领域/日预算/6 小时过期约束。
3. **素材来源**：`origin` 仅 `general`/`own_article`（无 competitor），素材列表可按 `origin` 过滤并批量 `set_origin`。
4. **对标**：`discover` 找候选（领域取词/时间窗/作者聚合/`addable`）并可 `add`；`analyze` 产出并缓存爆款拆解；`baseline` 输出方向基线；账号作品可作选题证据。
5. **方法**：3 个 DSH 运行时技能注册成功（`topicbar-topic-ideation`、`topicbar-topic-review`、`topicbar-benchmark-analysis`），`/methods` 与工具 `methods`/`method` 返回正文；技能只含选题方法、不含创作。
6. **界面**：7 项导航；发现四页签、选题三页签、对标两页签、定位五区块（画像/领域/偏好规则/行为账本/重新引导）；设置接 `/capabilities`。
7. **兼容**：旧 `/subscriptions*` 路由与 `topicbar_signals` 旧动作/DTO 保留一版，行为与新领域一致。

### P1

**已交付**：对标账号与爆款识别、定时刷新。

**未交付（后续增强）**：账号池（默认关闭、多账号独立冷却）、书签/文件剪藏导入。

> 对标账号不是用户自己的账号，不要求登录，也不要求其拥有 ≥20 条作品；验收按公开入口当次真实可得的资料与作品条数判定，要求如实标注限制，禁止伪造。

---

## 13. 交付状态

当前为 **v7 选题核心重构已实现** 状态：schema v7（26 张普通表 + 2 张 FTS 虚表）、57 路热榜、领域模型（领域规则/领域流/自动搜索调度）与定位（画像/三步引导/偏好规则/行为账本）、选题核心（候选池、上下文查重/延续、解释、评分 v2 重算、三态证据、选题简报）、对标找号与爆款拆解、公开/登录态搜索与阅读、素材库（`origin` 区分 `general`/`own_article`）、账号与公开对标、备份/恢复/导出、设置与能力视图、离线与去重展示；**9 个 Agent 工具**、**3 个 DSH 运行时技能**；`npm test` **568/568** 通过（57 个测试文件），`node scripts/check.mjs` 退出 0。旧关键词订阅/收件箱由领域/领域流承载，旧表/旧路由保留一版兼容。不含创作功能；不引入其他 agent 或 AI，判断由 DSH 既有模型完成，插件只给确定性事实与候选。设计背景见 [TOPIC-CORE-REFACTOR.md](TOPIC-CORE-REFACTOR.md) 与 [TOPIC-OPTIMIZATION-PLAN.md](TOPIC-OPTIMIZATION-PLAN.md)。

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

- [TOPIC-CORE-REFACTOR.md](TOPIC-CORE-REFACTOR.md)：v7 选题核心重构方案（设计背景、ADR 与验收口径）。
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
