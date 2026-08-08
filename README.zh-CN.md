# 万象问道

[English](README.md) | 简体中文

> **给想把练习变成判断力的开发者，一个有故事的修炼世界。**

## 宏愿

大多数编程练习在测试变绿时就结束了，但真正的工程能力往往从那一刻才开始：你能解释数据吗？能为自己的选择辩护吗？能说清取舍吗？当一个“通过测试”的实现违背任务契约时，你能看出来吗？

《万象问道》想把这段空白变成一个可以走进去的世界。你以在职开发者的身份加入宗门，调查看似普通的案件，与记忆彼此矛盾的人物交谈，修复背后的 Python 数据流程。每一章都要求你同时面对三类证据：

- 世界呈现给你的线索；
- 代码真实执行出来的结果；
- 你能否用自己的话讲清楚判断依据。

第一季 **《灵脉账影》** 从外门灵材交易异常开始。酒馆账本上的一行重复记录只是第一道线索。接下来的五章里，你会检查 CSV 数据、处理缺失值和异常值、比较不同来源、选择合适的图表，并完成一次周赛审计挑战。这里要练的不是背 API，而是建立一种工程习惯：提出判断、核验证据、为结果负责。

![万象问道登录页](client/assets/images/%E7%99%BB%E5%BD%95%E9%A1%B5%E4%B8%BB%E8%A7%86%E8%A7%89.png)

## 你可以做什么

### 在一条会推进的剧情里调查

探索外门广场、归鹤酒馆、外门仓库、洞府工坊、藏经阁、宗门议事厅、论剑坪和周赛秘境。调查证据热点，与关键 NPC 对话，根据证词做出会影响关系的选择，证据完整后归档章节。

### 用真实案件学习 Python

在 Electron 工作区中使用 Monaco 编辑器和 Pyright 支持完成本地项目。第一季数据集是一份脱敏交易账本，包含重复记录、缺失值、异常金额和可疑标签。你需要运行入口函数、编写测试、创建检查点，并阅读执行结果。

### 证明的不只是“测试通过”

有奖励的里程碑通过服务端 Docker 受控执行和隐藏测试复验。测试通过后，服务端还可以调用 OpenAI 兼容模型，根据任务契约、数据流、副作用和边界条件审查实现。之后的费曼讲解会检查你能否把思路教给别人，而不只是复述代码。

### 用日常任务和周赛继续修炼

每日调查、对话、服务端复验和费曼讲解会提供可重复目标。论剑坪和周赛秘境提供共享的、以服务端为准的活动。客户端自行上报的结果不能单独获得权威奖励。

### 中英文运行

客户端界面、API 消息、Socket.IO 事件、剧情内容、NPC 对话提示词、导师提示词和模型反馈支持中文与英文。可以在客户端运行时切换语言，也可以向 HTTP API 发送 `Accept-Language: en-US`。

## 怎么玩

1. 注册或登录，进入外门。
2. 根据当前章节目标前往场景，至少调查两个证据热点。
3. 与相关 NPC 对话，决定如何处理互相矛盾的证词。
4. 前往洞府工坊，编辑 Python 项目、运行入口函数，并通过服务端里程碑复验。
5. 用自己的话提交讲解，阅读导师和评审反馈，然后提交章节结案。
6. 按顺序完成五日主线，也可以回看已归档章节、完成每日任务或参加周赛。

当前第一季是有引导的调查，不是完全开放的沙盒。推荐的节奏是：**观察 -> 实现 -> 复验 -> 讲解**。

## 系统架构

~~~mermaid
flowchart LR
    C[Electron + React + Phaser 客户端] -->|HTTP / Socket.IO| S[Fastify + Socket.IO 服务端]
    C --> P[本机 Python / Conda 工作区]
    S --> M[(MySQL)]
    S --> D[Docker 复验边界]
    S --> L[可选 OpenAI 兼容模型]
~~~

客户端负责交互世界、本地文件、编辑器和本地练习。服务端负责账号、剧情进度、学习记录、奖励、多人状态和权威复验。MySQL 持久化世界状态。可选模型提供导师提示、NPC 对话、代码逻辑审查和费曼反馈，但不会替代确定性的测试。

## 仓库结构

~~~text
wanxiang-wendao/
├─ client/                 Electron + React + Phaser 客户端
│  ├─ electron/            安全桥接、Python 检测与 IPC
│  ├─ src/                 界面、游戏世界、编辑器与语言支持
│  └─ assets/              场景、角色和应用图标
├─ server/                 Fastify + Socket.IO 服务端
│  ├─ src/                 API、数据库、执行器、进度与模型适配
│  ├─ content/             季节剧情、数据集与 Python 依赖
│  └─ migrations/          MySQL 增量迁移
├─ docs/                   架构、部署与发布说明
├─ scripts/                检查和发布打包脚本
├─ local-data/             本机练习，已被 Git 忽略
├─ compose.yaml            MySQL、服务端与执行器编排
└─ release/                本机构建产物，已被 Git 忽略
~~~

