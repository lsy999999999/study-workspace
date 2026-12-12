'use strict';

(() => {
  const statePath = '/projects/';
  const messages = { profiles: '学习档案', graphs: '知识图谱', reviews: '复习计划' };
  const percent = value => value == null ? '证据不足' : `${Math.round(value * 100)}%`;
  const button = (label, symbol, attrs = '', primary = false) => `<button type="button" class="${primary ? 'primary' : 'outline'}-button" ${attrs}>${icon(symbol)}${label}</button>`;
  const scope = () => ({ course: project().id, conversation: view.scope === 'conversation' ? current()?.id : null });
  const query = values => {
    const params = new URLSearchParams(Object.entries(values).filter(([, value]) => value));
    return params.size ? `?${params}` : '';
  };
  const path = (selection, resource) => `${statePath}${encodeURIComponent(selection.course)}/${resource}${query({ conversationId: selection.conversation })}`;

  function panel(title, controls = '') {
    showDialog(title, `${controls}<div data-study-status role="status" class="subtle"></div><div data-study-results class="dialog-list"></div>`);
    const root = document.querySelector('#dialog-content');
    return { root, status: root.querySelector('[data-study-status]'), results: root.querySelector('[data-study-results]') };
  }

  async function execute(ui, control, callback, busy = '正在查询…') {
    if (control) control.disabled = true;
    ui.status.textContent = busy;
    try {
      await callback();
      ui.status.textContent = '';
    } catch (error) {
      ui.status.textContent = error.message;
    } finally {
      if (control) control.disabled = false;
    }
  }

  function catalog() {
    const course = project().id;
    const ui = panel('资料标签与分类', `<form data-study-search class="fields">
      <label>标签 <input name="tag" maxlength="40" placeholder="例如：期末复习"></label>
      <label>资料类别 <input name="category" maxlength="40" placeholder="例如：课件"></label>
      <label>范围 <select name="scope"><option value="course">当前课程</option><option value="all">所有课程</option></select></label>
      <div class="page-actions"><button class="primary-button" type="submit">${icon('search')}检索</button></div></form>`);
    const form = ui.root.querySelector('[data-study-search]');
    const display = item => `<details><summary>${safe(item.name)} · ${safe(item.category === 'unclassified' ? '待分类' : item.category)}</summary>
      <p>${safe(state.projects.find(c => c.id === item.projectId)?.name || item.projectName)} · ${safe(item.tags.join('、') || '暂无标签')}</p>
      <form class="fields" data-edit-labels>
        <label>标签（每行一个） <textarea name="tags" rows="2">${safe(item.tags.join('\n'))}</textarea></label>
        <label>修改资料类别 <input name="category" maxlength="40" placeholder="保留当前类别"></label>
        <div class="page-actions"><button class="primary-button" type="submit">${icon('check')}保存</button>
        ${item.categoryConfirmed ? '' : button('自动分类', 'refresh', 'data-study-classify')}
        ${button('下载原件', 'download', 'data-study-download')}</div></form></details>`;

    async function load(control, before = null) {
      const data = new FormData(form);
      await execute(ui, control, async () => {
        const response = await StudyAPI.request('/materials' + query({ projectId: data.get('scope') === 'course' ? course : null,
          tag: data.get('tag').trim(), category: data.get('category').trim(), before }), { method: 'GET' });
        if (!ui.results.isConnected) return;
        ui.results.innerHTML = response.items.length ? response.items.map(display).join('') : '<p>没有符合条件的已上传资料。</p>';
        response.items.forEach((item, index) => {
          const row = ui.results.children[index];
          const entry = `${statePath}${encodeURIComponent(item.projectId)}/materials/${encodeURIComponent(item.materialId)}`;
          const edit = row.querySelector('form');
          function updateLocal(result) {
            const sourceCourse = state.projects.find(c => c.id === item.projectId);
            const local = sourceCourse?.materials.find(m => m.id === item.materialId)
              || sourceCourse?.materials.find(m => m.name === item.name && !m.demo);
            if (local) { local.category = result.category === 'unclassified' ? '待分类' : result.category; save(); }
          }
          edit.addEventListener('submit', event => {
            event.preventDefault();
            const fields = new FormData(edit);
            const tags = fields.get('tags').split('\n').map(value => value.trim()).filter(Boolean);
            execute(ui, event.submitter, async () => {
              const result = await StudyAPI.request(entry + '/labels', { method: 'PUT', body: { tags, category: fields.get('category').trim() || null } });
              updateLocal(result);
              await load(null, before);
            }, '正在保存标签…');
          });
          row.querySelector('[data-study-classify]')?.addEventListener('click', event => execute(ui, event.currentTarget, async () => {
            const result = await StudyAPI.request(entry + '/classify');
            updateLocal(result);
            await load(null, before);
          }, '正在分类…'));
          row.querySelector('[data-study-download]').addEventListener('click', event => execute(ui, event.currentTarget, async () => {
            const url = URL.createObjectURL(await StudyAPI.download(entry + '/file'));
            const link = Object.assign(document.createElement('a'), { href: url, download: item.name });
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 30000);
          }, '正在下载…'));
        });
        if (response.next) {
          ui.results.insertAdjacentHTML('beforeend', button('下一页', 'arrow-right', 'data-study-next'));
          ui.results.querySelector('[data-study-next]').addEventListener('click', event => load(event.currentTarget, response.next));
        }
      });
    }
    form.addEventListener('submit', event => { event.preventDefault(); load(event.submitter); });
    load(form.querySelector('button'));
  }

  function history() {
    const selection = { course: project().id };
    const ui = panel('检索历史问答', `<form class="fields" data-study-history>
      <label>关键词 <input name="q" maxlength="300"></label><label>知识点 <input name="point" maxlength="180"></label>
      <label>开始日期 <input type="date" name="start"></label><label>结束日期 <input type="date" name="end"></label>
      <div class="page-actions"><button class="primary-button" type="submit">${icon('search')}检索</button></div></form>`);
    const form = ui.root.querySelector('form');
    const timestamp = (value, includeDay) => {
      if (!value) return null;
      const date = new Date(`${value}T00:00:00`);
      if (includeDay) date.setDate(date.getDate() + 1);
      return date.toISOString();
    };
    const load = (control, before = null) => execute(ui, control, async () => {
      const { q, point, start, end } = Object.fromEntries(new FormData(form));
      const result = await StudyAPI.request(path(selection, 'history') + query({ q: q.trim(), point: point.trim(),
        start: timestamp(start, false), end: timestamp(end, true), before }), { method: 'GET' });
      ui.results.innerHTML = result.items.map(item => `<details><summary>${safe(item.title)}</summary><p>${safe(item.summary)}</p>
        <small>${safe(new Date(item.date).toLocaleString())} · ${item.role === 'user' ? '提问' : '回答'}</small></details>`).join('') || '<p>没有匹配的问答。</p>';
      if (result.next) {
        ui.results.insertAdjacentHTML('beforeend', button('下一页', 'arrow-right', 'data-study-more'));
        ui.results.querySelector('[data-study-more]').addEventListener('click', event => load(event.currentTarget, result.next));
      }
    });
    form.addEventListener('submit', event => { event.preventDefault(); load(event.submitter); });
    load(form.querySelector('button'));
  }

  function profiles(record) {
    return `<p>版本 ${record.version} · ${record.messageCount} 条消息 · ${safe(record.model)}</p>
      <h3>总体总结</h3><p>${safe(record.summary)}</p><h3>擅长</h3><p>${safe(record.strengths)}</p><h3>薄弱点</h3><p>${safe(record.weaknesses)}</p>
      ${record.assessments.map(item => `<details><summary>${safe(item.name)} · ${percent(item.mastery)}</summary><p>${safe(item.evidence)}</p></details>`).join('')}`;
  }

  function graphs(record) {
    const nodes = new Map(record.nodes.map(node => [node.id, node.name]));
    return `<h3>${safe(record.title)}</h3><p>版本 ${record.version} · ${record.messageCount} 条消息 · ${record.materialCount} 份资料</p>
      <ul>${record.nodes.map(n => `<li><strong>${safe(n.name)}</strong> ${safe(n.description || '')}</li>`).join('')}</ul>
      ${record.edges.map(e => `<p><strong>${safe(nodes.get(e.source))} → ${safe(nodes.get(e.target))} · ${safe(e.relation)}</strong><br>${safe(e.description)}</p>`).join('')}`;
  }

  function reviews(record, ui) {
    ui.results.innerHTML = `<h3>${safe(record.title)}</h3><p>${safe(record.goal)} · ${safe(record.startDate)} 至 ${safe(record.endDate)}</p>
      ${record.questions.map(item => `<form class="fields" data-study-question><fieldset><legend>${safe(item.point)} · ${safe(item.date)}</legend>
      <p>${safe(item.prompt)}</p>${item.choices.map((choice, index) => `<label class="quiz-option">
        <input type="radio" required name="choice" value="${index}">${safe(choice)}</label>`).join('')}
      <button class="primary-button" type="submit">提交答案</button><p data-feedback role="status">${item.completed ? `已作答 · ${item.lastCorrect ? '正确' : '错误'} · ${safe(item.feedback || '')}` : ''}</p></fieldset></form>`).join('')}`;
    ui.results.querySelectorAll('[data-study-question]').forEach((form, index) => {
      let pending;
      form.addEventListener('submit', event => {
        event.preventDefault();
        const choice = Number(new FormData(form).get('choice'));
        if (!pending || pending.choice !== choice) pending = { choice, attemptId: Demo.id(), questionId: record.questions[index].id };
        execute(ui, event.submitter, async () => {
          const result = await StudyAPI.request('/attempts', { body: pending });
          pending = null;
          form.querySelector('[data-feedback]').textContent = `${result.correct ? '回答正确' : '回答错误'} · ${result.score} 分 · ${result.feedback}`;
          globalThis.CourseExploration?.refresh();
        }, '正在判分…');
      });
    });
  }

  function study(resource, selection = scope()) {
    const title = messages[resource];
    const ui = panel(title, `<div class="page-actions">${button(`生成${title}`, 'refresh', 'data-study-generate', true)}
      <span class="subtle">${selection.conversation ? '当前对话' : '整个课程'}</span></div>`);
    const generate = ui.root.querySelector('[data-study-generate]');
    const load = method => execute(ui, generate, async () => {
      let record;
      try {
        record = await StudyAPI.request(path(selection, resource), { method, timeoutMs: 300000 });
      } catch (error) {
        if (resource === 'reviews' && ['profile_required', 'no_weak_points'].includes(error.code)) {
          ui.results.innerHTML = button(error.code === 'profile_required' ? '打开学习档案' : '更新学习档案', 'book-open', 'data-study-profile');
          ui.results.querySelector('[data-study-profile]').addEventListener('click', () => study('profiles', selection));
        }
        throw error;
      }
      if (!record) { ui.results.textContent = `此范围暂无已保存的${title}。`; return; }
      if (resource === 'reviews') reviews(record, ui);
      else ui.results.innerHTML = resource === 'profiles' ? profiles(record) : graphs(record);
      if (method === 'POST') {
        if (resource === 'graphs') {
          const course = state.projects.find(item => item.id === selection.course);
          if (course) StudySync.adoptGraph(course, selection.conversation, record);
        }
        globalThis.CourseExploration?.refresh();
      }
    }, method === 'POST' ? `正在生成${title}…` : '正在读取…');
    generate.addEventListener('click', () => load('POST'));
    load('GET');
  }

  function ranking() {
    const ui = panel('个人课程探索榜');
    execute(ui, null, async () => {
      const { items } = await StudyAPI.request('/projects/exploration', { method: 'GET' });
      ui.results.innerHTML = items.filter(item => item.total).map(item => `<details><summary>${safe(state.projects.find(c => c.id === item.projectId)?.name || item.name)} · ${item.exploration}%</summary>
        <p>${item.known} / ${item.total} 个知识点达到 50% · ${item.attempts} 次已保存答题</p><ul>${item.points.map(p => `<li>${safe(p.name)} · ${percent(p.mastery)} · ${p.attempts} 次答题</li>`).join('')}</ul></details>`).join('') || '<p>暂无已记录的知识点。</p>';
    });
  }

  function addControl(label, symbol, callback) {
    if (!StudyAPI.isRemote) return;
    const header = document.querySelector('#workspace-content :is(.page-heading, .atlas-hero)');
    if (!header || header.nextElementSibling?.querySelector('[data-study-open]')) return;
    header.insertAdjacentHTML('afterend', `<div class="page-actions">${button(label, symbol, 'data-study-open')}</div>`);
    header.nextElementSibling.querySelector('[data-study-open]').addEventListener('click', callback);
    if (view.page === 'library') {
      header.nextElementSibling.insertAdjacentHTML('beforeend', button('刷新资料', 'refresh', 'data-study-refresh'));
      header.nextElementSibling.querySelector('[data-study-refresh]').addEventListener('click', event => {
        const control = event.currentTarget;
        control.disabled = true;
        StudySync.refresh(true).finally(() => { control.disabled = false; });
      });
    }
  }

  const controls = {
    library: ['标签与分类', 'tags', catalog],
    graph: ['数据库知识图谱', 'network', () => study('graphs')],
    progress: ['数据库学习档案', 'book-open', () => study('profiles')],
    review: ['数据库复习计划', 'target', () => study('reviews')],
    home: ['数据库探索榜', 'trophy', ranking],
  };
  const originalRender = render;
  render = function (...args) {
    StudySync.resetAccount();
    originalRender(...args);
    if (controls[view.page]) addControl(...controls[view.page]);
    StudySync.refresh();
  };
  if (controls[view.page]) addControl(...controls[view.page]);
  StudySync.refresh();
  window.addEventListener('focus', () => StudySync.refresh(true));
  document.querySelector('#dialog').addEventListener('close', () => {
    if (view.page === 'graph' && StudySync.graphFor(project())) render();
  });
  const originalSearch = actions.search;
  actions.search = (...args) => StudyAPI.isRemote ? history() : originalSearch(...args);
  const originalPractice = actions.practice;
  actions.practice = (...args) => StudyAPI.isRemote ? study('reviews') : originalPractice(...args);
  const originalProfile = actions['refresh-profile'];
  if (originalProfile) actions['refresh-profile'] = (...args) => StudyAPI.isRemote ? study('profiles') : originalProfile(...args);
})();
