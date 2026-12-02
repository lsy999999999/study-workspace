# 第4步：本地文件存储、7天备份与恢复设计

## 1. 设计取舍

对于课程演示，采用**最简单的私有本地目录**，不引入MinIO/OSS。数据库21表仍在PostgreSQL中：`teaching_material`保存文件元数据、`material_chunk`保存文本片段、`message_citation`保存带顺序的引用；文件实际字节由后端写入私有目录。

| 内容 | 保存位置 | 访问原则 |
|---|---|---|
| 用户、消息、档案、训练、图谱、引用 | PostgreSQL | API按登录用户校验归属后查询 |
| PDF/PPTX/DOCX/TXT/MD原文件 | 本地私有目录 | 不放在Web静态目录，不能直接暴露文件路径 |
| 文件键/哈希/格式/字节数 | `teaching_material` | `storage_path`存规范化相对键 |
| 文本片段及向量（运行06后） | `material_chunk` | 按项目、资料、页码关联；向量由模型产生 |
| 每日数据库+文件备份 | 独立私有备份目录 | 7天保留，恢复后核对哈希 |

## 2. 统一配置样例（按实际部署目录替换）

```dotenv
STUDY_ASSISTANT_FILE_ROOT=/absolute/private/study-assistant/uploads
STUDY_ASSISTANT_BACKUP_ROOT=/absolute/private/study-assistant/backups
STUDY_ASSISTANT_MAX_UPLOAD_BYTES=52428800
STUDY_ASSISTANT_ALLOWED_FILE_EXTENSIONS=pdf,pptx,docx,txt,md
STUDY_ASSISTANT_BACKUP_RETENTION_DAYS=7
STUDY_ASSISTANT_BACKUP_FREQUENCY=daily
```

以上默认参数由本次设计提出、可在后端环境配置调整。**备份7天与文件上传保留期完全不同。** 当前默认不自动过期删除正常上传文件。旧版`.ppt`建议先转换为`.pptx`，不承诺所有格式解析器立即可用。

## 3. 路径与上传

建议键：`materials/<project_id>/<sha256前2字节十六进制>/<完整sha256>.<ext>`。

后端应执行如下流程：验证用户对项目的写权限 → 校验文件实际MIME与扩展名、大小（默认50MiB）→ 上传私有临时文件 → 计算SHA-256 → 移动至受控目录 → 在数据库事务中插入`teaching_material` → 异步解析成`material_chunk` → 将解析状态更新为completed/failed → 对片段生成向量并保存模型标识。

不能使用客户端给的文件名直接拼磁盘路径，也不能把`storage_path`直接作为可公开访问的URL。文件下载必须先经后端认证授权并验证路径归一化不会越界。

## 4. 重复引用与文件存在性

`message_citation`一个回答可以多次引用同一 `(material_id,chunk_no)`，每次具有不同的`display_order`；后端展示时`ORDER BY display_order`。资料原文字节和引用文本一致性仍要后端核对，SQL外键只保证片段记录存在。

## 5. 删除与补偿机制

- 项目/用户被明确要求永久删除时，SQL外键按`ON DELETE CASCADE`清理关联记录；对话框删除会连带清理该会话范围的档案、图谱。
- **数据库级联不能自动删除文件系统中的PPT/PDF**。服务端应该先取得待删资料的`storage_path`清单，在数据库事务成功提交后删除实际文件；失败则记录待重试的清理任务。不能在事务提交前先删文件。
- 即使启用了级联删除，应用应二次确认，并在SQL层使用`WHERE`精确定位所有者；切勿执行裸`DELETE FROM app_user;`。
- 备份中的旧文件可能仍保留至7天到期；用户界面应清楚说明，不能虚称立即永久抹除全部备份。

## 6. 每日备份与7天保留

推荐以**同一批次**备份数据库与所有被数据库元数据引用的文件：

```bash
# 仅说明备份命令；实际运行前确认PG认证、访问权限与目标目录存在。
pg_dump -Fc -d study_assistant -f /private/backups/2026-11-23/study_assistant.dump
# 上传文件目录应另行完整归档，例如tar或rsync，并保存校验清单。
```

- 调度：每日一次，保留最近7天内的成功备份批次；只在确认当天备份成功后执行过期备份清理。
- 每批包括`pg_dump`产物、上传文件归档、SHA-256清单、备份时间与运行结果。
- 数据库和文件库的快照时间要尽可能一致。课程演示中可暂停写入/使用一致性维护窗口备份，避免文件和数据不同步。
- 定期在**独立的测试环境**恢复：还原DB → 还原文件 → 校验`storage_path`/SHA-256 → 抽查引用页码、聊天历史、语义向量查询。
- 上述是待实施备份策略，**当前并未在你的电脑上实际创建任何定时任务**。

## 7. 语义检索与实际检索链路

后端从消息/资料片段提取文本→通过Ollama调用 `qwen3-embedding:0.6b` 生成1024维向量→`UPDATE material_chunk SET embedding=:v::vector(1024), embedding_model=:model`（以参数化语句实现）→用户输入查询后由同一模型生成查询向量→在SQL中按项目/用户权限过滤并按余弦距离Top-K返回结果→将来源片段提供给大模型回答。

注意：pgvector只负责存储与相似度计算，不负责自然语言语义理解或调用模型。`07_semantic_query_examples.sql`为SQL模板，需在后端绑定真正的向量参数。若以后换成非1024维向量模型，需要迁移字段和HNSW索引。
