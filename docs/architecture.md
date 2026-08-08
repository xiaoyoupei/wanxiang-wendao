# 1.0.0 架构说明

## 系统边界

```text
client/ Electron 客户端
  ├─ React HUD、任务、知识星图和面板
  ├─ Phaser 场景、角色、移动和交互
  └─ 本机 Python：个人练习与项目工作区
          │ HTTP / Socket.IO
          ▼
server/ Fastify + Socket.IO 服务端
  ├─ JWT 账号和玩家资料
  ├─ MySQL 世界、剧情、学习进度和排行榜
  ├─ LLM 适配：NPC 对话、导师提示、代码逻辑审查和费曼讲解评审
  └─ Docker 受控执行：论剑、周赛和项目隐藏复验
```

客户端和服务端拥有各自的 `package.json`、依赖锁和 TypeScript 构建配置，可以独立开发和部署。根目录 `package.json` 只负责统一编排，不承载业务依赖。

## 客户端模块

- `client/src/OnlineApp.tsx`：登录、HUD、任务和功能面板编排
- `client/src/game/GameWorld.tsx`：八场景 Phaser 世界、碰撞和自动靠近
- `client/src/GuidedWorkspace.tsx`：项目卷宗、自动保存、检查点和测试
- `client/src/pythonLanguage.ts`：Monaco 与 Pyright 语言服务器桥接
- `client/electron/`：窗口、本机 Python、项目文件和安全 IPC
- `client/assets/`：运行时场景、角色和应用图标

## 服务端模块

- `server/src/index.ts`：HTTP 与 Socket.IO 协议入口
- `server/src/database.ts`：MySQL 查询与事务
- `server/src/content.ts`：剧情、数据集与依赖清单
- `server/src/executor.ts`：Docker 复验边界
- `server/src/llm.ts`：模型服务适配
- `server/src/progression.ts`：章节目标和里程碑规则

客户端可缓存会话和界面状态，但学习进度、剧情、奖励和排行以服务端为准。普通本机练习不授予权威奖励；奖励任务必须经过服务端复验。

代码里程碑首先通过 Docker 隐藏测试，模型不能改变代码复验结果。隐藏测试通过后，模型会结合当前里程碑契约审查业务逻辑、数据流、副作用和关键边界；审查结果以独立的 `code-review:` 里程碑状态持久化在现有权威进度表中，不需要新增数据库表。代码审查通过后，费曼讲解再由模型按语义判断是否已经讲清楚，不要求固定关键词或固定结构。两类点评均通过 SSE 流式返回，只有模型给出完整且可解析的最终结论后，服务端才记录对应状态。

AI 导师默认只接收当前任务函数的最小片段。用户在 Monaco 中框选代码时，客户端会将选区和行号作为显式引用附加到导师输入区，并以该选区替代默认函数上下文。

## 对接约定

- HTTP API 默认基地址：`http://<server>:3000/api`
- 实时协议：同一地址上的 Socket.IO
- 鉴权：登录后使用 `Authorization: Bearer <JWT>`
- 健康检查：`GET /api/health`，版本为 `1.0.0`
- 兼容下限：客户端与服务端均以 `1.0.0` 为最低版本
- 数据库和模型密钥仅存在服务端，不下发客户端
