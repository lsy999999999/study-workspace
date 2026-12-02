# 第4步：设计决策记录（2026-11-23）

本文件区分**用户已确认的方向**、**为使SQL落地而选用的默认参数**与**仍待实际环境验证的限制**。先前问询清单已被本文件取代。

| 事项 | 用户回复 | 落地决策 | 变更位置 |
|---|---|---|---|
| 最终DBMS | “sql” | SQL是语言不是DBMS，因既有环境是PostgreSQL 17，沿用它生成DDL；如课程必须KingbaseES需移植 | 所有SQL及README |
| 文件存储 | “谁实现简单选谁” | 后端私有本地文件目录，数据库仅存相对键 | STORAGE_DESIGN.md |
| 上传限额/备份 | “随便吧，7天？” | 50MiB/文件，支持pdf/pptx/docx/txt/md；每日备份、保留7天，均为容易修改的默认配置 | STORAGE_DESIGN.md |
| 邮箱 | “需要填写邮箱” | `NOT NULL` + `UNIQUE`，后端应验证格式并执行邮箱验证（产品层） | 01_schema.sql |
| 重复引用 | “可以多次重复引用” | 同一消息对同一片段允许多次引用，`display_order`进入引用主键；一个消息内顺序仍唯一 | 01_schema.sql、05_smoke_test.sql |
| 删除策略 | “可以” | 支持明确授权的物理删除；业务归属下属数据ON DELETE CASCADE；删除会话时处理会话级档案/图谱；文件与备份单独治理 | 01_schema.sql、03_integrity_triggers.sql |
| 中文检索 | “语义级检索” | 使用嵌入模型生成向量并交给pgvector做余弦Top-K，不以LIKE/ILIKE冒充语义搜索 | 06/07/08_semantic*.sql |

## 保持原第3步不变的内容

- 21个逻辑关系及原始168个属性不删不合并，原来的其他组合主键、唯一键仍然适用。
- `profile_knowledge_assessment`每个`(profile_id, knowledge_point_id)`只存一条分析记录：用户只确认了“重复引用”，**没有明确要求多分析类型并存**，故保持旧方案。
- 档案/图谱对话范围仍采用单独关联表；跨项目和图谱边端点一致性由约束与触发器实现。

## 新增物理实现选择（不是原需求中的字段）

- 语义索引为两个原有表增加共4个派生字段：`chat_message.embedding`、`chat_message.embedding_model`、`material_chunk.embedding`、`material_chunk.embedding_model`。
- 向量维度已确定为1024；**嵌入模型选用Qwen3-Embedding-0.6B，部署方式为Ollama，模型ID为 `qwen3-embedding:0.6b`**。后端务必使用1024维输出，并将实际模型标识写入`embedding_model`。不同模型即使维度相同，也不应混合比较。
- HNSW是近似最近邻索引；少量数据或要求严格精确时用过滤后精确余弦排序。PostgreSQL必须先有pgvector扩展才能运行06。
- 文件存储配置应只写在环境变量和部署文档，数据库里不保存外部可访问URL。备份7天是**备份副本的保留期**，不意味着上传资料7天后删除。

## 明确安全边界

- ON DELETE CASCADE是数据库行为；业务上仍建议普通“删除”先归档，仅在用户主动确认不可逆删除时调用物理DELETE。
- “删除所有数据”在恢复和备份保留期内并不等于不可恢复地抹除备份；若未来涉及个人数据的彻底抹除，需要另做备份数据治理。
- `SHA-256`、`Argon2id`、上传MIME校验、文件内容消毒、数据库访问凭据、日志脱敏属于后端任务，不由SQL独立完成。
- 已完成静态检查，不得声称运行通过或真实性能已达标。
