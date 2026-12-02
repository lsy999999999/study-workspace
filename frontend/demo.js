'use strict';

const Demo = (() => {
  const points = [
    { id: 'fd', name: '函数依赖', subtitle: '判断一个属性集能决定什么', level: 82, page: 4, icon: 'link', color: 'sage',
      explanation: '如果任意两行在 X 上的取值相同，那么它们在 Y 上的取值也必须相同，此时写作 X → Y。比如学号决定姓名，但姓名通常不能决定学号。',
      question: '学生表中，同一个学号只对应一个姓名。下列哪条依赖一定成立？', options: ['姓名 → 学号', '学号 → 姓名', '姓名 → 院系'], correct: 1, feedback: '学号相同的行，姓名一定相同，所以学号 → 姓名。' },
    { id: 'key', name: '候选键', subtitle: '找出最小的唯一标识', level: 64, page: 6, icon: 'target', color: 'lavender',
      explanation: '候选键是能唯一标识元组的最小属性集。先用属性闭包检查它能否推出全部属性，再逐个移除属性，确认移除任何一个都会失去这个能力。',
      question: '若 A 的闭包是全部属性，而 AB 的闭包也是全部属性，AB 是候选键吗？', options: ['是，因为闭包覆盖全部属性', '不是，因为 A 已够用', '只有 B 是主属性时才是'], correct: 1, feedback: 'AB 可以标识整行，但还能删除 B，所以只是超键。' },
    { id: 'norm', name: '关系规范化', subtitle: '用分解减少冗余和异常', level: 38, page: 8, icon: 'network', color: 'peach',
      explanation: '规范化用函数依赖指导拆表，减少重复和更新异常。找出候选键后，检查每个非平凡依赖。3NF 允许非超键决定主属性，BCNF 则要求每个决定因素都是超键。',
      question: '哪种情形可能满足 3NF，但不满足 BCNF？', options: ['决定因素是超键', '决定因素不是超键，右侧是主属性', '决定因素不是超键，右侧是非主属性'], correct: 1, feedback: '3NF 对右侧为主属性的依赖有例外，BCNF 对决定因素始终要求超键。' },
    { id: 'join', name: '无损连接', subtitle: '拆开后的表还能还原吗', level: 0, page: 10, icon: 'link', color: 'sage',
      explanation: '无损连接要求把分解后的关系自然连接时，可以精确还原原关系。对二元分解，若两部分的公共属性能决定其中一部分的全部属性，则分解无损。',
      question: '对于二元分解，哪种情形能保证无损连接？', options: ['两个关系的属性数相等', '公共属性能决定其中一个关系的全部属性', '所有属性名都不相同'], correct: 1, feedback: '连接使用公共属性。当公共属性能决定其中一个子关系时，连接不会误配额外元组。' },
  ];
  const edges = [
    { from: 'fd', to: 'key', label: '计算属性闭包', note: '用函数依赖计算属性闭包，判断一组属性能否唯一标识整行。' },
    { from: 'key', to: 'norm', label: '确定主属性', note: '候选键中的属性称为主属性，判断 3NF 时需要区分主属性和非主属性。' },
    { from: 'norm', to: 'join', label: '验证分解', note: '分解后用自然连接检验，确认可以还原原来的关系。' },
  ];
  const chapters = [
    [1, '关系模型', '关系模式描述属性及其取值域，关系实例是给定时间的元组集合。'],
    [4, '函数依赖', '在关系 R 的任意合法实例中，若两个元组在属性集 X 上的值相同，在属性集 Y 上的值也必相同，则称 Y 函数依赖于 X，记作 X → Y。'],
    [6, '候选键与属性闭包', '候选键是能够唯一标识一个元组的最小属性集。若 X 的属性闭包包含 R 的所有属性，则 X 是超键。若任意真子集都不是超键，则 X 为候选键。'],
    [8, '第三范式与 BCNF', '对每个非平凡依赖 X → A，若 X 是超键或 A 是主属性，则符合第三范式的要求。BCNF 要求对所有非平凡函数依赖 X → Y，X 都是超键。'],
    [10, '无损连接分解', '设 R 分解为 R₁ 和 R₂。若它们的公共属性能够函数决定 R₁ 或 R₂ 的全部属性，则该二元分解是无损连接分解。'],
  ];
  const id = () => globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2);
  const material = {
    id: 'sample-slides', name: '第 4 章 · 关系数据库设计.pptx', kind: 'pptx', category: '课件', demo: true, pageCount: 10,
    chunks: chapters.map(([page, title, text], index) => ({ no: index + 1, page, title, text })),
  };
  const courses = [
    { id: 'db', name: '数据库系统概论', subject: '计算机', color: 'sage', icon: 'network',
      material, points, edges, defaultPoint: 'norm', chapter: '关系数据库设计',
      history: [['fd', '函数依赖与属性闭包'], ['key', '超键和候选键的区别'], ['norm', '第三范式与 BCNF']] },
    {
      id: 'calculus', name: '高等数学', subject: '数学', color: 'lavender', icon: 'target',
      title: '一元函数微分学', chapter: '一元函数微分学', defaultPoint: 'derivative',
      points: [
        { id: 'limit', name: '极限', subtitle: '看函数值趋近哪里', page: 1, icon: 'compass', color: 'sage', level: 78,
          explanation: '函数在一点的极限由附近的函数值决定。这一点的函数值可以不同，也可以没有定义。',
          question: '当 x 趋近于 2 时，(x² − 4)/(x − 2) 的极限是多少？', options: ['不存在', '4', '2'], correct: 1,
          feedback: '在 x ≠ 2 时可以约去 (x − 2)，化为 x + 2，极限是 4。' },
        { id: 'derivative', name: '导数', subtitle: '计算瞬时变化率', page: 2, icon: 'target', color: 'lavender', level: 58,
          explanation: 'f 在 a 处的导数等于差商 [f(a+h)−f(a)]/h 在 h 趋近于 0 时的极限。它给出曲线在该点的切线斜率。',
          question: 'f(x) = x² 在 x = 3 处的导数是多少？', options: ['3', '9', '6'], correct: 2,
          feedback: 'f′(x) = 2x，代入 3 得到 6。' },
        { id: 'extremum', name: '极值', subtitle: '通过导数变号找局部极值', page: 3, icon: 'chart-no-axes-column-increasing', color: 'peach', level: 0,
          explanation: '若一阶导数在某点左侧为正、右侧为负，且函数在该点连续，则该点为局部极大值点。',
          question: '导数从负变正意味着什么？', options: ['局部极小', '局部极大', '函数不连续'], correct: 0,
          feedback: '函数先减后增，因此是局部极小值点。' },
      ],
      edges: [{ from: 'limit', to: 'derivative', label: '取差商极限', note: '平均变化率的极限给出导数。' },
        { from: 'derivative', to: 'extremum', label: '检查导数变号', note: '导数的符号反映局部增减性，可用来判断极值。' }],
    },
    {
      id: 'english', name: '大学英语', subject: '语言', color: 'peach', icon: 'book-open',
      title: '学术英语写作', chapter: '学术英语写作', defaultPoint: 'claim',
      points: [
        { id: 'topic', name: '主题句', terms: /topic sentence/i, subtitle: '告诉读者段落讨论什么', page: 1, icon: 'book-open', color: 'sage', level: 82,
          explanation: '主题句给出一个段落的中心思想。后续句子用解释、实例或证据支持这个思想。',
          question: '主题句主要承担什么功能？', options: ['列出参考文献', '概括该段中心思想', '解释全部证据'], correct: 1,
          feedback: '主题句说明这一段讨论的中心点。' },
        { id: 'claim', name: '论点与证据', terms: /论点|证据|claim|evidence/i, subtitle: '用具体材料支持论点', page: 2, icon: 'link', color: 'lavender', level: 50,
          explanation: '论点（claim）说明作者主张什么。证据（evidence）可以是数据、观察或来源明确的引文。写作时要解释证据如何支持论点。',
          question: '引入一项调查数据后，接下来哪一步最合适？', options: ['解释它怎样支持论点', '换一个无关话题', '重复原数据'], correct: 0,
          feedback: '解释数据与论点之间的联系，让读者看清推理。' },
        { id: 'transition', name: '过渡词', terms: /transition|however|therefore/i, subtitle: '标明递进、转折与因果', page: 3, icon: 'compass', color: 'peach', level: 0,
          explanation: 'However 引出对照或转折，therefore 引出结论或结果，for example 引出例子。',
          question: '哪一个词常用于引出与上一句的转折？', options: ['Therefore', 'For example', 'However'], correct: 2,
          feedback: 'However 表示转折。' },
      ],
      edges: [{ from: 'topic', to: 'claim', label: '展开中心思想', note: '把段落中心思想表述成可以用证据支持的论点。' },
        { from: 'claim', to: 'transition', label: '连接推理', note: '选用合适的过渡词可以帮助读者理解证据与结论的关系。' }],
    },
  ];

  const course = project => project.demo ? courses.find(item => item.id === project.id) : undefined;
  const point = (project, id) => course(project)?.points.find(item => item.id === id);

  function reference(source, chunk, order) {
    return { materialId: source.id, chunkNo: chunk.no, quoted: chunk.text, order };
  }

  function demoReply(project, item) {
    const material = project.materials.find(source => source.demo);
    const chunk = material.chunks.find(chunk => chunk.page === item.page);
    const citations = [reference(material, chunk, 1)];
    if (item.id === 'norm') citations.push(reference(material, chunk, 2));
    return { body: item.explanation, pointId: item.id, citations };
  }

  function message(role, body, extra = {}) {
    return { id: id(), role, body, date: new Date().toISOString(), ...extra };
  }

  function seedCourse(course) {
    const example = course.material || {
      id: 'sample-' + course.id, name: course.title + '讲义', kind: 'notes', category: '讲义', demo: true,
      chunks: course.points.map(item => ({ no: item.page, page: item.page, title: item.name, text: item.explanation })),
    };
    const project = { id: course.id, name: course.name, subject: course.subject, demo: true, materials: [example], attempts: [], conversations: [] };
    const day = new Date().toISOString();
    for (const [key, title] of course.history || [[course.defaultPoint, '复习' + point(project, course.defaultPoint).name]]) {
      const item = point(project, key);
      const reply = demoReply(project, item);
      project.conversations.push({
        id: 'demo-' + key, title, date: day, messages: [
          message('user', '帮我理解「' + item.name + '」'),
          message('assistant', reply.body, reply),
        ],
      });
    }
    return project;
  }

  function migrate(state) {
    for (const project of state.projects) {
      if (project.subject === undefined) project.subject = course(project)?.subject || '未分类';
    }
    for (const item of courses) {
      if (!state.projects.some(project => project.id === item.id)) state.projects.push(seedCourse(item));
    }
    return state;
  }

  function seed() {
    return migrate({ version: 1, projectId: 'db', projects: [], petName: '' });
  }

  function relatedPoint(project, question) {
    const applicable = course(project)?.points || [];
    if (project.id === 'db') {
      if (/范式|规范化|BCNF|[123]NF|更新异常/i.test(question)) return point(project, 'norm');
      if (/无损|分解|连接/i.test(question)) return point(project, 'join');
      if (/候选键|超键|主键|最小/i.test(question)) return point(project, 'key');
      if (/依赖|闭包|决定/i.test(question)) return point(project, 'fd');
    }
    return applicable.find(item => question.includes(item.name) || item.terms?.test(question));
  }

  function terms(text) {
    const cleaned = text.toLowerCase().replace(/\.(pptx|docx|txt|md|pdf)\b/g, '');
    const tokens = cleaned.match(/[a-z0-9]+|[\p{Script=Han}]+/gu) || [];
    return [...new Set(tokens.flatMap(token => {
      if (!/\p{Script=Han}/u.test(token)) return token.length > 1 ? [token] : [];
      return [...token].slice(0, -1).map((character, index) => character + token[index + 1]);
    }))].filter(token => !['帮我','可以','一下','什么','怎么','根据','这份','课件','资料','请问','列出','原文','总结','解释','内容'].includes(token));
  }

  function answer(question, project, contextId) {
    const scopedMaterial = project.materials.find(source => source.id === contextId);
    const sources = scopedMaterial ? [scopedMaterial] : project.materials;
    const query = terms(question);
    const matches = sources.filter(source => !source.demo)
      .flatMap(source => source.chunks.map(chunk => ({
        source, chunk, score: query.reduce((score, term) => score + (chunk.text.toLowerCase().includes(term) ? 1 : 0)
          + (chunk.title.toLowerCase().includes(term) ? 1 : 0), 0),
      }))).sort((first, second) => second.score - first.score);
    const summarize = /重点|梳理|总结|概览/.test(question);
    const selected = matches.filter(hit => hit.score > 0 || (summarize && (scopedMaterial || matches.length))).slice(0, summarize ? 3 : 2);
    if (selected.length) return {
      body: (summarize ? '资料摘录' : '相关资料片段')
        + '\n\n' + selected.map(({ chunk }, index) => `${index + 1}. ${chunk.text.replace(/\s+/g, ' ').slice(0, 180)} [${index + 1}]`).join('\n\n'),
      citations: selected.map(({ source, chunk }, index) => reference(source, chunk, index + 1)),
    };
    const match = relatedPoint(project, question);
    const suggested = match || (summarize && point(project, course(project)?.defaultPoint));
    if ((!scopedMaterial || scopedMaterial.demo) && suggested) {
      const reply = demoReply(project, suggested);
      return { ...reply, body: reply.body + (reply.citations.length > 1 ? ' [1] [2]' : ' [1]') };
    }
    if (scopedMaterial && !scopedMaterial.chunks.length) {
      return { body: '这份资料目前只有原件可查看。可以从资料库打开，也可以换一份有可提取文字的课件。', citations: [] };
    }
    return { body: sources.length ? '这次没检索到匹配的原文。可以用课件中的术语再问一次，或打开资料库查看目录。'
      : '这门课还没有资料。', citations: [] };
  }

  return { course, point, seed, migrate, message, answer, id };
})();
