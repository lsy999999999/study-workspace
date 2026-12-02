# 个人学习助手 · 第4步物理结构设计（已按用户7项决策更新）

## 0. 给下一位 AI / Codex 的强制说明

**第一步先读本文件，再读 `DESIGN_DECISIONS.md` 和 `schema_dictionary.json`。** 这是一套用于课程个人学习助手的 PostgreSQL 17+ SQL 设计交付，不是已完成部署的系统。

1. **不得擅自改变21张表的业务含义或重新发明E-R关系。** `SOURCES/步骤3_逻辑结构设计.txt` 是逻辑模式原始依据；`01_schema.sql` 是21表SQL唯一真源。原始168个字段都保留。用户新要求的语义检索在`06_semantic_search.sql`额外添加4个物理派生字段，总计172个字段，表数仍为21。
2. **已明确选用SQL作为实现语言，暂沿用PostgreSQL 17+作为DBMS。** SQL不是一种数据库产品。如果课程要求KingbaseES，应先移植 Identity、触发器、pgvector 扩展等，不能将本包原样宣称兼容。
3. **必须有邮箱**：`app_user.email VARCHAR(254) NOT NULL UNIQUE`。注册时的邮箱验证和密码哈希由后端承担。
4. **重复引用允许**：`message_citation`的主键为 `(message_id,material_id,chunk_no,display_order)`；仍有`UNIQUE(message_id,display_order)`。同一回答可以多次引用同一片段，但每次display_order不同。
5. **物理删除允许**：外键`ON DELETE CASCADE`，删除用户会删关联项目及历史，删除项目会删除其内容；删除对话框时`03_integrity_triggers.sql`先删除该对话框专属的学习档案、知识图谱，项目级档案/图谱不受影响。删除操作不可逆，应在服务端实施认证、二次确认、事务、文件清理与备份检查。
6. **演示阶段本地文件存储**：服务器私有目录，SQL只保存相对`storage_path`，不可由前端直接拼路径访问。
7. **上传/备份默认参数**：50 MiB/文件；文件类型 `pdf,pptx,docx,txt,md`；每日数据库+文件备份，保留7天。团队可以在配置中更改，但要同步部署与报告。旧`.ppt`可先转换为`.pptx`。
8. **语义检索**：首选`pgvector` + 嵌入模型生成向量。数据库保存`VECTOR(1024)`及`embedding_model`并通过HNSW余弦索引检索。**已选用Qwen3-Embedding-0.6B（Ollama模型标识 `qwen3-embedding:0.6b`），输出1024维；SQL不调用模型。** 语义SQL单独启用，依赖当前数据库服务器已安装`pgvector`，不能假装在所有PostgreSQL环境都能执行。
9. **多分析类型未拍板**：`profile_knowledge_assessment`仍沿用步骤3默认主键 `(profile_id,knowledge_point_id)`，一个知识点在一版档案内一条记录；若需要一个知识点多种分析类型，再把`analysis_type`加入主键。
10. **未连接用户数据库实测**：这套SQL已核对表字段与引用名称，不等同于实际PostgreSQL部署/性能验证。

## 1. 文件与执行顺序

