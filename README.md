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

> **把你的 PPT / Word / PDF 往右下角桌宠身上一丢 → 它立刻帮你读完切片并召唤 AI → 回答自带可点击的 `[1] [2]` 原页溯源 → 自动把概念串进 SVG 知识图谱、更新学习档案掌握度，并点亮你的成长篇章与学习榜单。**

---

## 核心体验一览

| 模块 | 你可以这样玩 | 对应数据库核心表 |
| --- | --- | --- |
| **极简黑白双主题 + 开屏动画** | 纯白 / 纯黑高对比度（零花哨底色），顶部一键切换明暗，支持重播开屏动画用于答辩演示 | — |
| **可自定义名字的互动桌宠** | 默认不设名字，点击即可给它取名；拖入任意课件立刻解析并弹出召唤气泡，答对题还会撒花欢呼 | `teaching_material` · `material_chunk` |
| **多学科课程空间** | 内置《数据库系统概论》《高等数学》《大学英语》，支持新建任意自定义学科并自动抽取资料线索 | `study_project` · `knowledge_point` |
| **AI 答疑与原文溯源** | 流式输出 + Markdown 排版 + 内联 `[1] [2]` 角标（支持同片段多次重复引用），点击直达对应幻灯片 | `conversation` · `chat_message` · `message_citation` |
| **交互式 SVG 知识图谱** | 支持「项目级 / 对话框级」切换，可视化展示知识点前后依赖边、掌握状态与一键追问/练题 | `knowledge_graph` · `graph_node` · `graph_edge` |
| **学习档案与薄弱点训练** | 自动诊断擅长与薄弱摘要、生成版本化快照，按薄弱度排序生成每日复习任务并支持交互式判分 | `learning_profile` · `review_plan` · `practice_attempt` |
| **故事化学习榜单与徽章墙** | 全学科课程榜、知识点征服榜、4 段成长冒险篇章 XP 与 6 枚互动解锁徽章 | 跨表聚合统计视图 |
| **历史问答检索 & 安全删除** | `⌘K` / `Ctrl+K` 按关键词、时间、知识点秒搜历史对话；提供置顶/归档及带 `ON DELETE CASCADE` 二次确认删除 | `conversation` · `03_integrity_triggers.sql` |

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

## 3 秒钟跑起来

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
