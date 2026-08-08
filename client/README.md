# Wanxiang Wendao Client

[English](README.md) | [简体中文](README.zh-CN.md)

The Electron, React, Vite, and Phaser client provides authentication, scene interaction, chat, task panels, local Python exercises, and the project workspace.

## Layout

- `src/`: React views, the Phaser world, Monaco editor, and Pyright bridge
- `electron/`: window lifecycle, file access, Python/Conda detection, and IPC
- `assets/`: runtime scenes, character artwork, and application icons
- `public/`: static assets copied without Vite transforms

## Development

Run from the repository root:

```powershell
npm run dev:client
```

Or run inside this directory:

```powershell
npm install
npm run dev
```

In development, local exercise projects are stored in `local-data/projects/` at the repository root. Packaged builds store them in `projects/` next to the application. Override this location with `WENDAO_PROJECTS_DIR`.

## Build

```powershell
npm run typecheck
npm run build
```

The client depends only on the server's public HTTP and Socket.IO protocols. It neither connects directly to MySQL nor contains server secrets.