| 文件 | 内容 | 执行建议 |
|---|---|---|
| `01_schema.sql` | 21表，原始168字段，主键、外键、CHECK/UNIQUE；级联删除和重复引用 | 必须 |
| `02_indexes.sql` | 常规业务组合B-tree索引 | 必须 |
| `03_integrity_triggers.sql` | 跨项目、父子消息、档案/图谱范围、删除对话框清理等 | 必须 |
| `04_optional_text_search.sql` | `pg_trgm`加速LIKE/ILIKE；并非语义搜索 | 仅需关键词包含检索时 |
| `05_smoke_test.sql` | 21表合法插入、跨项目违规、重复引用与级联删除测试，最后ROLLBACK | 在测试库执行 |
| `06_semantic_search.sql` | 启用pgvector、添加4个派生字段、HNSW索引、向量失效触发器 | 语义检索必须，但需要服务器装好扩展 |
| `07_semantic_query_examples.sql` | 真实用户权限过滤下，资料片段和消息的余弦距离Top-K查询模板 | 阅读/改造成后端参数查询；不要直接用psql执行，含$1占位符 |
| `08_semantic_smoke_test.sql` | 用合成向量验证语义索引/查询/正文更新清空旧向量，最后ROLLBACK | 完成06后在测试库执行 |
| `schema_dictionary.json` | 21表、172字段的双语数据字典；4个新增派生字段单独标记 | AI读取 |
| `schema_dictionary.csv` | 以上字段的表格式视图 | 人工查看 |
| `STORAGE_DESIGN.md` | 文件路径、上传、7天备份、物理删除的文件清理 | 阅读 |
| `DESIGN_DECISIONS.md` | 7项决定与未确定项 | 阅读 |
| `STEP4_PHYSICAL_DESIGN_REPORT.md` | 第4步报告文字底稿 | 阅读 |
| `generate_dictionary.py` | 从原第3步属性和SQL再生数据字典，额外并入06的4个物理字段 | 改DDL后重跑 |

## 2. 可复制执行命令（请在专用新数据库运行）

```bash
createdb -E UTF8 study_assistant
psql -X -v ON_ERROR_STOP=1 -d study_assistant -f 01_schema.sql
psql -X -v ON_ERROR_STOP=1 -d study_assistant -f 02_indexes.sql
psql -X -v ON_ERROR_STOP=1 -d study_assistant -f 03_integrity_triggers.sql
psql -X -v ON_ERROR_STOP=1 -d study_assistant -f 05_smoke_test.sql

# 仅当PostgreSQL服务器已安装pgvector时：
psql -X -v ON_ERROR_STOP=1 -d study_assistant -f 06_semantic_search.sql
psql -X -v ON_ERROR_STOP=1 -d study_assistant -f 08_semantic_smoke_test.sql
```

`04_optional_text_search.sql` 是额外的关键词索引，不影响语义检索的向量功能。`07_semantic_query_examples.sql`为预备语句模板（有$1参数），**不要**作为无参数迁移执行。

**重要**：所有SQL都针对新建空库；如果表已存在，不要自动用`DROP TABLE CASCADE`清库；先生成迁移脚本并在备份之后执行。所有文件的自动清理都不能通过数据库外键自动完成。

## 3. 插入、更新、删除注意事项

- `learning_profile.analysis_level='conversation'`：同一事务插入`learning_profile`和`profile_conversation_scope`后提交；`knowledge_graph`同理。项目级不要插限定记录。
- 图谱必须先有`knowledge_graph`与`graph_node`，再插`graph_edge`。
- 如果一条消息第1、2次引用相同片段，使用同一 `(message_id,material_id,chunk_no)`，但`display_order`分别为1和2。
- 消息/资料正文被修改后，语义向量将自动清空；后端需重新调用嵌入模型。更新正文与保存新embedding应分两条语句执行。
- 语义向量模型变更时，**不能混用不同embedding_model的向量**。要么全量重新生成并更新，要么执行专门的模型迁移；换维度需修改`06_semantic_search.sql`及索引结构。
- 物理删除必须按认证用户与项目归属过滤；前端只提交待删除资源ID，后端确认归属、授权、备份和文件删除清单。`ON DELETE CASCADE`只管数据库行；文件要异步补偿或后端清理，但不能在未确认事务提交前删除文件。
- `message_citation`中的`quoted_text`是否真在资料片段里、上传文件是否真实存在、内容是否安全，由服务端校验而不是主外键。

## 4. 验证状态和待办

- 已静态核对：**21张表、168个第3步原始字段、4个额外派生字段，总计172字段**；`ON DELETE`与索引列引用均已检查。
- **尚未在用户的PostgreSQL中实际运行**：安装pgvector、执行DDL/冒烟SQL、`EXPLAIN(ANALYZE,BUFFERS)`、定时备份和文件恢复实测。
- 已决定使用 `qwen3-embedding:0.6b` 和1024维；后端应使用同一模型对资料与查询生成向量，并将模型ID记录于 `embedding_model`。模型需在实际机器安装与验证，尚未连接、执行或测试。
