# Wanxiang Wendao

[简体中文](README.zh-CN.md) | English

> **A story-driven learning world for developers who want to turn practice into judgment.**

## The vision

Most programming practice ends when a test turns green. Real engineering begins after that: can you explain the data, defend the decision, understand the trade-off, and recognize when a seemingly correct implementation breaks the contract?

Wanxiang Wendao turns that gap into an explorable world. You enter the sect as a working developer, investigate ordinary-looking incidents, talk with people who remember different versions of the truth, and repair the underlying Python data workflow. Every chapter asks you to connect three kinds of evidence:

- what the world shows you;
- what the code actually does;
- what you can explain in your own words.

The first season, **Ledger Shadows**, follows an investigation into abnormal spirit-material transactions at the outer sect. A duplicate row in a tavern ledger is only the first clue. Across five chapters, you will inspect CSV data, handle missing values and outliers, compare groups, choose visualizations, and finish with a weekly audit challenge. The goal is not to memorize an API. It is to cultivate the habit of making a claim, checking evidence, and owning the result.

![Wanxiang Wendao login screen](client/assets/images/%E7%99%BB%E5%BD%95%E9%A1%B5%E4%B8%BB%E8%A7%86%E8%A7%89.png)

## What you can do

### Investigate a living story

Explore the sect plaza, tavern, warehouse, workshop, library, council hall, duel ground, and weekly challenge domain. Inspect evidence hotspots, interview NPCs, make a relationship-sensitive decision, and archive the chapter when the evidence is complete.

### Learn Python through a real case

Work on a local project in the Electron workspace with Monaco and Pyright support. The season dataset is a redacted transaction ledger containing duplicates, missing values, anomalous amounts, and suspicious labels. Run the entry point, test your implementation, create checkpoints, and review the output.

### Prove more than “the tests passed”

Reward-bearing milestones use server-controlled Docker execution and hidden tests. After tests pass, the server can ask an OpenAI-compatible model to review the implementation against the task contract, data flow, side effects, and edge cases. A Feynman-style explanation then checks whether you can teach the reasoning, not just repeat the code.

### Return for daily and competitive play

Daily investigation, dialogue, server verification, and Feynman tasks provide repeatable goals. The duel ground and weekly challenge provide shared, server-authoritative activities. Client-reported results never grant authoritative rewards by themselves.

### Use the client in Chinese or English

The UI, API messages, Socket.IO events, story content, NPC dialogue prompts, tutor prompts, and model feedback support Chinese and English. Switch the client language at runtime or send `Accept-Language: en-US` to the HTTP API.

## How to play

1. Register or sign in, then enter the outer sect.
2. Follow the current chapter objective to a scene and inspect at least two evidence hotspots.
3. Speak with the relevant NPC and choose how you will treat the conflicting testimony.
4. Open the workshop, edit the Python project, run the entry point, and pass the server milestone verification.
5. Explain the implementation in your own words. Read the tutor and reviewer feedback, then submit the chapter conclusion.
6. Continue through the five-day season, revisit archived chapters, complete daily tasks, or enter the weekly challenge.

The current season is a guided investigation rather than an open-ended sandbox. The intended rhythm is **observe -> implement -> verify -> explain**.

## Architecture

~~~mermaid
flowchart LR
    C[Electron + React + Phaser client] -->|HTTP / Socket.IO| S[Fastify + Socket.IO server]
    C --> P[Local Python / Conda workspace]
    S --> M[(MySQL)]
    S --> D[Docker verification boundary]
    S --> L[Optional OpenAI-compatible model]
~~~

The client owns the interactive world, local files, editor, and local practice. The server owns accounts, story progression, learning records, rewards, multiplayer state, and authoritative verification. MySQL stores persistent state. The optional model adds tutoring, NPC dialogue, code-logic review, and Feynman feedback; it does not replace deterministic tests.

## Repository layout

~~~text
wanxiang-wendao/
├─ client/                 Electron + React + Phaser client
│  ├─ electron/            secure bridge, Python detection, and IPC
│  ├─ src/                 UI, game world, editor, and language support
│  └─ assets/              scenes, characters, and application icons
├─ server/                 Fastify + Socket.IO server
│  ├─ src/                 API, database, executor, progression, and model adapters
│  ├─ content/             season story, datasets, and Python requirements
│  └─ migrations/          incremental MySQL migrations
├─ docs/                   architecture, deployment, and release notes
├─ scripts/                validation and release packaging scripts
├─ local-data/             local exercises, ignored by Git
├─ compose.yaml            MySQL, server, and executor orchestration
└─ release/                local build output, ignored by Git
~~~

