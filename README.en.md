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

TopicBar puts the whole loop — find a lead, save material, shape a topic, keep the evidence — into a DSH sidebar. Your data stays in one local SQLite file: **no sign-up, no cloud, no analytics, and no posting or engagement on your behalf.**

## What makes it different

- **One plugin, one loop.** 57 hot lists, public search and reading, a material library, a topic board and public benchmarking live in the same sidebar.
- **Local-first.** Data defaults to `{DSH_HOME}/topicbar`, with backup, restore and JSONL / Markdown / ZIP export. No telemetry.
- **Read-only by design.** No publishing, comments, likes or messages. Logged-in capture only starts after you scan a QR code yourself; it never bypasses a CAPTCHA.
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
3. Pick an item from a hot list, save it as material, then write an angle on the topic board.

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
- GitHub Release: [v1.0.2 · dsh-topicbar-1.0.2.tgz](https://github.com/facadefish/dsh-topicbar/releases/tag/v1.0.2)
- DSH plugin market: submission pending (awesome-dsh-plugin requires a repository to be at least 1 day old).
- npm: not published yet.
- Source and issues: <https://github.com/facadefish/dsh-topicbar>

## Platform and privacy

Windows, macOS and Linux are supported. TopicBar only reads content you open or import; requests use your system proxy. It sends no telemetry and uploads no local data. Report security issues via [SECURITY.md](SECURITY.md).

## Known limitations

- Read-only: no posting, comments, likes or messages.
- Logged-in search and reading need an installed Chrome or Edge and a valid login; TopicBar says so when it is missing and never bypasses a CAPTCHA.
- Data lives in one SQLite file for the current user on this machine; there is no team collaboration or cloud sync.
- Hot-list sources can be rate-limited or go offline; disable or adjust them in Settings.

<a id="faq"></a>
## FAQ

- **Does it need a network connection?** Hot lists, public search and reading do; the material library, topics and exports work offline.
- **Does it need an API key?** No. Public sources need no account; logged-in search and reading are authorised by your own QR scan.
- **Will it change my files?** No. TopicBar writes only under `{DSH_HOME}/topicbar`; exports go where you choose.
- **Where is my data?** By default `{DSH_HOME}/topicbar/topicbar.db`; back up and export it, with no cloud sync.

## Documentation

| Document | Contents |
| --- | --- |
| [User guide](docs/DETAIL.md) | Features, data formats, FAQ |
| [Architecture](docs/ARCHITECTURE.md) | Modules, data flow, extension points |
| [PRD](docs/PRD.md) | Domain model, interfaces and acceptance criteria |
| [中文 README](README.md) | 中文介绍 |

## Star History

[![Star History Chart](https://api.star-history.com/svg?repos=facadefish/dsh-topicbar&type=Date)](https://star-history.com/#facadefish/dsh-topicbar&Date)

## License

[MIT](LICENSE) © facadefish. See [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md) for third-party data and code.
