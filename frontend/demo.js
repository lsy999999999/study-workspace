'use strict';

const Demo = (() => {
  const dbPoints = [
    {
      id: 'fd',
      name: '函数依赖',
      subtitle: '判断一个属性集能唯一决定哪些属性',
      chapter: '第 4 章 · 4.1',
      level: 86,
      page: 4,
      icon: 'link',
      tone: 'cobalt',
      explanation: '在关系模式 R 中，如果任意两行在属性集 X 上的取值相同，它们在属性集 Y 上的取值也必须相同，则称 Y 函数依赖于 X，写作 **X → Y**。例如学号可以唯一决定姓名，但姓名通常无法决定学号。',
      followUps: ['如何求属性集 X 的闭包 X⁺？', '平凡函数依赖和非平凡函数依赖有什么区别？'],
      question: '学生表中，同一个学号只对应唯一一个姓名。下列哪条函数依赖一定成立？',
      options: ['姓名 → 学号', '学号 → 姓名', '姓名 → 院系'],
      correct: 1,
      feedback: '学号相同的元组姓名必然相同，满足定义，因此「学号 → 姓名」成立。',
    },
    {
      id: 'key',
      name: '候选键与属性闭包',
      subtitle: '找出能唯一标识元组的最小属性集',
      chapter: '第 4 章 · 4.2',
      level: 68,
      page: 6,
      icon: 'target',
      tone: 'amber',
      explanation: '候选键是能唯一标识元组的**最小属性集**。判定分两步：先用函数依赖计算属性闭包 X⁺，检查是否包含全部属性（验证超键）；再逐个移除属性验证真子集不再是超键（验证最小性）。',
      followUps: ['超键、候选键和主键三者怎么区分？', '如何从主属性继续判断第三范式？'],
      question: '若属性 A 的闭包是全部属性，而 AB 的闭包也是全部属性，AB 是候选键吗？',
      options: ['是，因为闭包覆盖全部属性', '不是，因为 A 已经足够，AB 只是超键', '只有 B 是主属性时才是'],
      correct: 1,
      feedback: 'AB 虽然可以标识整行，但去掉 B 后 A 仍能推出全部属性，不满足最小性，因此 AB 只是超键。',
    },
    {
      id: 'norm',
      name: '关系规范化（3NF / BCNF）',
      subtitle: '用模式分解消除冗余与更新异常',
      chapter: '第 4 章 · 4.3',
      level: 42,
      page: 8,
      icon: 'network',
      tone: 'coral',
      explanation: '规范化依据函数依赖对关系模式进行分解，消除数据冗余与插入/删除/修改异常。**3NF** 对每个非平凡依赖 X → A 要求 X 是超键或 A 是主属性；**BCNF** 更严格，要求每个非平凡依赖的决定因素 X 都必须是超键。',
      followUps: ['分解成 BCNF 一定会丢失函数依赖吗？', '给我举一个满足 3NF 但不满足 BCNF 的例子'],
      question: '下列哪种情形可能满足 3NF，但不满足 BCNF？',
      options: ['决定因素 X 是超键', '决定因素 X 不是超键，但右侧 A 是主属性', '决定因素 X 不是超键，且右侧 A 是非主属性'],
      correct: 1,
      feedback: '3NF 允许右侧为主属性时决定因素不是超键，而 BCNF 对所有非平凡依赖都要求决定因素是超键。',
    },
    {
      id: 'join',
      name: '无损连接分解',
      subtitle: '拆开后的关系能否精确还原原表',
      chapter: '第 4 章 · 4.4',
      level: 20,
      page: 10,
      icon: 'layers',
      tone: 'emerald',
      explanation: '无损连接要求把分解后的子关系做自然连接时，可以**精确还原原关系**而不产生多余的虚假元组。对于二元分解 R₁ 和 R₂，当公共属性 (R₁ ∩ R₂) 能函数决定 R₁ 或 R₂ 的全部属性时，分解必为无损。',
      followUps: ['如何用无损连接检验我的表拆得对不对？', '无损连接和保持函数依赖有什么关系？'],
      question: '对于二元分解 R = (R₁, R₂)，哪种条件能充分保证无损连接？',
      options: ['R₁ 与 R₂ 的属性数量相等', '公共属性 R₁∩R₂ 能决定 R₁ 或 R₂ 的全部属性', '两个子关系没有任何公共属性'],
      correct: 1,
      feedback: '自然连接依赖公共属性匹配；当公共属性是其中一个子关系的超键时，不会产生错误的笛卡尔错配元组。',
    },
    {
      id: 'index',
      name: '物理索引与语义向量检索',
      subtitle: 'B-Tree 组合索引与 pgvector HNSW 检索',
      chapter: '第 4 步 · 物理设计',
      level: 55,
      page: 12,
      icon: 'database',
      tone: 'cobalt',
      explanation: '物理设计结合业务查询路径建立常规 **B-Tree 组合索引** 加速按项目、时间与知识点的精确过滤；同时通过 **pgvector** 存储 `Qwen3-Embedding-0.6B` 生成的 1024 维向量，并建立 **HNSW 余弦距离索引** 实现中文语义 Top-K 检索。',
      followUps: ['HNSW 索引和精确余弦排序何时取舍？', '为什么资料正文更新后需要触发器清空旧向量？'],
      question: '当教学资料片段的正文被修改后，物理设计中的向量失效触发器应当做什么？',
      options: ['保留旧向量继续检索', '清空旧 embedding，待后端重新生成向量', '删除整张资料表'],
      correct: 1,
      feedback: '正文改变会导致旧向量语义失真，触发器自动置空 embedding 和 embedding_model，由后端异步或重新计算新向量。',
    },
  ];

  const dbEdges = [
    { from: 'fd', to: 'key', label: '计算属性闭包', note: '用函数依赖计算属性闭包 X⁺，判断属性集能否唯一标识整行。' },
    { from: 'key', to: 'norm', label: '区分主属性', note: '先找到全部候选键以确定主属性，再检查每条依赖是否满足 3NF/BCNF。' },
    { from: 'norm', to: 'join', label: '验证分解还原', note: '规范化拆表后必须用自然连接检验，保证不产生多余虚假元组。' },
    { from: 'join', to: 'index', label: '落地物理存储', note: '逻辑模式定稿后进入第 4 步物理设计，配置主键、B-Tree 索引与语义向量索引。' },
  ];

  const dbChapters = [
    [1, '关系模型基础', '关系模式描述属性及其取值域，关系实例是给定时刻的元组集合；21 张表均保持原子值与第三范式。'],
    [4, '函数依赖定义', '在关系 R 的任意合法实例中，若两个元组在属性集 X 上的取值相同，则在属性集 Y 上的取值也必然相同，称 Y 函数依赖于 X，记作 X → Y。'],
    [6, '候选键与属性闭包', '候选键是能够唯一标识一个元组的最小属性集。若 X 的属性闭包 X⁺ 包含 R 的全部属性，则 X 是超键；若任意真子集都不是超键，则 X 为候选键。'],
    [8, '第三范式与 BCNF', '对每个非平凡函数依赖 X → A，若 X 是超键或 A 是主属性，则满足 3NF。BCNF 则要求对所有非平凡函数依赖 X → Y，决定因素 X 都必须是超键。'],
    [10, '无损连接分解', '设 R 分解为 R₁ 和 R₂。若它们的公共属性 R₁ ∩ R₂ 能够函数决定 R₁ 或 R₂ 的全部属性，则该二元分解一定是无损连接分解。'],
    [12, '物理索引与 pgvector 向量检索', '常规查询使用组合 B-Tree 索引；中文语义检索使用 Qwen3-Embedding-0.6B（1024 维）写入 VECTOR(1024) 字段，并配合 HNSW 余弦距离索引执行权限过滤下的 Top-K 召回。'],
  ];

  const dbExerciseChunks = [
    { no: 1, page: 1, title: '习题 1 · 候选键推导', text: '设关系模式 R(A, B, C, D)，函数依赖集 F = {A → B, BC → D, D → A}。请写出所有候选键并说明原因。' },
    { no: 2, page: 2, title: '习题 2 · BCNF 分解与无损检验', text: '判断 R(S#, C#, T#, Grade) 在满足 (S#, C#) → Grade, T# → C# 时是否属于 3NF 和 BCNF，并给出无损连接分解方案。' },
  ];

  const courses = [
    {
      id: 'db',
      name: '数据库系统概论',
      subject: '计算机',
      tone: 'cobalt',
      icon: 'database',
      chapter: '第 4 章 · 关系规范化与物理设计',
      description: '围绕关系模式、函数依赖、3NF/BCNF、无损连接及 PostgreSQL 17 物理索引构建课程知识体系。',
      defaultPoint: 'norm',
      points: dbPoints,
      edges: dbEdges,
      materials: [
        {
          id: 'sample-slides',
          name: '第 4 章 · 关系数据库设计.pptx',
          kind: 'pptx',
          category: '课件',
          demo: true,
          pageCount: 12,
          chunks: dbChapters.map(([page, title, text], index) => ({ no: index + 1, page, title, text })),
        },
        {
          id: 'sample-db-ex',
          name: '第 4 章 · 规范化课后习题.docx',
          kind: 'docx',
          category: '习题',
          demo: true,
          pageCount: 2,
          chunks: dbExerciseChunks,
        },
      ],
      history: [
        ['fd', '函数依赖与属性闭包怎么理解'],
        ['key', '超键和候选键的判定步骤'],
        ['norm', '第三范式与 BCNF 的核心区别'],
      ],
    },
    {
      id: 'calculus',
      name: '高等数学',
      subject: '数学',
      tone: 'amber',
      icon: 'compass',
      chapter: '一元函数微分学',
      description: '从极限概念出发，串联连续性、导数定义与函数局部极值判定。',
      defaultPoint: 'derivative',
      title: '一元函数微分学',
      points: [
        {
          id: 'limit',
          name: '极限',
          subtitle: '刻画函数在某点附近的趋近行为',
          chapter: '第 1 章 · 1.2',
          page: 1,
          icon: 'compass',
          tone: 'cobalt',
          level: 80,
          explanation: '函数在一点 x₀ 的极限只由 x₀ **附近去心邻域**内的函数值决定，与 x₀ 处的实际取值（甚至是否有定义）无关。',
          followUps: ['左右极限相等意味着什么？', '怎么判断 0/0 型未定式极限？'],
          question: '当 x 趋近于 2 时，(x² − 4)/(x − 2) 的极限是多少？',
          options: ['不存在', '4', '2'],
          correct: 1,
          feedback: '在 x ≠ 2 的去心邻域内可约去 (x − 2) 化简为 x + 2，因此极限为 4。',
        },
        {
          id: 'continuity',
          name: '连续性',
          subtitle: '极限值恰好等于该点函数值',
          chapter: '第 1 章 · 1.5',
          page: 2,
          icon: 'link',
          tone: 'emerald',
          level: 65,
          explanation: '函数在 x₀ 处连续需要同时满足三件事：该点有定义、该点极限存在，且 **lim f(x) = f(x₀)**。连续是可导的必要条件，但不是充分条件。',
          followUps: ['为什么连续不一定可导？举个反例', '第一类间断点和第二类间断点怎么分？'],
          question: '函数 f(x) = |x| 在 x = 0 处满足下列哪项性质？',
          options: ['既连续又可导', '连续但不可导', '不连续也不可导'],
          correct: 1,
          feedback: '|x| 在 0 处左右极限都为 0 且等于 f(0)，故连续；但左导数为 -1、右导数为 1，因此不可导。',
        },
        {
          id: 'derivative',
          name: '导数',
          subtitle: '差商极限给出的瞬时变化率',
          chapter: '第 2 章 · 2.1',
          page: 3,
          icon: 'target',
          tone: 'amber',
          level: 54,
          explanation: '函数 f 在点 a 处的导数定义为差商 `[f(a+h) − f(a)] / h` 当 h → 0 时的极限，几何上代表曲线在点 (a, f(a)) 处的**切线斜率**。',
          followUps: ['复合函数求导的链式法则怎么用？', '导数为 0 的点一定是极值点吗？'],
          question: 'f(x) = x² 在 x = 3 处的导数 f′(3) 是多少？',
          options: ['3', '9', '6'],
          correct: 2,
          feedback: '由幂函数求导公式 f′(x) = 2x，代入 x = 3 得 6。',
        },
        {
          id: 'extremum',
          name: '单调性与极值',
          subtitle: '利用一阶导数变号寻找局部极值',
          chapter: '第 3 章 · 3.3',
          page: 4,
          icon: 'chart-no-axes-column-increasing',
          tone: 'coral',
          level: 15,
          explanation: '先找驻点（f′(x)=0）与不可导点，再观察两侧一阶导数符号变化：**左正右负为局部极大，左负右正为局部极小**。',
          followUps: ['二阶导数判别法在什么时候失效？', '极值和最值有什么区别？'],
          question: '若函数在连续点 x₀ 左侧导数为负、右侧导数为正，则 x₀ 是什么点？',
          options: ['局部极小值点', '局部极大值点', '拐点'],
          correct: 0,
          feedback: '导数先负后正说明函数先单调递减再单调递增，因此在 x₀ 处取得局部极小值。',
        },
      ],
      edges: [
        { from: 'limit', to: 'continuity', label: '等于函数值', note: '当极限存在且等于该点函数值时，即建立连续性。' },
        { from: 'continuity', to: 'derivative', label: '差商取极限', note: '在连续基础上进一步考察平均变化率的极限，得到导数。' },
        { from: 'derivative', to: 'extremum', label: '观察导数变号', note: '一阶导数的正负决定单调区间，变号处出现局部极值。' },
      ],
    },
    {
      id: 'english',
      name: '大学英语',
      subject: '语言',
      tone: 'coral',
      icon: 'book-open',
      chapter: '学术英语写作',
      description: '掌握段落主题句、论点证据展开、逻辑衔接与学术改写技巧。',
      defaultPoint: 'claim',
      title: '学术英语写作',
      points: [
        {
          id: 'topic',
          name: '主题句（Topic Sentence）',
          terms: /topic sentence/i,
          subtitle: '在段首明确该段的核心讨论焦点',
          chapter: 'Unit 1',
          page: 1,
          icon: 'book-open',
          tone: 'cobalt',
          level: 84,
          explanation: '主题句（Topic Sentence）通常位于段落开头，用一句清晰的话点明**主题 + 控制思想**，后续句子围绕它提供解释、案例或证据。',
          followUps: ['如何避免主题句写得过于宽泛？', '主题句和控制思想怎么搭配？'],
          question: '学术写作段落中，主题句最核心的作用是什么？',
          options: ['罗列所有参考文献', '概括并限定该段的中心思想', '把所有实验数据堆在第一句'],
          correct: 1,
          feedback: '主题句为读者建立阅读预期，统领整段的论证方向。',
        },
        {
          id: 'claim',
          name: '论点与证据（Claim & Evidence）',
          terms: /论点|证据|claim|evidence/i,
          subtitle: '用可靠数据与阐释支撑作者主张',
          chapter: 'Unit 2',
          page: 2,
          icon: 'link',
          tone: 'amber',
          level: 52,
          explanation: '完整的论证遵循 **Claim → Evidence → Analysis** 结构：先提出明确主张，再引入数据、观察或权威引文，最关键的是用自己的语言**解释证据如何证明论点**。',
          followUps: ['证据后面必须写分析句吗？', '学术写作里什么样的证据更有说服力？'],
          question: '在段落中引用了一项权威调查数据后，紧接着哪一步最合理？',
          options: ['分析该数据如何支撑本段论点', '立刻切换到完全无关的新话题', '换个词把同一串数字重复一遍'],
          correct: 0,
          feedback: '数据本身不会自动说话，需要作者阐明它与论点之间的逻辑联系。',
        },
        {
          id: 'transition',
          name: '逻辑过渡词（Transitions）',
          terms: /transition|however|therefore|moreover/i,
          subtitle: '清晰标明递进、转折与因果链条',
          chapter: 'Unit 3',
          page: 3,
          icon: 'compass',
          tone: 'emerald',
          level: 30,
          explanation: '恰当的过渡词能显著提升学术文本连贯性：`However / Nevertheless` 引出转折，`Therefore / Consequently` 引出推论，`Furthermore / In addition` 引出递进补充。',
          followUps: ['however 和 but 在标点用法上有什么不同？', '怎么避免每句都用 also 和 so？'],
          question: '下列哪个连接副词最常用于引出与前句相对立的转折观点？',
          options: ['Therefore', 'For instance', 'However'],
          correct: 2,
          feedback: 'However 表示语义转折；Therefore 表因果，For instance 表举例。',
        },
        {
          id: 'paraphrase',
          name: '学术改写与引用',
          terms: /paraphrase|改写|citation|引用/i,
          subtitle: '准确转述文献观点并规范标注来源',
          chapter: 'Unit 4',
          page: 4,
          icon: 'scroll-text',
          tone: 'coral',
          level: 0,
          explanation: '有效的学术改写不是简单替换同义词，而是**理解原意后重组句式结构**，并保留清晰的文内引用标记以实现可溯源性。',
          followUps: ['直接引用和改写什么时候各自更合适？', '怎样检查改写有没有构成无意抄袭？'],
          question: '高质量的学术改写（Paraphrasing）应当做到哪一点？',
          options: ['仅替换原句中的两三个形容词且不标出处', '理解原意后重构表达，并规范标注原始来源', '把原文完全删掉不提参考文献'],
          correct: 1,
          feedback: '改写既需要真正重塑语言结构，也必须标明思想来源以保证学术诚信。',
        },
      ],
      edges: [
        { from: 'topic', to: 'claim', label: '细化主张', note: '将段落中心思想明确为可论证的具体论点，并配以证据。' },
        { from: 'claim', to: 'transition', label: '串联推理', note: '通过过渡词把证据、分析与下一句推论自然衔接。' },
        { from: 'transition', to: 'paraphrase', label: '融入文献', note: '在清晰逻辑流中用规范改写整合外部学术证据与引用。' },
      ],
    },
  ];

  // Cohesive narrative chapters (cute & motivating, grounded in real study XP)
  const storyChapters = [
    {
      level: 1,
      minXp: 0,
      title: '第 1 章 · 刚醒来的自习桌',
      subtitle: '你和你的小搭子刚刚打开书页，准备把零散的课件连成线索。',
      perk: '拖入任意 PPTX / DOCX / TXT / MD 即可召唤伴读',
    },
    {
      level: 2,
      minXp: 120,
      title: '第 2 章 · 课件线索收集者',
      subtitle: '小搭子学会了翻页做笔记，开始把提问与课件原文一一对应。',
      perk: '已开启跨对话知识线索追踪',
    },
    {
      level: 3,
      minXp: 280,
      title: '第 3 章 · 知识星图绘师',
      subtitle: '薄弱点被逐一攻克，不同学科的概念开始在脑海里连成清晰网络。',
      perk: '小搭子解锁「星光伴读」欢呼态',
    },
    {
      level: 4,
      minXp: 500,
      title: '第 4 章 · 满分答辩领航员',
      subtitle: '每一条结论都有据可查，每一份资料都尽在掌握，从容迎接大作业与考试！',
      perk: '全学科知识档案高阶徽章',
    },
  ];

  const dbSchemaMap = [
    ['app_user', '用户与空间', '个人空间账号、邮箱唯一约束（NOT NULL UNIQUE）'],
    ['study_project', '多学科课程项目', '课程列表、学科分类、默认模型与项目指令'],
    ['conversation', '对话框管理', '历史对话、置顶、归档与物理级联删除'],
    ['chat_message', '个性化答疑', '连续问答、父子回复链、1024维语义向量字段'],
    ['teaching_material', '教学资料库', 'PPTX/DOCX/PDF/TXT/MD 分类、50MiB校验与路径'],
    ['material_chunk', '资料切片', '弱实体 (material_id, chunk_no)、页码定位与向量索引'],
    ['knowledge_point', '知识点体系', '项目内知识点、章节归属与重要程度'],
    ['message_citation', '问答溯源', '支持同片段多次重复引用（display_order 入主键）'],
    ['message_knowledge_point', '消息知识点关联', '回答自动关联知识点，串联学习线索'],
    ['chunk_knowledge_point', '片段知识点关联', '课件片段与知识点的精准映射'],
    ['learning_profile + scope', '学习档案', '支持项目级 / 对话框级两种分析层级与版本号'],
    ['profile_knowledge_assessment', '掌握度评估', '知识点掌握度（0~1）、重复提问与证据摘要'],
    ['review_plan + task', '复习计划', '根据薄弱点自动排序生成每日复习任务'],
    ['practice_question + attempt', '训练与答题记录', '交互式出题、自动判分、解析与掌握度回写'],
    ['knowledge_graph + node + edge + scope', '知识图谱', '项目级 / 对话框级有向知识图谱与关系边'],
  ];

  const id = () => globalThis.crypto?.randomUUID?.() || (Date.now().toString(36) + Math.random().toString(36).slice(2, 8));

  const course = project => (project?.demo ? courses.find(item => item.id === project.id) : undefined);

  function allPoints(project) {
    if (!project) return [];
    const preset = course(project)?.points || [];
    const custom = Array.isArray(project.customPoints) ? project.customPoints : [];
    return [...preset, ...custom];
  }

  function allEdges(project) {
    if (!project) return [];
    const preset = course(project)?.edges || [];
    const custom = Array.isArray(project.customEdges) ? project.customEdges : [];
    return [...preset, ...custom];
  }

  const point = (project, pointId) => allPoints(project).find(item => item.id === pointId);

  function reference(source, chunk, order) {
    return {
      materialId: source.id,
      chunkNo: chunk.no,
      quoted: chunk.text,
      order,
      relevance: Number((0.94 - (order - 1) * 0.05).toFixed(2)),
    };
  }

  function demoReply(project, item) {
    const material = project.materials.find(source => source.demo);
    const chunk = material?.chunks.find(c => c.page === item.page) || material?.chunks[0];
    const citations = chunk ? [reference(material, chunk, 1)] : [];
    // Explicitly demonstrate Step 4 decision: repeated citation of the same chunk with distinct display_order!
    if (item.id === 'norm' && chunk) {
      citations.push(reference(material, chunk, 2));
    }
    const suffix = citations.length > 1 ? ' [1] [2]' : citations.length === 1 ? ' [1]' : '';
    return {
      body: item.explanation + suffix,
      pointId: item.id,
      citations,
      followUps: item.followUps || [],
    };
  }

  function message(role, body, extra = {}) {
    return { id: id(), role, body, date: new Date().toISOString(), ...extra };
  }

  function seedCourse(def) {
    const materials = def.materials
      ? def.materials.map(m => ({ ...m, chunks: m.chunks.map(c => ({ ...c })) }))
      : [{
          id: 'sample-' + def.id,
          name: def.title + '讲义.md',
          kind: 'md',
          category: '讲义',
          demo: true,
          pageCount: def.points.length,
          chunks: def.points.map(item => ({ no: item.page, page: item.page, title: item.name, text: item.explanation.replace(/\*\*/g, '') })),
        }];
    const project = {
      id: def.id,
      name: def.name,
      subject: def.subject,
      description: def.description || '',
      demo: true,
      materials,
      attempts: [],
      conversations: [],
      customPoints: [],
      customEdges: [],
      profileVersion: 1,
    };
    const now = Date.now();
    const seedHistory = def.history || [[def.defaultPoint, '理解「' + point(project, def.defaultPoint).name + '」']];
    seedHistory.forEach(([key, title], idx) => {
      const item = point(project, key);
      if (!item) return;
      const reply = demoReply(project, item);
      const stamp = new Date(now - (seedHistory.length - idx) * 3600 * 1000 * 4).toISOString();
      project.conversations.push({
        id: 'demo-' + def.id + '-' + key,
        title,
        date: stamp,
        pinned: idx === seedHistory.length - 1,
        archived: false,
        messages: [
          { ...message('user', '帮我梳理一下「' + item.name + '」的核心概念和常见考法'), date: stamp },
          { ...message('assistant', reply.body, reply), date: stamp },
        ],
      });
    });
    return project;
  }

  function migrate(state) {
    if (!state.user) {
      state.user = { username: 'student_01', nickname: '学习探索者', email: 'student@campus.edu.cn' };
    }
    if (!state.stats) {
      state.stats = { citationsViewed: 0, filesFedToPet: 0, graphExplored: 0, streakDays: 3 };
    }
    if (!state.theme) state.theme = 'light';
    if (state.petMinimized === undefined) state.petMinimized = false;
    for (const project of state.projects) {
      if (project.subject === undefined) project.subject = course(project)?.subject || '未分类';
      if (!Array.isArray(project.customPoints)) project.customPoints = [];
      if (!Array.isArray(project.customEdges)) project.customEdges = [];
      if (!project.profileVersion) project.profileVersion = 1;
      // Upgrade old demo materials if needed
      const def = course(project);
      if (def?.materials) {
        for (const sampleMat of def.materials) {
          if (!project.materials.some(m => m.id === sampleMat.id)) {
            project.materials.push({ ...sampleMat, chunks: sampleMat.chunks.map(c => ({ ...c })) });
          }
        }
      }
    }
    for (const def of courses) {
      if (!state.projects.some(project => project.id === def.id)) {
        state.projects.push(seedCourse(def));
      }
    }
    return state;
  }

  function seed() {
    return migrate({
      version: 1,
      projectId: 'db',
      projects: [],
      petName: '', // Intentionally empty — user chooses custom pet name!
      theme: 'light',
      petMinimized: false,
      user: { username: 'student_01', nickname: '学习探索者', email: 'student@campus.edu.cn' },
      stats: { citationsViewed: 0, filesFedToPet: 0, graphExplored: 0, streakDays: 3 },
    });
  }

  function relatedPoint(project, question) {
    const applicable = allPoints(project);
    if (project.id === 'db') {
      if (/范式|规范化|BCNF|[123]NF|更新异常/i.test(question)) return point(project, 'norm');
      if (/无损|分解|连接/i.test(question)) return point(project, 'join');
      if (/候选键|超键|主键|最小/i.test(question)) return point(project, 'key');
      if (/依赖|闭包|决定/i.test(question)) return point(project, 'fd');
      if (/索引|向量|pgvector|HNSW|embedding|物理/i.test(question)) return point(project, 'index');
    }
    if (project.id === 'calculus') {
      if (/连续|间断/i.test(question)) return point(project, 'continuity');
      if (/极值|单调|驻点|极大|极小/i.test(question)) return point(project, 'extremum');
      if (/导数|切线|变化率|求导/i.test(question)) return point(project, 'derivative');
      if (/极限|趋近/i.test(question)) return point(project, 'limit');
    }
    return applicable.find(item => question.includes(item.name) || item.terms?.test(question));
  }

  function terms(text) {
    const cleaned = text.toLowerCase().replace(/\.(pptx|docx|txt|md|pdf)\b/g, '');
    const tokens = cleaned.match(/[a-z0-9]+|[\p{Script=Han}]+/gu) || [];
    return [...new Set(tokens.flatMap(token => {
      if (!/\p{Script=Han}/u.test(token)) return token.length > 1 ? [token] : [];
      if (token.length === 1) return [token];
      return [...token].slice(0, -1).map((character, index) => character + token[index + 1]);
    }))].filter(token => !['帮我', '可以', '一下', '什么', '怎么', '根据', '这份', '课件', '资料', '请问', '列出', '原文', '总结', '解释', '内容', '梳理', '重点', '理解'].includes(token));
  }

  function answer(question, project, contextId) {
    const scopedMaterial = project.materials.find(source => source.id === contextId);
    const sources = scopedMaterial ? [scopedMaterial] : project.materials;
    const query = terms(question);
    const searchable = sources.filter(source => !source.demo || scopedMaterial);
    const matches = searchable
      .flatMap(source => source.chunks.map(chunk => ({
        source,
        chunk,
        score: query.reduce((score, term) =>
          score
          + (chunk.text.toLowerCase().includes(term) ? 2 : 0)
          + (chunk.title.toLowerCase().includes(term) ? 3 : 0), 0),
      })))
      .sort((first, second) => second.score - first.score);

    const summarize = /重点|梳理|总结|概览|大纲|核心/.test(question);
    const quizIntent = /出题|自测|考我|练习/.test(question);

    // Prefer uploaded/scoped material matches first
    const uploadedMatches = matches.filter(hit => !hit.source.demo || (scopedMaterial && hit.source.id === scopedMaterial.id));
    const selected = uploadedMatches
      .filter(hit => hit.score > 0 || (summarize && (scopedMaterial || uploadedMatches.length)))
      .slice(0, summarize ? 3 : 2);

    if (selected.length && (!selected[0].source.demo || scopedMaterial)) {
      const matName = selected[0].source.name;
      const intro = summarize
        ? `已为你通读 **${matName}**，提炼出以下核心线索：`
        : quizIntent
          ? `基于 **${matName}** 中的关键内容，先为你定位对应考点原文：`
          : `在 **${matName}** 中为你检索到最相关的原文依据：`;
      const bullets = selected.map(({ chunk }, index) => {
        const snippet = chunk.text.replace(/\s+/g, ' ').slice(0, 190);
        return `- **${chunk.title}**：${snippet}${chunk.text.length > 190 ? '…' : ''} [${index + 1}]`;
      }).join('\n');
      const matchedPt = relatedPoint(project, question) || relatedPoint(project, selected[0].chunk.title + ' ' + selected[0].chunk.text);
      return {
        body: `${intro}\n\n${bullets}\n\n你可以点击上方蓝色角标直接跳到原页核对，或继续就其中任意一条追问细节。`,
        citations: selected.map(({ source, chunk }, index) => reference(source, chunk, index + 1)),
        pointId: matchedPt?.id,
        followUps: [
          `请结合「${selected[0].chunk.title}」举一个具体例子`,
          `把这份资料里的关键概念整理成对比清单`,
        ],
      };
    }

    const match = relatedPoint(project, question);
    const suggested = match || (summarize && point(project, course(project)?.defaultPoint));
    if ((!scopedMaterial || scopedMaterial.demo) && suggested) {
      const reply = demoReply(project, suggested);
      const header = summarize ? `已为你梳理 **${suggested.name}** 的核心要点：\n\n` : '';
      return {
        ...reply,
        body: header + reply.body,
      };
    }

    if (scopedMaterial && !scopedMaterial.chunks.length) {
      return {
        body: `已加载 **${scopedMaterial.name}** 原件。当前离线模式对 PDF 仅保留原件预览；接入后端语义检索 API（\`qwen3-embedding:0.6b\`）后可自动完成全文切片与向量召回，你也可以直接从资料库打开原件或上传 PPTX / DOCX / MD / TXT 体验本地全文检索。`,
        citations: [],
        followUps: ['查看当前课程的知识图谱', '从资料库打开原件'],
      };
    }

    return {
      body: sources.length
        ? '在当前课程资料中暂未匹配到直接相关的原文片段。建议换用课件里的专业术语再问一次，或将新的 PPT / 讲义直接拖给右下角小搭子立即解析。'
        : '这门课还没有教学资料。把你的 **PPTX / DOCX / PDF / TXT / MD** 直接拖到右下角桌宠身上，或点击下方回形针上传，我就立刻帮你读取并建立学习线索。',
      citations: [],
      followUps: allPoints(project).slice(0, 2).map(pt => `帮我讲解「${pt.name}」`),
    };
  }

  // Auto-generate starter knowledge clues for newly uploaded materials in custom courses
  function extractCustomPoints(project, material) {
    if (!material.chunks.length) return;
    if (!Array.isArray(project.customPoints)) project.customPoints = [];
    if (!Array.isArray(project.customEdges)) project.customEdges = [];
    const existingNames = new Set(allPoints(project).map(p => p.name));
    const tones = ['cobalt', 'amber', 'coral', 'emerald'];
    const icons = ['book-open', 'target', 'network', 'layers'];
    const added = [];
    for (const chunk of material.chunks.slice(0, 4)) {
      const title = chunk.title.replace(/^第\s*\d+\s*行起$/, '').trim()
        || chunk.text.split('\n').map(line => line.replace(/^#+\s*/, '').trim()).find(Boolean) || '';
      if (!title || title.length < 2 || existingNames.has(title)) continue;
      existingNames.add(title);
      const idx = (project.customPoints.length + added.length);
      const pt = {
        id: 'cp-' + id().slice(0, 8),
        name: title.slice(0, 20),
        subtitle: `提取自《${material.name}》`,
        chapter: chunk.page ? `第 ${chunk.page} 页` : '上传资料',
        level: 0,
        page: chunk.page || 1,
        materialId: material.id,
        chunkNo: chunk.no,
        icon: icons[idx % icons.length],
        tone: tones[idx % tones.length],
        explanation: chunk.text.slice(0, 260),
        followUps: [`详细展开「${title.slice(0, 16)}」`, `结合资料再讲讲「${title.slice(0, 16)}」的易错点`],
        question: `关于「${title.slice(0, 18)}」，以下哪项最符合资料中的核心说明？`,
        options: [
          chunk.text.replace(/\s+/g, ' ').slice(0, 42) + (chunk.text.length > 42 ? '…' : ''),
          '与当前课程资料无关的干扰概念',
          '该概念不需要任何前置条件即可成立',
        ],
        correct: 0,
        feedback: `原文依据：${chunk.text.slice(0, 120)}`,
      };
      added.push(pt);
    }
    if (added.length) {
      const prevLast = project.customPoints[project.customPoints.length - 1];
      project.customPoints.push(...added);
      let prev = prevLast;
      for (const pt of added) {
        if (prev) {
          project.customEdges.push({
            from: prev.id,
            to: pt.id,
            label: '顺序递进',
            note: `在《${material.name}》中由「${prev.name}」衔接至「${pt.name}」。`,
          });
        }
        prev = pt;
      }
    }
  }

  return {
    courses,
    storyChapters,
    dbSchemaMap,
    course,
    allPoints,
    allEdges,
    point,
    seed,
    migrate,
    message,
    answer,
    extractCustomPoints,
    id,
  };
})();
