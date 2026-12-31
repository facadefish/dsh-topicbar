<a id="top"></a>

<img src="icon.svg" width="56" align="left" alt="TopicBar icon" />

# TopicBar

**A local, read-only social-media topic workbench for DSH.**

[中文](README.md) · [User guide](docs/DETAIL.md) · [Architecture](docs/ARCHITECTURE.md) · [Contributing](CONTRIBUTING.md)

[![release](https://img.shields.io/github/v/release/facadefish/dsh-topicbar?color=2f6fed)](https://github.com/facadefish/dsh-topicbar/releases/latest)
[![CI](https://github.com/facadefish/dsh-topicbar/actions/workflows/ci.yml/badge.svg)](https://github.com/facadefish/dsh-topicbar/actions/workflows/ci.yml)
[![DSH plugin](https://img.shields.io/badge/DSH-plugin-4d6bfe)](https://github.com/facadefish/dsh-topicbar)
[![License MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)
[![Node](https://img.shields.io/badge/node-%E2%89%A524.22.3-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-555)](README.en.md#platform-and-privacy)
[![57 sources](https://img.shields.io/badge/hot%20lists-57%20sources-ff7a45)](docs/DETAIL.md)

<br clear="left" />

TopicBar puts the whole loop — find a lead, save material, shape a topic, keep the evidence — into a DSH sidebar. Seven workspaces (Discover / Library / Topics / Benchmarks / Accounts / Positioning / Settings) cover domain subscriptions, 57 hot lists, public search and reading, a material library, a candidate pool and topic board, your past articles, benchmark discovery and viral breakdowns, and creator positioning. Your data stays in one local SQLite file: **no sign-up, no cloud, no analytics, and no posting or engagement on your behalf.**

## What makes it different

- **One plugin, one complete topic loop.** Discover (domains / hot lists / search / signals) → Library (mark past posts as "my past articles") → Topics (candidate pool, ideation prompt, five-column board and score breakdown) → Benchmarks (discovery, viral breakdown, direction baseline) → Positioning (profile, preference rules, behaviour ledger), all in the same sidebar; the 57 hot lists stay.
- **3 topic-method skills + 9 DSH tools.** Three runtime skills — topic ideation, topic review and benchmark analysis — with prompts you can copy to a DSH Agent; 9 Agent tools share the same local data as the UI.
- **Local-first.** Data defaults to `{DSH_HOME}/topicbar`, with backup, restore and JSONL / Markdown / ZIP export. No telemetry.
- **Topics, not creation — read-only by design.** No drafting, no finished copy; no publishing, comments, likes or messages. No other agents or AI are called: judgement is left to DSH's own model. Logged-in capture only starts after you scan a QR code yourself; it never bypasses a CAPTCHA.
- **Public means public.** Public benchmarking needs no login; account-level search/reading asks for yours, gives a clear prompt when it is missing, and never silently skips it.

## Screenshots

| Material library | Topic board |
| --- | --- |
| ![Material library](docs/assets/screenshot-library.png) | ![Topic board](docs/assets/screenshot-topics.png) |

| Public search |
| --- |
| ![Public search](docs/assets/screenshot-search.png) |

![Demo: public search → material library → topic board](docs/assets/demo.gif)

## Quick start

1. Install it from GitHub with the command below (DSH 0.3.0-rc.5 to <0.5.0-0 and Node 24.22.3+ required).
2. Restart DSH and open **TopicBar** in the left sidebar.
3. In **Discover**, create a domain or pick an item from a hot list and save it as material (mark past posts as "my past articles" in a batch), then open **Topics** to browse candidates or copy the ideation prompt to a DSH Agent.

Command-line install (equivalent to the plugin manager):

```bash
# Prerequisites: DSH 0.3.0-rc.5 to <0.5.0-0 and Node 24.22.3+
dsh plugin --profile web add github:facadefish/dsh-topicbar
```

Expected: after the command succeeds, restart DSH and open **TopicBar** from the left sidebar.

From source (development):

```bash
git clone https://github.com/facadefish/dsh-topicbar.git
cd dsh-topicbar
npm install
node scripts/check.mjs
```

Upgrading uses the same plugin manager. Uninstalling leaves `{DSH_HOME}/topicbar` intact, so reinstalling keeps your data.

> Requires DSH `0.3.0-rc.5` to `<0.5.0-0` (including 0.4.0-rc.2) and Node `^24.22.3` or `>=26.13.1`. Logged-in search and reading use an installed Chrome or Edge.

## Install channels

- GitHub repository (now): `dsh plugin --profile web add github:facadefish/dsh-topicbar`
- GitHub Release: [v1.1.0 · dsh-topicbar-1.1.0.tgz](https://github.com/facadefish/dsh-topicbar/releases/tag/v1.1.0)
- DSH plugin market: submission pending (awesome-dsh-plugin requires a repository to be at least 1 day old).
- npm: not published yet.
- Source and issues: <https://github.com/facadefish/dsh-topicbar>

## Platform and privacy

Windows, macOS and Linux are supported. TopicBar only reads content you open or import; requests use your system proxy. It sends no telemetry and uploads no local data. Report security issues via [SECURITY.md](SECURITY.md).

## Known limitations

- Read-only: no posting, comments, likes or messages.
- No creation features: no drafting, no finished titles/copy/scripts/covers, no publishing or scheduling.
- No other agents or AI are introduced: judgement is done by DSH's own model, and the plugin only provides deterministic facts and candidates. The ideation context is read-only, calls no model and never creates a topic card automatically.
- Domain auto-search is off by default; once enabled it runs at most once per domain every 6 hours, at most 3 domains per round, under a global daily budget `domainSearch.dailyBudget` (default 60, range 1–200, adjustable in Settings).
- Logged-in search and reading need an installed Chrome or Edge and a valid login; TopicBar says so when it is missing and never bypasses a CAPTCHA.
- Data lives in one SQLite file for the current user on this machine; there is no team collaboration or cloud sync.
- Hot-list sources can be rate-limited or go offline; disable or adjust them in Settings.

<a id="faq"></a>
## FAQ

- **Does it need a network connection?** Hot lists, public search and reading do; the material library, topics and exports work offline.
- **Does it need an API key?** No. Public sources need no account; logged-in search and reading are authorised by your own QR scan.
- **Will it change my files?** No. TopicBar writes only under `{DSH_HOME}/topicbar`; exports go where you choose.
- **Does it search domains automatically?** Off by default. Turn on auto-search per domain; it is bounded by 6 hours per domain, 3 domains per round and the daily budget, or trigger a round manually with "Search now".
- **Where is my data?** By default `{DSH_HOME}/topicbar/topicbar.db`; back up and export it, with no cloud sync.

## Documentation

| Document | Contents |
| --- | --- |
| [User guide](docs/DETAIL.md) | Features, data formats, FAQ |
| [Development guide](docs/DEVELOPMENT.md) | Code map, test gates, common changes and troubleshooting |
| [Architecture](docs/ARCHITECTURE.md) | Modules, data flow, extension points |
| [PRD](docs/PRD.md) | Domain model, interfaces and acceptance criteria |
| [中文 README](README.md) | 中文介绍 |

## Star History

[![Star History Chart](https://api.star-history.com/svg?repos=facadefish/dsh-topicbar&type=Date)](https://star-history.com/#facadefish/dsh-topicbar&Date)

## License

[MIT](LICENSE) © facadefish. See [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md) for third-party data and code.
