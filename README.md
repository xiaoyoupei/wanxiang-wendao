# Wanxiang Wendao 1.0.0

[English](README.md) | [简体中文](README.zh-CN.md)

Wanxiang Wendao is a Windows AI learning game for working developers. It uses a client/server architecture: the Electron and React client provides the interactive world and local Python exercises, while the Fastify and Socket.IO server owns accounts, story progression, learning records, rewards, and multiplayer state. MySQL stores authoritative data.

## Repository layout

```text
wanxiang-wendao/
├─ client/                 Electron + React + Phaser client
│  ├─ electron/            Electron main process and secure bridge
│  ├─ src/                 React UI and game logic
│  └─ assets/              Runtime artwork and application icons
├─ server/                 Fastify + Socket.IO server
│  ├─ src/                 API, database, executor, and model adapters
│  ├─ content/             Story content, datasets, and Python requirements
│  └─ migrations/          Incremental MySQL migrations
├─ docs/                   Architecture, deployment, and release documents
├─ scripts/                Release scripts
├─ local-data/             Local exercises; excluded from builds and Git
├─ compose.yaml            Server, MySQL, and executor orchestration
└─ release/                Local build output; excluded from Git
```

See the [client guide](client/README.md), [server guide](server/README.md), [architecture](docs/architecture.md), and [Windows deployment guide](docs/deployment-windows.md).

## Requirements

- Node.js 20 or later, managed locally with NVM
- Python 3; a Conda environment is recommended for local exercises
- MySQL 8 for the online server
- Docker Desktop for duels, weekly challenges, and hidden project verification

The project currently has no Maven module.

## One-command backend

Docker Compose starts MySQL, the Fastify server, and the Python verification image. On first run:

```powershell
Copy-Item .env.example .env
# Edit .env and replace both MySQL passwords and JWT_SECRET
docker compose up --build -d
docker compose ps
```

The default health endpoint is `http://127.0.0.1:3000/api/health`. `SERVER_BIND_ADDRESS`, `SERVER_HOST`, and `SERVER_PORT` in `.env` control the listening address and published port. Use `http://<server-host>:<server-port>` when the client connects to another host.

The model service is optional. For an OpenAI-compatible endpoint, set `LLM_BASE_URL`, `LLM_API_KEY`, and `LLM_MODEL` in the untracked `.env`. Story dialogue and hints use built-in fallbacks when no model is configured, while model reviews report that configuration is missing. `OPENAI_BASE_URL` and `OPENAI_API_KEY` are accepted as compatibility aliases.

## Install the client

```powershell
# The project is pinned to Node.js 22.22.2; select it in each new terminal
nvm use 22.22.2
node --version

npm install
npm run install:all
```

The root package contains workspace orchestration dependencies only. Client and server dependencies are installed in their respective directories.

## Development

```powershell
# In a new terminal, select Node.js when node --version is older than v20:
nvm use 22.22.2

# Start MySQL and prepare the verification image for local server development
docker compose up --build -d mysql executor-image

# Electron client
npm run dev:client

# Fastify server
npm run dev:server

# Start client and server together
npm run dev:online
```

All runtime configuration belongs in the root `.env`. A locally running server uses `MYSQL_HOST`, `MYSQL_PORT`, and related variables by default. Set `DATABASE_URL` to override them with a complete connection string.

## Build and release

```powershell
# Check and build the client and server
npm run build

# Create the installer, portable package, server bundle, and checksums
npm run release
```

Release output is written to the Git-ignored `release/` directory and should be uploaded separately as GitHub Release assets. See [release 1.0.0](docs/release-1.0.0.md) for details. The Windows installer is currently unsigned, so SmartScreen may appear on first launch.

Before publishing source code, run:

```powershell
npm run check:public
git status --short --ignored
```

`check:public` scans files about to be published and rejects common secrets, private keys, and RFC 1918 private network addresses.

## Security boundaries

Ordinary learning code runs in a temporary client directory with a timeout, but this is not an operating-system sandbox. Duels, weekly challenges, reward-bearing tasks, and project milestones must use server-controlled Docker execution; client-reported pass results are not trusted. Real database passwords, JWT secrets, model keys, and deployment addresses must remain in the untracked `.env`. The public repository contains placeholders in `.env.example` only.
