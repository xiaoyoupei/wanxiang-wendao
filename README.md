# 万象问道 1.0.0

万象问道是一款面向在职开发者的 Windows AI 修炼游戏。项目采用客户端、服务端分离结构：Electron/React 客户端负责交互世界和本机 Python 练习，Fastify/Socket.IO 服务端负责账号、剧情、学习进度、奖励和多人状态，MySQL 持久化权威数据。

## 目录结构

```text
wanxiang-wendao/
├─ client/                 Electron + React + Phaser 客户端
│  ├─ electron/            Electron 主进程与安全桥接
│  ├─ src/                 React 界面及游戏逻辑
│  └─ assets/              客户端运行时图片与应用图标
├─ server/                 Fastify + Socket.IO 服务端
│  ├─ src/                 API、数据库、执行器和模型适配
│  ├─ content/             剧情、数据集及 Python 依赖
│  └─ migrations/          MySQL 增量迁移
├─ docs/                   架构、部署和版本文档
├─ scripts/                发布脚本
├─ local-data/             本机练习项目，不参与构建和提交
├─ compose.yaml            服务端、MySQL 与执行器编排
└─ release/                本机构建产物，不提交到源码仓库
```

客户端详见 [client/README.md](client/README.md)，服务端详见 [server/README.md](server/README.md)，接口边界见 [docs/architecture.md](docs/architecture.md)，部署步骤见 [docs/deployment-windows.md](docs/deployment-windows.md)。

## 环境要求

- Node.js 20 或更高版本，本机通过 nvm 管理
- Python 3，本机练习推荐使用 Conda 环境
- MySQL 8，在线服务端使用
- Docker Desktop，论剑、周赛与项目隐藏复验使用

本项目没有 Maven 模块；若后续加入 Java 服务，本机 Maven 位于 `E:\env\maven\apache-maven-3.5.2\apache-maven-3.5.2`。

## 后端一键启动

后端默认通过 Docker 启动 MySQL、Fastify 服务端和 Python 复验镜像。首次运行：

```powershell
Copy-Item .env.example .env
# 编辑 .env，至少更换两个 MySQL 密码和 JWT_SECRET
docker compose up --build -d
docker compose ps
```

服务健康检查地址为 `http://127.0.0.1:3000/api/health`。对外监听地址和端口由 `.env` 中的 `SERVER_BIND_ADDRESS`、`SERVER_HOST`、`SERVER_PORT` 控制。客户端连接其他主机时填写 `http://<server-host>:<server-port>`。

模型服务为可选项。使用 OpenAI 兼容接口时，在未提交的 `.env` 中设置 `LLM_BASE_URL`、`LLM_API_KEY` 和 `LLM_MODEL`；不配置时剧情与提示使用内置兜底，模型评审会明确提示尚未配置。也可使用兼容变量 `OPENAI_BASE_URL`、`OPENAI_API_KEY`。

## 客户端安装

```powershell
# 本项目锁定 Node.js 22.22.2；新终端先切换 nvm 版本
nvm use 22.22.2
node --version

npm install
npm run install:all
```

根目录只安装工作区编排依赖，客户端和服务端依赖分别安装在各自目录。

## 开发与联调

```powershell
# 每次打开新终端，若 node --version 不是 v20+，先执行：
nvm use 22.22.2

# 只启动 MySQL 并准备复验镜像，服务端在本机开发
docker compose up --build -d mysql executor-image

# Electron 客户端
npm run dev:client

# Fastify 服务端
npm run dev:server

# 同时启动客户端和服务端
npm run dev:online
```

所有运行配置统一放在根目录 `.env`。本机运行服务端时默认通过 `MYSQL_HOST`、`MYSQL_PORT` 等变量连接数据库；如需使用完整连接串，可设置 `DATABASE_URL` 覆盖这些字段。

## 构建与发布

```powershell
# 检查并构建客户端、服务端
npm run build

# 生成安装包、便携包、服务端包和校验文件
npm run release
```

发布版本固定为 `1.0.0`，本机构建文件位于被 Git 忽略的 `release/`，应作为 GitHub Release 附件单独上传。发布详情见 [docs/release-1.0.0.md](docs/release-1.0.0.md)。Windows 安装包当前未签名，首次启动可能出现 SmartScreen 提示。

发布源码前运行：

```powershell
npm run check:public
git status --short --ignored
```

`check:public` 会扫描即将公开的文件，阻止常见密钥、私钥和 RFC 1918 内网地址进入仓库。

## 安全边界

普通学习代码在客户端临时目录中运行并设置超时，但不构成操作系统级沙箱。论剑、周赛、奖励任务和项目里程碑必须走服务端 Docker 受控执行，不能信任客户端自行上报的通过结果。真实数据库密码、JWT 密钥、模型密钥和部署地址只能保存在未提交的 `.env` 中；公开仓库只保留 `.env.example` 占位配置。
