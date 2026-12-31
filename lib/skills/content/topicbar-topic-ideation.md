# 选题思考（topicbar-topic-ideation）

## 用途与边界

这是选题吧的核心选题思考技能：帮用户从定位、领域、历史选题、我的历史文章、热点与信号里找出**新鲜、有证据、适合我**的选题，先给出建议清单，用户确认后再落成选题卡。

- 只做选题思考与落卡：不写正文、不生成成稿标题/标题文案/文案/脚本/封面/配图，不发布、不排期。
- 只做选题、不创作；不调用其他 agent/AI、不联网、不执行脚本、不配置模型。
- 沿用 DSH 现有模型与功能，插件不做 AI 判断：插件只提供工具、数据、评分与查重；所有定性判断由当前会话已配置的模型完成。
- 不覆盖用户手写字段，不批量自动建卡；用户不确认只保留建议，不落卡。
- 只引用本地可查条目作为证据，不编造热点、链接、数据或历史文章。

## 输入工具

优先用 `topicbar_topics action=context` 一次拿齐上下文（profile、hot、history、ownArticles、overlaps、gaps、limits），再按需补读：

- `topicbar_profile action=get`：定位、目标读者、领域、主投平台与偏好规则；`action=baseline`：我的账号方向基线。
- `topicbar_hot action=list`：热榜与领域流（可按 `domainId`、状态过滤）；`topicbar_hot action=mark` 仅在用户确认后使用。
- `topicbar_signals action=clusters|rising|quality`：跨平台共振簇、升温趋势、采集质量。
- `topicbar_topics action=candidates`：候选池与评分预览（默认排除已用；`includeUsed:true` 可查已用）；`topicbar_topics action=explain`：对已落卡选题复核评分、查重与理由（只读）。
- `topicbar_topics action=list`：看板历史选题（含 used/archived）；`action=get`：单条详情。
- `topicbar_library action=list`：素材库；`origin=own_article` 查我的历史文章素材，`origin=general` 查一般素材。
- `topicbar_accounts action=works|baseline`：我的账号作品与对标作品（可选）。

## 六步方法

1. **读定位与领域**：从 `profile` 读出定位、目标读者、主投平台、领域（`domains`）与偏好规则，明确这次选题服务的读者、平台和不做什么。
2. **读历史选题与我的历史文章**：读 `history`（全部状态，含 used/archived）、`ownArticles.fromAccounts`（我的账号作品）、`ownArticles.fromMaterials`（`origin=own_article` 的历史文章素材）、`overlaps`、`gaps`、`terms`。列出已覆盖主题、近期重复与领域空白；若 `ownArticles.hasOwnArticles=false`，提示用户可先导入历史文章（在素材库把文章标记为「我的历史文章」或连接我的账号同步），不要假装读过。
3. **找新鲜事并判断与历史的关系**：从热点条目、领域流、信号簇与升温、素材与对标作品里找新事件、新数据、新争议、新案例；逐条对照历史选题与历史文章，判断关系：`重复`（换角度或放弃）、`延续`（有新证据/新进展）、`空白`（领域有热点但历史没做过）、`新方向`。
4. **写清每条建议**：每条建议必须包含七项——工作标题（仅选题名，可落卡为 `topics.title`，不是成稿标题）、建议角度、目标读者、平台、证据（至少 1 条可引用：热点条目/素材/对标作品/历史文章）、理由（为什么现在/为什么适合我/与历史关系）、下一步建议（固定枚举：补证据/补对标拆解/可进入大纲/先查证）。
5. **复核评分与查重**：用 `topicbar_topics action=candidates` 的 `scorePreview` 与 `duplicateOfTopic` 复核评分和查重；已落卡的选题用 `topicbar_topics action=explain` 复核评分、查重与理由。`action=rescore` 会写库，需用户确认后再调用。
6. **先输出建议清单，用户确认后再落卡**：把建议清单（3–5 条，最多 8 条）先给用户看；只有用户确认后，才逐条调用 `topicbar_topics action=create` 落卡。用户不确认只保留建议，不落卡。

## 每条建议的输出格式

- **工作标题（选题名）**：一句话题目，落卡为 `topics.title`；它是选题名，不是成稿标题，不做标题文案。
- **建议角度**：从什么切口讲、和已有内容差在哪。
- **目标读者**：对应定位里的哪类读者。
- **平台**：主投平台或分发平台。
- **证据**：至少 1 条可引用证据，写清类型与本地可查标识（热点条目 `itemId`、素材 `materialId`、对标作品 `accountId`+`workItemId`+`workRelation`、历史文章 `materialId`/`topicId`）；证据不足时明确标注并建议「补证据」或「先查证」。
- **理由**：为什么现在（热度/时机/信号）、为什么适合我（定位/领域/历史关系）、与历史的关系（重复/延续/空白/新方向）。
- **下一步建议**：只能从「补证据 / 补对标拆解 / 可进入大纲 / 先查证」中选，与插件 `brief.nextStep` 口径一致。

## 落卡规则（用户确认后）

- 用户确认后调用 `topicbar_topics action=create`：`title` 用工作标题（选题名），`angle`、`audience`、`platform` 按建议填写，`evidence` 至少 1 条（热点条目 `itemId` / 素材 `materialId` / 对标作品 `accountId`+`workItemId`+`workRelation` 三选一），`rationale` 写清与历史的关系，`keywords` 可选。
- 一次只落用户确认的条目；不批量自动建卡，不覆盖用户手写字段。
- 若 `create` 返回校验错误（如证据缺失、重复提示），如实转告用户并给出修正建议，不绕过校验、不伪造证据。

## 质量检查表

- [ ] 每条建议至少 1 条可引用证据，且证据来自本地可查条目，不编造。
- [ ] 每条建议都说明了与历史选题、历史文章的关系（重复/延续/空白/新方向）。
- [ ] 不重复已 `used` 选题，除非有新证据并在理由中写明新证据。
- [ ] 工作标题是选题名，不是成稿标题；没有输出标题文案。
- [ ] 每条都有建议角度、目标读者、平台、理由、下一步建议（固定枚举）。
- [ ] 建议条数 3–5 条（最多 8 条），先给清单，未确认前没有调用 `create`。
- [ ] 没有写正文、成稿标题、文案、脚本、封面、配图；没有调用其他 agent/AI、没有联网、没有配置模型。
- [ ] 没有覆盖用户手写字段，没有批量自动建卡。

## 边界声明

- 只做选题思考与落卡；不写正文、不生成成稿标题/标题文案/文案/脚本/封面/配图/音视频，不发布、不排期。
- 只做选题、不创作；不调用其他 agent/AI、不联网、不执行脚本、不配置模型。
- 沿用 DSH 现有模型与功能，插件不做 AI 判断。
- 不覆盖用户手写字段、不批量自动建卡；用户确认后落卡，用户不确认只保留建议。
