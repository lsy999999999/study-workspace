# ClueDesk 后端

FastAPI 对接现有前端的连通性检查、资料上传和课程问答。资料原件保存在私有文件目录，片段、向量、对话及逐条原文引用写入 PostgreSQL。

同一服务现在同时提供两套前端：`/` 为保留的极简版，`/story/` 为学海航行。右上角可互相切换，共用本机学习记录和登录凭证；两套入口均自动设置同源 `/api/v1`，也可继续使用独立静态服务器及原有 API 地址覆盖设置。`/model-settings` 与 API 鉴权继续使用原来的路由。

当前课程探索榜与练习数据保存在浏览器，没有服务端排行榜或练习同步接口。故事版会明确显示本机记录，不将本地数据伪装成服务端统计。

## 启动

在仓库根目录执行。需要 Python 3.11+、已启用 pgvector 的 PostgreSQL 17 和 Ollama。

```bash
python3 -m venv backend/.venv
source backend/.venv/bin/activate
python -m pip install -r backend/requirements.txt

createdb -E UTF8 cluedesk
export CLUEDESK_DATABASE_URL=postgresql:///cluedesk
psql -X -v ON_ERROR_STOP=1 "$CLUEDESK_DATABASE_URL" \
  -f step4/01_schema.sql -f step4/02_indexes.sql -f step4/03_integrity_triggers.sql \
  -f step4/06_semantic_search.sql -f backend/01_browser_ids.sql \
  -f backend/02_embedding_trigger.sql -f backend/03_user_model.sql
```

上面的建表命令用于新库。已经运行旧版 ClueDesk 的数据库，只需应用 `backend/03_user_model.sql`。已经完成 Step 4、首次接入后端的数据库，按顺序执行三个 `backend/` SQL 文件。后端映射和模型设置存在独立的 `cluedesk` schema 中，课程设计的 21 张业务表继续沿用原有字段与主键。

启动 Ollama 后执行以下命令。Ollama 负责资料和问题的向量生成，每个账号的问答使用自己绑定的模型服务。

```bash
ollama pull qwen3-embedding:0.6b
export CLUEDESK_JWT_SECRET=$(python -c 'import secrets; print(secrets.token_urlsafe(48))')
export CLUEDESK_MODEL_KEY_ENCRYPTION_KEY=$(python -c 'from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())')
python -m backend.accounts create-user student student@example.test
python -m backend.accounts issue-token <用户ID>
python -m uvicorn backend.main:create_app --factory --host 127.0.0.1 --port 8000
```

为每个用户分别创建账号和签发 JWT。`issue-token` 的参数填写 `create-user` 打印的数字 ID，令牌有效期为 12 小时。上面的密钥生成命令仅在初次配置时运行。之后从部署环境安全加载原值，避免重启后旧 JWT 失效或无法解密已绑定的模型 Key。

## 用户绑定自己的 API

1. 打开 `http://127.0.0.1:8000/model-settings`，用自己的 ClueDesk Token 读取配置。
2. 选择模型服务的 API 地址，填写模型名和该服务签发的 API Key，点击「保存模型配置」。可在同一页更换或移除。Key 加密写入数据库，读取配置时只返回 API 地址和模型名。
3. 在原有 ClueDesk 的「个人空间」填写 API 基础地址 `http://127.0.0.1:8000/api/v1` 和同一个 ClueDesk Token。上传资料后发起提问，问答请求会使用该账号绑定的 Key 和模型。提问与相关原文片段会发给该账号选定的服务。

默认支持 DeepSeek、OpenAI 与通义千问的 OpenAI 兼容接口。管理员可以通过 `CLUEDESK_EXTRA_CHAT_URLS` 添加可信服务的 HTTPS 基础地址，以逗号分隔。多人使用时，把服务部署到团队可访问的 HTTPS 地址，并将上述本机地址换成部署域名。

单人本地演示可设置 `CLUEDESK_DEMO_USER_ID` 和 `CLUEDESK_CHAT_MODEL`，例如 `qwen2.5:1.5b`，先用 `ollama pull` 下载。演示模式共用一个本机账号与模型，仅应绑定本机回环地址。

另开终端，在仓库根目录运行 `python3 -m http.server 5500 --bind 127.0.0.1 --directory frontend`。打开 `http://127.0.0.1:5500`，进入「个人空间」，填写 `http://127.0.0.1:8000/api/v1` 及 JWT，点击「测试 API 连通性」，然后保存设置。上传一份带文本的资料并针对它提问，点击回答中的编号可查看原文。

| 可选变量 | 用途 |
| --- | --- |
| `CLUEDESK_FILE_ROOT` | 私有资料目录，默认 `backend/data`。请设在前端静态文件目录之外。 |
| `CLUEDESK_CORS_ORIGINS` | 允许的前端来源，以逗号分隔，默认允许 `http://127.0.0.1:5500` 与 `http://localhost:5500`。 |
| `CLUEDESK_OLLAMA_URL` | 嵌入服务地址，默认 `http://127.0.0.1:11434`。 |
| `CLUEDESK_CHAT_URL` | 本机演示模式的模型地址，默认 `http://127.0.0.1:11434/v1`。 |
| `CLUEDESK_CHAT_KEY` | 本机演示模式的可选 API Key，个人账号使用自己的配置。 |

## 接口行为

- `GET /api/v1/health` 检查令牌、数据库和迁移状态。模型在上传和提问时调用。
- `GET`、`PUT`、`DELETE /api/v1/model-settings` 供当前 JWT 账号查看、保存或移除自己的模型配置。保存字段为 `baseUrl`、`model`、`apiKey`。
- `POST /api/v1/materials` 支持有文本层的 PDF、PPTX、DOCX、UTF-8 或带 BOM 的 UTF-16 文本和 Markdown。单文件上限 50 MiB，每份最多 200 片段。PDF 与 PPTX 保留页码，纯图片资料需要先进行文字识别。相同课程内相同文件内容复用一份原件和向量。
- `POST /api/v1/answers` 按当前用户、课程和可选资料过滤，取余弦距离最近的 6 个资料片段。提问、回答与原文引用一起落库，重试同一个消息 ID 可读取已保存的答复。
- 课程和对话按前端传入的 ID 首次使用时建档。浏览器自带样例，以及切到远程模式前仅存在浏览器中的上传资料，需要上传到后端后才能用于远程检索。学习档案、知识图谱和复习训练仍走前端原有流程。

数据库与资料目录应共同备份。先在 `step4/STORAGE_DESIGN.md` 查看恢复方法。

## 验证

在独立测试库应用上述迁移后执行：

```bash
psql -X -v ON_ERROR_STOP=1 "$CLUEDESK_TEST_DATABASE_URL" \
  -f step4/05_smoke_test.sql -f step4/08_semantic_smoke_test.sql
python -m unittest backend.test_integration
```

集成测试使用真实 PostgreSQL 与 pgvector，模型 HTTP 响应使用固定测试数据。测试创建带唯一后缀的账号，并在结束时清理。
