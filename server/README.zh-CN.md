# 万象问道服务端

[English](README.md) | [简体中文](README.zh-CN.md)

服务端是共享世界的权威层，负责账号、玩家资料、在线状态、聊天、剧情、学习进度、项目运行记录、论剑和周赛。

## 目录

- `src/index.ts`：Fastify API、Socket.IO 世界同步和认证入口
- `src/database.ts`：MySQL 持久化边界
- `src/content.ts`：剧情和版本化数据集加载
- `src/executor.ts`：受控 Python/Docker 执行
- `src/llm.ts`：OpenAI 兼容 NPC 演出和导师提示
- `content/season-001/`：第一季剧情、数据集和 Python 依赖
- `migrations/`：需要管理员执行的增量表结构

## 开发与运行

从项目根目录运行：

```powershell
Copy-Item .env.example .env
# 编辑根目录 .env
npm run dev:server
npm run build:server
npm run start:server
```

独立部署服务端包时：

```powershell
npm ci --omit=dev
Copy-Item .env.example .env
npm start
```

服务监听地址和端口由根目录 `.env` 中的 `SERVER_HOST`、`SERVER_PORT` 配置。客户端连接远程服务时填写 `http://<server-host>:<server-port>`。

## 数据库初始化

使用管理员账号按顺序执行：

1. `schema.sql`
2. `migrations/002_project_learning.sql`
3. `migrations/003_story_season.sql`
4. `migrations/004_learning_progress.sql`
5. `migrations/005_authoritative_progression.sql`
6. `migrations/006_learning_interaction.sql`

运行账号只需要业务表读写权限。项目只使用根目录 `.env`；可通过 `MYSQL_HOST`、`MYSQL_PORT`、`MYSQL_DATABASE`、`MYSQL_USER`、`MYSQL_PASSWORD` 生成连接，也可用 `DATABASE_URL` 覆盖。真实密钥和部署地址不得进入发布包。

## Docker 一键启动

```powershell
Copy-Item .env.example .env
# 编辑 .env 后执行
docker compose up --build -d
```

Compose 会创建 MySQL、执行全部初始化迁移、构建复验镜像并启动服务端。代码正确性的确定性边界仍由 Docker 隐藏复验负责；复验通过后，模型继续按任务契约审查实现逻辑，再进行费曼讲解语义评审。代码审查和讲解点评均通过 SSE 流式返回，模型不可用时不会自动判定通过。
