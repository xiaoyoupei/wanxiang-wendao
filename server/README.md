# Wanxiang Wendao Server

[English](README.md) | [简体中文](README.zh-CN.md)

The server is the authoritative layer for the shared world. It owns accounts, player profiles, presence, chat, story progression, learning records, project runs, duels, and weekly challenges.

## Layout

- `src/index.ts`: Fastify API, Socket.IO world synchronization, and authentication
- `src/database.ts`: MySQL persistence boundary
- `src/content.ts`: story and versioned dataset loading
- `src/executor.ts`: controlled Python and Docker execution
- `src/llm.ts`: OpenAI-compatible NPC and tutor integration
- `content/season-001/`: season one story, dataset, and Python requirements
- `migrations/`: incremental schema changes executed by an administrator

## Development and operation

Run from the repository root:

```powershell
Copy-Item .env.example .env
# Edit the root .env
npm run dev:server
npm run build:server
npm run start:server
```

For a standalone server bundle:

```powershell
npm ci --omit=dev
Copy-Item .env.example .env
npm start
```

`SERVER_HOST` and `SERVER_PORT` in the root `.env` configure the listening address and port. Use `http://<server-host>:<server-port>` when connecting a client to a remote server.

## Database initialization

Run with an administrator account in this order:

1. `schema.sql`
2. `migrations/002_project_learning.sql`
3. `migrations/003_story_season.sql`
4. `migrations/004_learning_progress.sql`
5. `migrations/005_authoritative_progression.sql`
6. `migrations/006_learning_interaction.sql`

The runtime account needs read/write access to application tables only. The project uses the root `.env`; connections can be built from `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_DATABASE`, `MYSQL_USER`, and `MYSQL_PASSWORD`, or overridden with `DATABASE_URL`. Never include real secrets or deployment addresses in a release bundle.

## One-command Docker startup

```powershell
Copy-Item .env.example .env
# Edit .env, then run
docker compose up --build -d
```

Compose creates MySQL, runs all initialization migrations, builds the verification image, and starts the server. Docker-based hidden verification remains the deterministic correctness boundary. After it passes, the model reviews the implementation against the task contract and then evaluates the Feynman explanation. Both reviews stream over SSE; an unavailable model never produces an automatic pass.
