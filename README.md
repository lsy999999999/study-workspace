# 自习室 · AI 个人学习助手

数据库系统概论大作业个人学习助手前端与第 4 步物理结构设计仓库。

前端采用极简黑白双主题（纯净白昼 / 极简暗黑）与类 Claude / ChatGPT 的三栏工作台布局，围绕多学科课程组织**个性化答疑、原文溯源、互动桌宠、交互式 SVG 知识图谱、项目/对话双层级学习档案、复习训练与故事化学习榜单**。

## 功能亮点

- **极简动态开屏与黑白双主题**：遵循 `ui-ux-pro-max` 设计规范，纯白 / 纯黑高对比度配色，支持顶部一键切换明暗模式与重播开屏动画。
- **可自定义名字的互动桌宠**：位于右下角的动态 SVG 学习伙伴（默认不预设名字，由用户随时自定义命名）；支持将 `PPTX / DOCX / PDF / TXT / MD` 直接拖放或上传给桌宠，即时解析切片并召唤 AI 围绕资料答疑。
- **清晰的学习线索与原文溯源**：回答支持结构化排版、内联可点击溯源角标 `[1] [2]`（兼容第 4 步允许同一片段按不同 `display_order` 重复引用的物理设计）、右栏「学习线索」纵向路径与交互式 SVG 知识图谱。
- **多学科课程与故事化榜单**：内置《数据库系统概论》《高等数学》《大学英语》三门跨学科示例，支持新建任意自定义学科课程；提供课程掌握榜、知识点征服榜、成长篇章与徽章墙。
- **完整对齐 21 张数据库表**：支持项目级 / 对话框级学习档案与知识图谱切换、关键词/时间/知识点历史检索（`⌘K` / `Ctrl+K`）、对话置顶/归档及带 `ON DELETE CASCADE` 二次确认的物理删除。

## 本地运行

- 直接在浏览器打开 [frontend/index.html](frontend/index.html)，或启动任意静态服务器：
  ```bash
  python3 -m http.server 8765 --directory frontend
  ```
- 离线 Mock 模式支持客户端真实解析 `PPTX / DOCX / TXT / MD` 文本切片（内置 `fflate` 解压）与 `PDF` 原件预览，上传原件与学习进度保存在当前浏览器（`IndexedDB` + `localStorage`）。

## 后端 API 接入

前端请求集中在 [frontend/api.js](frontend/api.js)。可通过修改 [frontend/index.html](frontend/index.html) 中的 `<meta name="study-api-base" content="">` 或在页面左下角「个人空间与 API 设置」中填入后端地址（例如 `/api/v1`）即时切换远程模式；留空即为离线 Mock 模式。

### 1. 上传并解析资料

`POST /api/v1/materials`，`multipart/form-data`，包含 `projectId`、`materialId`、`file`（单文件最大 50 MiB，支持 `pdf, pptx, docx, txt, md`）。成功返回：

```json
{
  "pageCount": 12,
  "chunks": [
    {"page": 8, "title": "第三范式与 BCNF", "text": "课件原文"}
  ]
}
```

`pageCount` 与 `page` 可省略，数组顺序对应从 1 开始的 `chunkNo`。服务端对应 `teaching_material` 与 `material_chunk`（含 `Qwen3-Embedding-0.6B` 1024 维向量）。

### 2. 发起提问与溯源

`POST /api/v1/answers`，请求 JSON：

```json
{
  "projectId": "db",
  "conversationId": "conversation-id",
  "messageId": "message-id",
  "question": "第三范式和 BCNF 有什么区别？",
  "materialId": "material-id"
}
```

`materialId` 为 `null` 时在全课程范围内检索，有值时限定在该资料内。成功返回：

```json
{
  "body": "3NF 允许非超键决定主属性，而 BCNF 要求所有非平凡依赖的决定因素都是超键 [1] [2]。",
  "citations": [
    {"materialId": "material-id", "chunkNo": 4, "order": 1},
    {"materialId": "material-id", "chunkNo": 4, "order": 2}
  ],
  "pointId": "norm",
  "followUps": ["分解成 BCNF 一定会丢失函数依赖吗？"]
}
```

服务端对应 `chat_message`、`message_citation` 和 `message_knowledge_point`。

## 数据库物理设计（第 4 步）

21 张表 DDL、索引、完整性触发器、pgvector 语义向量检索与冒烟测试脚本见 [step4/README_FOR_AI.md](step4/README_FOR_AI.md)。
