# 自习室

数据库课程的个人学习助手原型。使用课程组织资料、对话、知识图谱与练习。首页可按学科筛选，内置数据库系统概论、高等数学和大学英语三个示例。也可以新建课程并填写自定义学科。桌宠名字从右栏设置，本地保留。

## 本地运行

在浏览器打开 [frontend/index.html](frontend/index.html)。本地模式支持 PPTX、DOCX、TXT、MD 文本检索，PDF 可打开原件。原件和学习记录保存在当前浏览器。知识图谱和练习使用示例课程的数据。

## 后端接入

前端请求集中在 [frontend/api.js](frontend/api.js)。通过 HTTP 服务访问页面，将 [frontend/index.html](frontend/index.html) 中的 `study-api-base` 设为后端地址，例如同源的 `/api/v1`。留空即使用离线模式。

### 上传资料

`POST /api/v1/materials`，请求为 `multipart/form-data`，包含 `projectId`、`materialId` 和 `file`。成功时返回以下 JSON。

```json
{
  "pageCount": 2,
  "chunks": [
    {"page": 2, "title": "极限", "text": "课件原文"}
  ]
}
```

`pageCount` 和片段的 `page` 可省略。数组顺序对应从 1 开始的 `chunkNo`，后端需沿用这套序号。每个文件最多 50 MiB。前端接受最多 200 个片段。服务端保存按用户与课程归属的原件及片段，对应 `teaching_material` 和 `material_chunk`。

### 提问

`POST /api/v1/answers`，接收以下 JSON。

```json
{
  "projectId": "calculus",
  "conversationId": "conversation-id",
  "messageId": "message-id",
  "question": "极限是什么？",
  "materialId": "material-id"
}
```

`materialId` 为 `null` 时在整个课程内检索。有值时限定在该资料。后端应校验用户、课程、对话和资料归属，并以 `messageId` 识别重试。成功时返回以下 JSON。

```json
{
  "body": "把注意力放在这一点附近的函数值 [1]。",
  "citations": [{"materialId": "material-id", "chunkNo": 1, "order": 1}],
  "pointId": "limit"
}
```

`pointId` 可省略，用于关联前端已有知识点。`[1]` 对应引用的 `order`。同一片段可以多次引用，各引用使用不同的 `order`。服务端对应 `chat_message`、`message_citation` 和 `message_knowledge_point`。浏览器传入的字符串标识由后端映射到数据库主键。

这两个接口的客户端可直接切换到 HTTP 服务。课程管理、图谱、复习计划和学习档案当前使用本地数据。数据库物理结构、索引、向量检索和冒烟脚本见 [step4](step4/README_FOR_AI.md)。