More focused documentation is available in the [client guide](client/README.md), [server guide](server/README.md), [architecture notes](docs/architecture.md), and [Windows deployment guide](docs/deployment-windows.md).

## Quick start with Docker

### Prerequisites

- Windows 10/11 with Docker Desktop running
- Node.js 22.22.2, selected with NVM
- Python 3 for local exercises; Conda is recommended
- Git

You do **not** need to install MySQL locally. Compose creates MySQL 8.4 and initializes the schema and migrations.

### Install and configure

~~~powershell
git clone <your-repository-url>
Set-Location wanxiang-wendao

nvm use 22.22.2
Copy-Item .env.example .env
# Edit .env before starting: replace the MySQL passwords and JWT_SECRET.
npm install
npm run install:all
~~~

Keep `.env` untracked. It is the only place for real database passwords, JWT secrets, model keys, and deployment addresses. `.env.example` contains placeholders only.

### Start the backend

~~~powershell
docker compose up --build -d
docker compose ps
Invoke-WebRequest http://localhost:3000/api/health
~~~

The default local mapping is server `localhost:3000` and MySQL `localhost:3307`. The `executor-image` service exits with code 0 after preparing the verification image; that is expected. Use `docker compose logs -f server` when diagnosing startup.

### Start the client

~~~powershell
npm run dev:client
~~~

To run the client and server together after MySQL is available:

~~~powershell
npm run dev:online
~~~

For a remote server, set the `WENDAO_*` client connection variables in `.env` to the server host and port. The client never connects directly to MySQL.

## Configuration

Copy `.env.example` to `.env` and change values for your environment. The most important variables are:

| Variable | Purpose | Example |
| --- | --- | --- |
| `MYSQL_DATABASE` | Database name | `wanxiang_wendao` |
| `MYSQL_USER` / `MYSQL_PASSWORD` | Least-privilege app account | generated locally |
| `MYSQL_ROOT_PASSWORD` | MySQL initialization account | generated locally |
| `JWT_SECRET` | Session signing secret, 32+ random characters | generated locally |
| `SERVER_PORT` | HTTP and Socket.IO port | `3000` |
| `LLM_BASE_URL` | Optional OpenAI-compatible endpoint | `https://your-provider.example/v1` |
| `LLM_API_KEY` | Optional model credential | local secret only |
| `LLM_MODEL` | Optional model name | provider-specific |
| `WENDAO_LOCAL_SERVER_HOST` | Client server host | `localhost` |
| `WENDAO_DEFAULT_SERVER_PORT` | Client server port | `3000` |

`OPENAI_BASE_URL` and `OPENAI_API_KEY` remain supported as compatibility aliases. Without model configuration, the story and tutor use built-in fallbacks, while model review reports that it is unavailable instead of granting a pass.

## Local development

~~~powershell
nvm use 22.22.2
docker compose up --build -d mysql executor-image

# Separate terminals
npm run dev:server
npm run dev:client
~~~

Useful checks:

~~~powershell
npm run typecheck
npm test
npm run build
npm run check:public
~~~

Local Python projects live under `local-data/projects/` during development. Select a Conda or system Python interpreter in the client before running exercises.

## Build and release

~~~powershell
npm run build
npm run release
~~~

The release script creates the Windows installer, portable package, server bundle, and SHA-256 checksums under the Git-ignored `release/` directory. Upload those files as GitHub Release assets instead of committing them to the source repository. The Windows installer is currently unsigned, so SmartScreen may warn on first launch.

Before publishing source code:

~~~powershell
npm run check:public
git diff --check
git status --short --ignored
~~~

`check:public` scans tracked and publishable files for common secrets, private keys, and private network addresses. Review its output manually as well; no scanner can understand every deployment-specific secret.

## Security boundaries

Ordinary learning code runs in a temporary client directory with a timeout, but this is not an operating-system sandbox. Duels, weekly challenges, reward-bearing tasks, and project milestones must use server-controlled Docker execution. The server is the authority for rewards, progress, and scores. Never commit `.env`, real API keys, passwords, JWT secrets, private keys, production hostnames, or internal IP addresses.

This repository currently has **no declared open-source license**. Add a license before accepting external contributions or redistributing the project.

## License

No license has been declared yet. All rights remain with the copyright holder until a license is added.
