# 万象问道客户端

[English](README.md) | [简体中文](README.zh-CN.md)

客户端基于 Electron、React、Vite 和 Phaser，负责登录、场景交互、聊天、任务面板、本机 Python 练习与项目工作区。

## 目录

- `src/`：React 页面、Phaser 世界、Monaco 编辑器和 Pyright 桥接
- `electron/`：窗口生命周期、文件访问、Python/Conda 检测和 IPC
- `assets/`：运行时场景、角色图片和应用图标
- `public/`：不经 Vite 转换的静态资源

## 开发

从项目根目录运行：

```powershell
npm run dev:client
```

也可以在当前目录独立运行：

```powershell
npm install
npm run dev
```

开发模式下，本机练习项目保存在根目录 `local-data/projects/`；打包后保存在程序同级的 `projects/`。可通过 `WENDAO_PROJECTS_DIR` 覆盖路径。

## 构建

```powershell
npm run typecheck
npm run build
```

客户端只依赖服务端公开的 HTTP 和 Socket.IO 协议，不直接访问 MySQL，也不包含服务端密钥。
