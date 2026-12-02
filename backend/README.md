# ClueDesk 后端

FastAPI 对接现有前端的连通性检查、资料上传和课程问答。资料原件保存在私有文件目录，片段、向量、对话及逐条原文引用写入 PostgreSQL。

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
  -f backend/02_embedding_trigger.sql
```

上面的建表命令用于新库。已执行过前四个 Step 4 脚本的库只需执行 `backend/01_browser_ids.sql` 与 `backend/02_embedding_trigger.sql`。后端映射保存在独立的 `cluedesk` schema 中，课程设计的 21 张业务表继续沿用原有字段与主键。第二个后端迁移修复了资料片段更新时的向量失效触发器。

启动 Ollama 后执行以下命令。默认问答也走本机 Ollama 的 OpenAI 兼容接口。

```bash
ollama pull qwen3-embedding:0.6b
ollama pull qwen2.5:1.5b
export CLUEDESK_CHAT_MODEL=qwen2.5:1.5b

export CLUEDESK_JWT_SECRET=$(python -c 'import secrets; print(secrets.token_urlsafe(48))')
python -m backend.accounts create-user student student@example.test
python -m backend.accounts issue-token <用户ID>
python -m uvicorn backend.main:create_app --factory --host 127.0.0.1 --port 8000
```

用 `create-user` 打印的数字替换命令里的 `<用户ID>`，并将生成的 JWT 填进前端。令牌有效期为 12 小时。每次重新生成 `CLUEDESK_JWT_SECRET` 会使旧令牌失效。单人本地演示可改用 `export CLUEDESK_DEMO_USER_ID=<用户ID>`，此模式下所有请求共用该账号，仅应绑定本机回环地址。

另开终端，在仓库根目录运行 `python3 -m http.server 5500 --bind 127.0.0.1 --directory frontend`。打开 `http://127.0.0.1:5500`，进入「个人空间」，填写 `http://127.0.0.1:8000/api/v1` 及 JWT，点击「测试 API 连通性」，然后保存设置。上传一份带文本的资料并针对它提问，点击回答中的编号可查看原文。

| 可选变量 | 用途 |
| --- | --- |
| `CLUEDESK_FILE_ROOT` | 私有资料目录，默认 `backend/data`。请设在前端静态文件目录之外。 |
| `CLUEDESK_CORS_ORIGINS` | 允许的前端来源，以逗号分隔，默认允许 `http://127.0.0.1:5500` 与 `http://localhost:5500`。 |
| `CLUEDESK_OLLAMA_URL` | 嵌入服务地址，默认 `http://127.0.0.1:11434`。 |
| `CLUEDESK_CHAT_URL` | 问答服务的 OpenAI 兼容地址，例如 `https://api.deepseek.com/v1`。默认 `http://127.0.0.1:11434/v1`。 |
| `CLUEDESK_CHAT_KEY` | 问答服务的 API Key。使用第三方服务时，在服务端配置，提问及选中的原文片段会发送给该服务。 |

## 接口行为

- `GET /api/v1/health` 检查令牌、数据库和迁移状态。模型在上传和提问时调用。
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
