<a id="top"></a>

<img src="icon.svg" width="56" align="left" alt="TopicBar icon" />

# 选题吧 TopicBar

**装在 DSH 里的本地只读社媒选题工作台。**

[English](README.en.md) · [使用指南](docs/DETAIL.md) · [架构](docs/ARCHITECTURE.md) · [参与贡献](CONTRIBUTING.md)

[![release](https://img.shields.io/github/v/release/facadefish/dsh-topicbar?color=2f6fed)](https://github.com/facadefish/dsh-topicbar/releases/latest)
[![CI](https://github.com/facadefish/dsh-topicbar/actions/workflows/ci.yml/badge.svg)](https://github.com/facadefish/dsh-topicbar/actions/workflows/ci.yml)
[![DSH plugin](https://img.shields.io/badge/DSH-plugin-4d6bfe)](https://github.com/facadefish/dsh-topicbar)
[![License MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)
[![Node](https://img.shields.io/badge/node-%5E24.22.3%20%7C%20%E2%89%A526.13.1-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-555)](README.md#平台与权限)
[![57 sources](https://img.shields.io/badge/%E7%83%AD%E6%A6%9C-57%20%E8%B7%AF-ff7a45)](docs/DETAIL.md#21-发现)

<br clear="left" />

选题吧把「找选题 → 留素材 → 建选题 → 记证据」放进 DSH 的侧边栏：七个工作区（发现 / 素材 / 选题 / 对标 / 账号 / 定位 / 设置）覆盖领域订阅、57 路热榜、公开搜索与阅读、素材库、候选池与选题看板、我的历史文章、找对标与爆款拆解、创作者定位。数据默认只存在本机 `{DSH_HOME}/topicbar`（SQLite 数据库、附件与备份目录）：**不注册、不上云、不统计、不替你发布或互动**。

## 为什么它不一样

- **一个插件，一条完整选题链路。** 发现（领域 / 热榜 / 搜索 / 信号）→ 素材（可把旧文标为「我的历史文章」）→ 选题（候选池、选题思考提示词、五列看板与评分拆解）→ 对标（找对标、爆款拆解、方向基线）→ 定位（画像、偏好规则、行为账本），都在同一个侧边栏；57 路热榜保留。
- **3 个选题方法技能 + 9 个 DSH 工具。** 内置选题思考、选题评审、对标拆解 3 个运行时技能，在界面复制提示词就能交给 DSH Agent；9 个 Agent 工具与界面共用同一份本地数据。
- **本地优先，数据自己掌握。** 默认数据在 `{DSH_HOME}/topicbar`，支持备份、恢复和 JSONL / Markdown / ZIP 导出，无遥测。
- **只做选题，不做创作，只读且有边界。** 不写正文、不生成成稿文案，不提供发帖、评论、点赞、私信；不调用其他 agent/AI，判断由 DSH 现有模型完成；登录态采集由你本人扫码发起，不绕过验证码。
- **公开数据公开用。** 公开对标不要求登录；账号级搜索/阅读才需要你的登录态，未登录时明确提示，不默默吞数据。

## 截图

| 素材库 | 选题看板 |
| --- | --- |
| ![素材库](docs/assets/screenshot-library.png) | ![选题看板](docs/assets/screenshot-topics.png) |

| 公开搜索 |
| --- |
| ![公开搜索](docs/assets/screenshot-search.png) |

![演示：公开搜索 → 素材库 → 选题看板](docs/assets/demo.gif)

## 快速开始

1. 用下面的命令从 GitHub 安装并启用（需要 DSH `0.3.0-rc.5` 至 `<0.5.0-0` 与 Node `^24.22.3` 或 `>=26.13.1`）。
2. 重启 DSH，打开左侧栏的「选题吧」。
3. 在「发现」新建一个领域或挑一条热榜，收藏为素材（旧文可在素材里批量「设为我的历史文章」），再到「选题」看候选池，或复制「选题思考」提示词交给 DSH Agent 梳理候选题。

命令行安装（与插件管理等价）：

```bash
# 前置：已安装 DSH 0.3.0-rc.5+（<0.5.0-0）与 Node ^24.22.3 或 >=26.13.1
dsh plugin --profile web add github:facadefish/dsh-topicbar
```

预期：命令成功结束后重启 DSH，左侧栏出现「选题吧」。

从源码上手（开发）：

```bash
git clone https://github.com/facadefish/dsh-topicbar.git
cd dsh-topicbar
npm install
node scripts/check.mjs
```

升级：在插件管理里点击更新，重启 DSH 即可。卸载不会删除 `{DSH_HOME}/topicbar` 里的数据，重装后仍在。

> 需要 DSH `0.3.0-rc.5` 至 `<0.5.0-0`（含 0.4.0-rc.2），Node `^24.22.3` 或 `>=26.13.1`。登录态搜索/阅读使用系统已安装的 Chrome 或 Edge。

## 安装渠道

- GitHub 仓库（当前）：`dsh plugin --profile web add github:facadefish/dsh-topicbar`
- GitHub Release：[v1.1.0 · dsh-topicbar-1.1.0.tgz](https://github.com/facadefish/dsh-topicbar/releases/tag/v1.1.0)
- DSH 插件市场：收录申请待提交（awesome-dsh-plugin 要求仓库创建满 1 天）。
- npm：暂未发布。
- 源码与问题：<https://github.com/facadefish/dsh-topicbar>

## 平台与权限

支持 Windows、macOS 和 Linux。启动后默认约 5 秒会首次自动拉取公开热榜并按周期刷新（设置 `refreshIntervalMin=0` 可关闭），其余搜索、阅读和对标仅在你主动发起时联网；联网采集走系统代理，不发送遥测，不上传本地数据。隐私与安全问题请走 [SECURITY.md](SECURITY.md)。

## 已知限制

- 只读：不提供发帖、评论、点赞或私信。
- 不含创作功能：不写正文、不生成成稿标题/文案/脚本/封面，不发布、不排期。
- 不引入其他 agent/AI：判断由 DSH 既有模型完成，插件只提供确定性事实与候选；选题思考上下文只读、不调模型、不自动建卡。
- 领域自动搜索默认关闭；开启后每领域 6 小时最多一次、单轮最多 3 个领域，全局每日预算 `domainSearch.dailyBudget` 默认 60（1–200，可在设置页调整）。
- 登录态搜索/阅读依赖本机已安装的 Chrome 或 Edge 和有效登录；没有登录时会明确提示，不绕过验证码。
- 数据只存在当前机器、当前用户的 `{DSH_HOME}/topicbar`（SQLite 数据库、附件与备份目录），不支持多人协作或云同步。
- 热榜来源可能被限流或失效，可在设置中停用或调整。

<a id="faq"></a>
## 常见问题

- **要不要联网？** 热榜、公开搜索和阅读需要联网；素材库、选题和导出可以离线查看。
- **需要 API Key 吗？** 不需要。公开来源无需账号；登录态搜索与阅读由你本人扫码授权。
- **会改我的文件吗？** 不会。TopicBar 只把数据写入 `{DSH_HOME}/topicbar`，导出的文件写到你自己选择的位置。
- **领域会自动搜索吗？** 默认关闭；需要你在领域里打开自动搜索，受每领域 6 小时、单轮 3 个领域与每日预算约束，也可以点「立即搜索」手动触发一轮。
- **数据存在哪里？** 默认 `{DSH_HOME}/topicbar/topicbar.db`，可备份和导出，无云同步。

## 文档

| 文档 | 内容 |
| --- | --- |
| [使用指南](docs/DETAIL.md) | 功能、数据格式、常见问题 |
| [开发指南](docs/DEVELOPMENT.md) | 代码地图、测试门禁、常见改动与排查 |
| [架构说明](docs/ARCHITECTURE.md) | 分层、数据流、扩展点 |
| [产品需求](docs/PRD.md) | 领域模型、接口、验收边界 |
| [English README](README.en.md) | English introduction |

## Star History

[![Star History Chart](https://api.star-history.com/svg?repos=facadefish/dsh-topicbar&type=Date)](https://star-history.com/#facadefish/dsh-topicbar&Date)

## 协议

[MIT](LICENSE) © facadefish。第三方数据与代码见 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)。
