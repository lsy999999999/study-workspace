<div align="center">

<img src="frontend/assets/icon.png" alt="ClueDesk Mascot" width="84" />

# ClueDesk

**把零散的课件、提问与知识点，连成一张会陪你成长的线索书桌。**

*AI Study Workspace · 数据库系统概论大作业（全流程设计 + 可运行前端原型）*

[![Theme](https://img.shields.io/badge/Theme-Pure%20Light%20%26%20Dark-111114?style=flat-square)](frontend/styles.css)
[![Zero Build](https://img.shields.io/badge/Frontend-Zero--Build%20Vanilla%20JS-2563EB?style=flat-square)](frontend/index.html)
[![Database](https://img.shields.io/badge/PostgreSQL%2017-21%20Tables%20%2B%20pgvector-047857?style=flat-square)](step4/README_FOR_AI.md)
[![Embedding](https://img.shields.io/badge/Embedding-Qwen3--Embedding--0.6B%20(1024d)-D96B38?style=flat-square)](step4/06_semantic_search.sql)

</div>

---

## 为什么做 ClueDesk？

平时用原生大模型学习，常常聊完就忘：**PPT 在文件夹里、聊天记录散在十几个窗口里、薄弱知识点全靠凭感觉复习**。

**ClueDesk** 把「大模型答疑」和「数据库关系管理」串成了一个有故事感的学习空间：

> 上传 PPT、Word 或 PDF 后，系统解析资料并调用模型分类。围绕资料提问可以点击引用回看原文，也可以从课程或对话生成学习档案、复习计划和知识图谱。

---

## 核心体验一览

| 模块 | 你可以这样玩 | 对应数据库核心表 |
| --- | --- | --- |
| **极简黑白双主题 + 开屏动画** | 纯白 / 纯黑高对比度（零花哨底色），顶部一键切换明暗，支持重播开屏动画用于答辩演示 | — |
| **可自定义名字的互动桌宠** | 默认不设名字，点击即可给它取名；拖入任意课件立刻解析并弹出召唤气泡，答对题还会撒花欢呼 | `teaching_material` · `material_chunk` |
| **多学科课程空间** | 内置《数据库系统概论》《高等数学》《大学英语》，支持新建任意自定义学科并自动抽取资料线索 | `study_project` · `knowledge_point` |
| **AI 答疑与原文溯源** | 模型生成完整答复后返回，界面逐字呈现并显示可点击的 `[1] [2]` 引用 | `conversation` · `chat_message` · `message_citation` |
| **资料分类与自定义标签** | 上传后自动分类，可手动修正。给资料加多个标签，并在当前课程或全部课程按标签检索 | `teaching_material` · `cluedesk.material_tag` |
| **交互式 SVG 知识图谱** | 支持「项目级 / 对话框级」切换，可视化展示知识点前后依赖边、掌握状态与一键追问/练题 | `knowledge_graph` · `graph_node` · `graph_edge` |
| **学习档案与薄弱点训练** | 生成版本化档案和分日复习任务，练习题由后端判分并保存结果 | `learning_profile` · `review_plan` · `answer_attempt` |
| **课程探索榜** | 按已保存的知识点评估和答题结果汇总个人课程探索度 | `knowledge_point` · `profile_knowledge_assessment` · `answer_attempt` |
| **历史问答检索** | 按关键词、日期和已标注知识点检索已保存的问答 | `conversation` · `chat_message` · `message_knowledge_point` |

---

## 系统全景架构

```mermaid
flowchart LR
  User["学生用户"] -->|"拖入 PPT / 提问 / 刷题"| UI["ClueDesk 前端 (frontend/)"]
  UI -.->|"离线 Mock 模式"| Local["浏览器 fflate 解析 + IndexedDB / localStorage"]
  UI -->|"配置 API Base URL"| API["业务后端 REST API (/api/v1)"]
  API --> DB["PostgreSQL 17 (21张表 + 触发器 + pgvector)"]
  API --> Emb["Ollama · qwen3-embedding:0.6b (1024维)"]
  API --> LLM["大语言模型 (答疑 / 归纳 / 出题)"]
```

---

## 启动完整演示

第一次先安装 Python 3.11 或更新版本、Docker Desktop 和 Ollama，并打开 Docker Desktop 和 Ollama。之后在项目文件夹中打开终端，运行：

```bash
python3 -m backend.start
```

Windows 用 `py -3 -m backend.start`。第一次会安装项目依赖、创建本地数据库并下载模型。终端显示 `Uvicorn running` 后，保留终端窗口，在浏览器打开 `http://127.0.0.1:8000/`。这一条命令同时启动后台和网页，演示模式可直接使用。按 `Ctrl+C` 停止服务。

本机已安装并登录 Codex CLI 时，可用 `python3 -m backend.start --ai codex` 将学习问答交给 Codex。仍需打开 Ollama 进行资料向量生成。

航海版可直接打开 `http://127.0.0.1:8000/story/?appearance=story`。个人 Token 和模型 Key 的启动方式见 [后端说明](backend/README.md)。

## 启动离线页面

不需要 `npm install`，零构建直接启动：

```bash
# 方式 1：本地起一个静态服务器（推荐）
python3 -m http.server 8765 --directory frontend
# 然后浏览器打开 http://127.0.0.1:8765/

# 方式 2：直接双击或用浏览器打开
open frontend/index.html
```

> **离线就能真实解析你的课件！** 内置 `fflate` 客户端解压引擎，直接把电脑里的 `.pptx` / `.docx` / `.txt` / `.md` 拖给右下角小伙伴，即可体验全文切片检索与原页溯源。

---

## 后端 API 接入指南（给写后端的队友）

### 两种学习界面（2026-12-07）

右上角可选择 **极简版**（原有 ClueDesk）或 **学海航行**（故事型个性化界面）。切换带海浪与淡入过渡，并记住偏好；系统设置为减少动态效果时会直接切换。原有黑白主题继续保留。

两套界面共用课程、对话、资料、练习记录、IndexedDB 原件和 API 配置。切换时保留当前课程、对话位置及尚未发送的草稿。资料解析或答复进行中会提示等待完成，以保留正在处理的结果。

- `frontend/`：原有极简界面。
- `frontend/story/`：从交付的“学海航行”接入的界面，保留海图、手写字体、背景与小船长。
- `frontend/appearance*.js`、`appearance.css`：共用的风格选择与过渡。
- `frontend/api.js`、`demo.js`、`materials.js`、`progress.js`：共用接口、知识点模型、资料解析和掌握度计算。

按上面的静态服务器方式启动即可预览两套界面；打开 `http://127.0.0.1:8765/?appearance=minimal` 或 `http://127.0.0.1:8765/story/?appearance=story` 可直接指定风格。朋友交付的原始目录与 ZIP 保持原样。

启动 FastAPI 后，也可以直接打开 `http://127.0.0.1:8000/`，两套页面均会自动使用同源 `/api/v1`。在极简版“个人空间”或故事版“我的船舱”填写账号 Token。故事版的船舱中也提供连接测试和个人模型设置入口。

配置后端后，可在资料库打开「标签与分类」，在学习档案、图谱和复习页面打开相应的数据库记录。故事版的课程探索榜会读取 PostgreSQL 统计，极简版可在课程总览打开「数据库探索榜」。原有浏览器练习和示例数据保留在离线流程。已有数据库需要应用 [学习流程迁移](backend/04_study_workflows.sql)。

验证：`python -m unittest backend.test_workspace -v` 检查两套入口及接口鉴权；原有后端集成测试需要 `CLUEDESK_TEST_DATABASE_URL` 指向已迁移的测试库。浏览器回归位于 `tests/appearance-browser.cjs` 与 `tests/appearance-api-browser.cjs`（需要 Playwright 和 Chrome）；后者应对独立测试服务运行，用 `CLUE_TEST_TOKEN_FILE` 提供测试账号凭证文件。

前端所有网络请求集中在 [frontend/api.js](frontend/api.js)，支持两种无缝切换方式：
1. **代码配置**：修改 [frontend/index.html](frontend/index.html) 的 `<meta name="study-api-base" content="/api/v1">`
2. **界面免改代码联调**：点击左下角「个人空间」→ 填入后端地址（如 `http://localhost:8000/api/v1`）与可选 JWT Token → 点击 **「测试 API 连通性」** 一键测通！

### 1. 连通性检查（可选但推荐）

`GET /api/v1/health` → 返回 HTTP `200`（如 `{"status": "ok"}`）。

### 2. 上传并解析资料

`POST /api/v1/materials`（`multipart/form-data`，包含 `projectId`、`materialId`、`file`，单文件上限 50 MiB）

```json
{
  "pageCount": 12,
  "chunks": [
    { "page": 8, "title": "第三范式与 BCNF", "text": "对每个非平凡函数依赖 X → A..." }
  ]
}
```

### 3. 发起提问与原文溯源

`POST /api/v1/answers`（`application/json`）

```json
// Request
{
  "projectId": "db",
  "conversationId": "conv-001",
  "messageId": "msg-001",
  "question": "第三范式和 BCNF 有什么区别？",
  "materialId": null
}

// Response
{
  "body": "3NF 允许非超键决定主属性，而 BCNF 要求所有非平凡依赖的决定因素都是超键 [1] [2]。",
  "citations": [
    { "materialId": "sample-slides", "chunkNo": 4, "order": 1 },
    { "materialId": "sample-slides", "chunkNo": 4, "order": 2 }
  ],
  "pointId": "norm",
  "followUps": ["分解成 BCNF 一定会丢失函数依赖吗？"]
}
```

> 同一片段允许以不同 `order` 重复引用，严格对应第 4 步 `message_citation` 组合主键 `(message_id, material_id, chunk_no, display_order)`。

---

## 仓库目录结构

```text
.
├── frontend/                  # ClueDesk 零构建前端原型（支持离线 Mock 与后端 API 无缝切换）
│   ├── index.html             # 入口页面 + 极简动态开屏
│   ├── styles.css             # 纯白 / 纯黑双主题设计系统（ui-ux-pro-max）
│   ├── app.js                 # 核心工作台、SVG 知识图谱、学习档案、复习训练、榜单与设置
│   ├── pet.js                 # 互动桌宠 SVG 动画与拖放召唤引擎
│   ├── api.js                 # REST API 适配层（含连通性测试与可选 Bearer Token）
│   ├── materials.js           # 客户端 PPTX / DOCX / TXT / MD 解析切片器
│   └── demo.js                # 多学科示例数据、故事篇章与 21 表映射
├── step4/                     # 第 4 步物理结构设计（PostgreSQL 17 + pgvector 完整脚本与报告）
├── 步骤1_需求分析.docx
├── 步骤2_概念结构设计.docx
├── 步骤2_个人学习助手_全部ER图.drawio
└── 步骤3_逻辑结构设计.docx
```

数据库物理设计、索引策略、触发器与冒烟测试请见 [step4/README_FOR_AI.md](step4/README_FOR_AI.md)。
