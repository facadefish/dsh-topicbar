<!-- assets-repo:project -->
# 项目工作规则

## 协作与红线

- **先问清单**：删数据或已有文件/目录、改 git 历史、库表变更/迁移、停服、花钱、对外发消息、改产品方向、建/轮换密钥、改权限/`.env`/CI/CD、装全局依赖或改系统配置、首次公开发布。其余直接做到验收闭环，不半路问“要不要继续”；常规重启、临时文件与对话已明示动作不算先问。
- **汇报与自检**：简体中文、结论先行、不客套、不报流水账；数字与状态须本次实核；交付前按真实用法验一遍；被纠正过的错须建防错检查并补测试。
- **最小改动**：只做目标所需，不双写不留废弃开关；被否定先退回命题与目标重审，不在错结构上打补丁；说“做不到”前先查源码、配置与扩展点；改前全仓搜同类一起改，改完清旧口径。

## 按需规则卡（`$ASSETS_REPO/rules/cards/`，未设默认 `~/assets-repo`）

- 环境分层：Windows 读 `env-windows.md`，macOS 读 `env-macos.md`（同一组件单一管理器，依赖装项目环境并写锁文件）。
- 费曼讲解/对外文案/规则写法 → `craft-and-style.md`；网页登录态与调研 → `browser-research.md`；子代理与双模型评审 → `delegation.md`。

## 接续、技能与门禁

- 项目状态留本项目 `NOTES.md`（求职等强隐私放仓外受限文件，不入 Git 与共享池）；开工先读 `NOTES.md`，收尾只清已回馈待批准行。
- 规则与技能命令由 AI 代劳（共享技能 `~/.agents/skills/assets/SKILL.md`）：开工查 `asset brief`，收尾跑 `asset close`，改技能后重算 `name@sha8` 更新 `NOTES.md`。
- 结构门禁（0 errors 退出 0）：优先 `asset check --project .`；无 `asset` 时取当前 shell 非空 `ASSETS_REPO`（未设回退家目录 `assets-repo`）跑 `node "<REPO>/skills/owned/assets/scripts/cli.mjs" check --project .`。
<!-- /assets-repo:project -->
