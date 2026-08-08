# Windows 部署手册

## 客户端

双击 `Wanxiang-Wendao-1.0.0-Setup.exe` 安装，或解压 `Wanxiang-Wendao-1.0.0-Portable.zip` 后运行其中的可执行文件。客户端需要能访问服务端地址。

## 源码仓库后端

前置条件为 Docker Desktop。克隆源码后在项目根目录运行：

```powershell
Copy-Item .env.example .env
# 编辑 .env，至少更换两个 MySQL 密码和 JWT_SECRET
docker compose up --build -d
docker compose ps
```

Compose 会创建 MySQL、执行初始化 SQL、构建 Python 复验镜像并启动服务端。服务端的监听地址和端口由 `.env` 中的 `SERVER_BIND_ADDRESS`、`SERVER_HOST`、`SERVER_PORT` 控制。

## 独立服务端包

解压 `Wanxiang-Wendao-1.0.0-Server.zip` 后可使用已有 MySQL 运行：

```powershell
npm ci --omit=dev
Copy-Item .env.example .env
# 编辑 .env，填写 MySQL、JWT 和可选模型配置
npm start
```

Windows 防火墙需要允许配置的服务端端口；客户端填写 `http://<server-host>:<server-port>`。

## MySQL 初始化

使用管理员账号依次执行 `schema.sql` 和 `migrations/002_project_learning.sql` 至 `006_learning_interaction.sql`，再使用最小权限的 `wendao_app` 账号运行服务端。

## 模型配置

模型服务为可选项。需要模型能力时，在 `.env` 中填写 OpenAI 兼容接口：

```dotenv
LLM_BASE_URL=https://your-model-service.example/v1
LLM_API_KEY=replace-with-your-api-key
LLM_MODEL=replace-with-your-model-name
```

普通本机学习仍使用玩家选择的 Conda/Python 解释器。真实 `.env`、数据库密码、JWT 密钥、模型密钥和部署地址不得放入发布包。

## 验证

启动服务端后访问 `http://<server-host>:<server-port>/api/health`，应返回 `ok: true`、`version: 1.0.0`。然后启动客户端，注册账号并验证登录、场景同步和本机 Python 检测。