更细的说明见[客户端指南](client/README.zh-CN.md)、[服务端指南](server/README.zh-CN.md)、[架构说明](docs/architecture.md)和 [Windows 部署手册](docs/deployment-windows.md)。

## Docker 快速启动

### 环境要求

- Windows 10/11，Docker Desktop 已启动
- Node.js 22.22.2，通过 nvm 切换
- Python 3，用于本地练习，推荐 Conda
- Git

**不需要在本机安装 MySQL。** Compose 会创建 MySQL 8.4，并初始化表结构和迁移。

### 安装与配置

~~~powershell
git clone <your-repository-url>
Set-Location wanxiang-wendao

nvm use 22.22.2
Copy-Item .env.example .env
# 启动前编辑 .env：更换 MySQL 密码和 JWT_SECRET
npm install
npm run install:all
~~~

请保持 `.env` 不被 Git 跟踪。真实数据库密码、JWT 密钥、模型密钥和部署地址只放在这里；`.env.example` 只提供占位值。

### 启动后端

~~~powershell
docker compose up --build -d
docker compose ps
Invoke-WebRequest http://localhost:3000/api/health
~~~

默认本地映射为服务端 `localhost:3000`、MySQL `localhost:3307`。`executor-image` 完成复验镜像准备后以退出码 0 结束，这是正常现象。排查启动问题时可以运行 `docker compose logs -f server`。

### 启动客户端

~~~powershell
npm run dev:client
~~~

MySQL 可用后，也可以让客户端和服务端一起启动：

~~~powershell
npm run dev:online
~~~

连接远程服务端时，在 `.env` 中设置 `WENDAO_*` 客户端连接变量。客户端不会直接连接 MySQL。

## 配置说明

将 `.env.example` 复制为 `.env`，再根据环境修改。最重要的变量如下：

| 变量 | 用途 | 示例 |
| --- | --- | --- |
| `MYSQL_DATABASE` | 数据库名称 | `wanxiang_wendao` |
| `MYSQL_USER` / `MYSQL_PASSWORD` | 最小权限应用账号 | 本地生成 |
| `MYSQL_ROOT_PASSWORD` | MySQL 初始化账号 | 本地生成 |
| `JWT_SECRET` | 32 位以上随机会话密钥 | 本地生成 |
| `SERVER_PORT` | HTTP 与 Socket.IO 端口 | `3000` |
| `LLM_BASE_URL` | 可选 OpenAI 兼容接口 | `https://your-provider.example/v1` |
| `LLM_API_KEY` | 可选模型凭证 | 只放本地 `.env` |
| `LLM_MODEL` | 可选模型名称 | 由服务商决定 |
| `WENDAO_LOCAL_SERVER_HOST` | 客户端服务端地址 | `localhost` |
| `WENDAO_DEFAULT_SERVER_PORT` | 客户端服务端端口 | `3000` |

仍兼容 `OPENAI_BASE_URL` 和 `OPENAI_API_KEY`。未配置模型时，剧情和导师使用内置兜底；模型评审会提示不可用，不会自动判定通过。

## 本地开发

~~~powershell
nvm use 22.22.2
docker compose up --build -d mysql executor-image

# 分别在不同终端运行
npm run dev:server
npm run dev:client
~~~

常用检查：

~~~powershell
npm run typecheck
npm test
npm run build
npm run check:public
~~~

开发期间本机项目位于 `local-data/projects/`。启动练习前，在客户端选择 Conda 或系统 Python 解释器。

## 构建与发布

~~~powershell
npm run build
npm run release
~~~

发布脚本会在被 Git 忽略的 `release/` 中生成 Windows 安装包、便携包、独立服务端包和 SHA-256 校验文件。请将它们作为 GitHub Release 附件上传，不要提交到源码仓库。Windows 安装包当前未签名，首次启动可能出现 SmartScreen 提示。

发布源码前运行：

~~~powershell
npm run check:public
git diff --check
git status --short --ignored
~~~

`check:public` 会扫描常见密钥、私钥和内网地址；仍应人工复核，因为任何扫描器都无法理解所有部署场景。

## 安全边界

普通学习代码在客户端临时目录运行并设置超时，但这不是操作系统级沙箱。论剑、周赛、奖励任务和项目里程碑必须走服务端 Docker 受控执行。服务端是奖励、进度和分数的唯一权威。禁止提交 `.env`、真实 API Key、密码、JWT 密钥、私钥、生产域名和内网 IP。

本仓库目前**尚未声明开源许可证**。在接受外部贡献或再分发项目之前，请先补充许可证。

## 许可证

当前未声明许可证。在添加许可证之前，所有权利归版权持有人所有。
