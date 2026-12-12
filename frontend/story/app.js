'use strict';

const $ = selector => document.querySelector(selector);
const safe = value => String(value ?? '').replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character]);
const icon = name => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${iconPaths[name] || ''}</svg>`;
const iconButton = (name, label, action, attrs = '') => `<button type="button" class="icon-button" data-action="${action}" aria-label="${label}" title="${label}" ${attrs}>${icon(name)}</button>`;
const day = value => new Date(value).toLocaleDateString('zh-CN');
const storageKey = 'lili-study-v1';

function readState() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (saved?.version === 1 && saved.projects.some(project => project.id === saved.projectId)) return Demo.migrate(saved);
  } catch { /* A fresh workspace is still usable without local storage. */ }
  return Demo.seed();
}

const state = readState();
const project = () => state.projects.find(item => item.id === state.projectId);
const current = () => project().conversations.find(item => item.id === view.conversation);
const topics = (course = project()) => globalThis.Ocean ? Ocean.points(course) : Demo.allPoints(course);
const relationships = () => globalThis.Ocean ? Ocean.edges(project()) : Demo.course(project())?.edges || [];
const pointById = id => topics().find(item => item.id === id);
const view = { page: 'home', subject: '', conversation: null, point: null, scope: 'project', context: null, drawer: null, expanded: true };
const drafts = new Map();
const pending = new Set();
const files = new Map();
let toastTimer;
let uploadTarget;
let parseCount = 0;
let databasePromise;

function fileDatabase() {
  if (!databasePromise) databasePromise = new Promise((resolve, reject) => {
    const request = indexedDB.open('lili-study-originals', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('files');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
  return databasePromise;
}

async function accessFile(id, file) {
  const database = await fileDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction('files', file ? 'readwrite' : 'readonly');
    const store = transaction.objectStore('files');
    const request = file ? store.put(file, id) : store.get(id);
    transaction.oncomplete = () => resolve(request.result);
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(globalThis.StudySync?.keepLocal() || state));
  } catch { notify('浏览器存储已满或不可用，近期操作仅保留在当前页面。'); }
  document.dispatchEvent(new CustomEvent('study:state-changed'));
}

function notify(message) {
  const toast = $('#toast');
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 4200);
}

function persistDraft() {
  if ($('#question')) drafts.set(current()?.id || project().id, $('#question').value);
}

function navigate(page, { conversation = view.conversation, point = view.point, scope = view.scope } = {}) {
  persistDraft();
  Object.assign(view, { page, conversation, point, scope, drawer: null });
  render();
}

function startChat() {
  view.context = null;
  navigate('chat', { conversation: null, point: null, scope: 'project' });
  $('#question')?.focus();
}

const destinations = [
  ['library-big', '资料库', 'library'], ['network', '知识图谱', 'graph'],
  ['chart-no-axes-column-increasing', '学习档案', 'progress'], ['scroll-text', '复习计划', 'review'],
];

function renderSidebar() {
  const list = project().conversations.filter(item => !item.archived)
    .sort((first, second) => Number(Boolean(second.pinned)) - Number(Boolean(first.pinned)) || second.date.localeCompare(first.date));
  $('#sidebar-content').innerHTML = `
    <button class="nav-item all-courses ${view.page === 'home' ? 'chosen' : ''}" data-action="home" aria-current="${view.page === 'home' ? 'page' : 'false'}">${icon('library-big')}我的课程</button>
    <div class="sidebar-group">
      <div class="group-heading"><h2>课程</h2>${iconButton('plus', '新建课程', 'projects')}</div>
      <div class="sidebar-courses">${state.projects.map(course => {
        const info = Demo.course(course);
        const active = view.page !== 'home' && course.id === project().id;
        return `<button class="nav-item sidebar-course ${active ? 'course-active' : ''}" data-action="set-project" data-id="${course.id}" ${active ? 'aria-current="true"' : ''}>
          <span class="course-mark ${info?.color || 'sage'}">${icon(info?.icon || 'book-open')}</span><span title="${safe(course.name)}">${safe(course.name)}</span>
        </button>`;
      }).join('')}</div>
    </div>
    ${view.page !== 'home' ? `<div class="sidebar-group course-tools">
      <div class="group-heading"><h2>当前课程</h2></div>
      <nav aria-label="项目功能">
        ${destinations.map(([symbol, title, page]) => `<button class="nav-item ${view.page === page ? 'chosen' : ''}" data-action="navigate" data-page="${page}" aria-current="${view.page === page ? 'page' : 'false'}">${icon(symbol)}${title}</button>`).join('')}
      </nav>
    </div>
    <div class="sidebar-group history">
      <div class="group-heading"><h2>对话</h2><div>${iconButton('search', '搜索历史', 'search')}${iconButton('square-pen', '新建对话', 'new-chat')}</div></div>
      ${list.length ? list.slice(0, 7).map(item => `<button class="nav-item history-item ${view.page === 'chat' && current()?.id === item.id ? 'chosen' : ''}" data-action="conversation" data-id="${item.id}" title="${safe(item.title)}">${icon(item.pinned ? 'pin' : 'messages-square')}<span>${safe(item.title)}</span></button>`).join('')
        : '<p class="sidebar-empty">还没有对话</p>'}
    </div>` : ''}`;
}

function renderTopbar() {
  const section = view.page === 'chat' ? current()?.title || '新对话' : destinations.find(([, , page]) => page === view.page)?.[1];
  $('#topbar').innerHTML = `
    ${iconButton('panel-left', '打开课程栏', 'sidebar', 'id="sidebar-toggle"')}
    <div class="breadcrumb">${view.page === 'home' ? '<strong>我的课程</strong>' : `
      <button type="button" data-action="set-project" data-id="${project().id}" title="${safe(project().name)}">${safe(project().name)}</button>
      ${section ? icon('chevron-right') + '<strong>' + safe(section) + '</strong>' : ''}`}</div>
    <div class="top-actions">
      ${current() && view.page === 'chat' ? iconButton('ellipsis', '对话选项', 'conversation-menu') : ''}
      <button class="ghost-button clues-toggle" type="button" data-action="inspector" aria-label="${view.page === 'home' ? '学习概览' : '学习线索'}" aria-expanded="${view.expanded}">${icon('panel-right')}<span>${view.page === 'home' ? '学习概览' : '学习线索'}</span></button>
    </div>`;
}

function pointsInScope() {
  if (view.page === 'graph' && globalThis.StudySync?.graphFor(project())) return topics();
  if (view.scope !== 'conversation' || !current()) return topics();
  const ids = new Set(current().messages.map(message => message.pointId).filter(Boolean));
  return topics().filter(point => ids.has(point.id));
}

function latestAnswer() {
  return current()?.messages.findLast(message => message.role === 'assistant');
}

function mastery(point, scope = view.scope, course = project()) {
  const inConversation = scope === 'conversation' && current();
  const attempts = course.attempts.filter(item => item.pointId === point.id && (!inConversation || item.conversationId === current().id));
  if (attempts.length) return Math.round(attempts.filter(item => item.correct).length / attempts.length * 100);
  return inConversation ? null : point.level || null;
}

function materialDetails(citation) {
  const material = project().materials.find(item => item.id === citation.materialId);
  const chunk = material?.chunks.find(item => item.no === citation.chunkNo);
  return { material, chunk };
}

function citationButton(citation, compact = false) {
  const { material, chunk } = materialDetails(citation);
  if (!material || !chunk) return '';
  return `<button class="${compact ? 'reference-number' : 'reference-link'}" type="button" data-action="source" data-material="${material.id}" data-chunk="${chunk.no}" title="${safe(material.name)} · ${safe(Materials.location(material, chunk))}">${compact
    ? citation.order
    : `${icon('book-open')}<span>${safe(Materials.location(material, chunk))}</span>${icon('arrow-up-right')}`}</button>`;
}

function renderInspector() {
  if (view.page === 'home') {
    const count = state.projects.reduce((total, item) => total + item.materials.length, 0);
    $('#inspector').innerHTML = `${inspectorHeading('学习概览')}<div class="inspector-body">
      <section class="overview-metrics" aria-label="学习统计">
        <div><strong>${state.projects.length}</strong><span>门课程</span></div>
        <div><strong>${count}</strong><span>份资料</span></div>
        <div><strong>${state.projects.reduce((total, item) => total + item.attempts.length, 0)}</strong><span>次练习</span></div>
      </section>
      <section class="overview-activity">
        <div class="section-heading"><h3>最近对话</h3></div>
        ${recentConversations(state.projects, 5)}
      </section>
      ${petControls()}
    </div>`;
    return;
  }
  const answer = latestAnswer();
  const activePoint = pointById(view.page === 'graph' ? view.point : answer?.pointId);
  const materials = project().materials;
  const rows = topics();
  const details = Demo.course(project());
  const suggested = activePoint || pointById(details?.defaultPoint);
  const sample = materials.find(item => item.demo);
  const fallbackChunk = sample?.chunks.find(item => item.page === suggested?.page);
  const reference = view.page === 'chat' && answer ? answer.citations?.[0]
    : fallbackChunk && { materialId: sample.id, chunkNo: fallbackChunk.no, order: 1 };
  const mastered = rows.filter(item => (mastery(item, 'project') || 0) >= 75).length;
  const topicCount = rows.length;
  $('#inspector').innerHTML = `
    ${inspectorHeading('学习线索')}
    <div class="inspector-body">
      <section class="trail">
        <div class="section-heading"><h3>${activePoint ? '相关知识点' : '知识点顺序'}</h3></div>
        ${rows.length ? `<ol class="trail-list">${rows.map((item, index) => `
          <li>
            <button class="trail-item ${item.id === suggested?.id ? 'trail-current' : ''}" data-action="point" data-id="${item.id}" ${item.id === suggested?.id ? 'aria-current="true"' : ''}>
              <span class="trail-icon ${item.color}">${icon(item.icon)}</span>
              <span class="trail-copy"><strong>${safe(item.name)}</strong><small>${safe(item.subtitle)}</small></span>
              ${icon('chevron-right')}
            </button>
            ${rows[index + 1] ? `<span class="trail-edge">${relationships()[index]?.label || ''}</span>` : ''}
          </li>`).join('')}</ol>` : '<p class="subtle">这个课程还没有知识图谱。</p>'}
        ${reference ? `<div class="side-source"><span>${icon('book-open')}${view.page === 'chat' && answer ? '回答引用' : '课件来源'}</span>${citationButton(reference)}</div>` : ''}
        ${rows.length ? '<button class="text-button trail-more" data-action="navigate" data-page="graph">查看知识图谱 ' + icon('arrow-up-right') + '</button>' : ''}
      </section>
      <section class="side-progress">
        <div class="section-heading"><h3>${icon('trophy')}学习进度</h3><button class="text-button" data-action="leaderboard">榜单 ${icon('chevron-right')}</button></div>
        <div class="progress-caption"><span>已掌握知识点</span><strong>${mastered}<span> / ${topicCount}</span></strong></div>
        <progress value="${mastered}" max="${topicCount || 1}" aria-label="已掌握知识点"></progress>
      </section>
      ${petControls()}
    </div>`;
}

function inspectorHeading(title) {
  return `<div class="inspector-heading"><div><h2>${title}</h2></div>${iconButton('panel-right-close', '收起' + title, 'close-inspector')}</div>`;
}

function petControls() {
  const status = parseCount ? '正在读取资料…' : pending.has(current()?.id) ? '正在检索…' : '';
  return `<div class="pet">
    <img class="pet-avatar" src="assets/icon.png" alt="" width="34" height="34"><strong>${safe(state.petName || '桌宠')}</strong>
    ${status ? `<small role="status">${status}</small>` : ''}
    <div class="pet-actions">${view.page === 'home' ? '' : iconButton('upload', '上传资料给桌宠', 'upload', 'data-drop')}
      ${iconButton('square-pen', '设置桌宠名字', 'pet-settings')}</div>
  </div>`;
}

function recentConversations(courses, limit) {
  const records = courses.flatMap(course => course.conversations.filter(item => !item.archived && item.messages.length)
    .map(item => ({ item, course }))).sort((a, b) => b.item.date.localeCompare(a.item.date)).slice(0, limit);
  return records.length ? `<div class="activity-list">${records.map(({ item, course }) => `
    <button data-action="conversation" data-id="${item.id}" data-project="${course.id}">
      ${icon('messages-square')}<span><strong>${safe(item.title)}</strong><small>${safe(courses.length > 1 ? course.name : day(item.date))}</small></span>${icon('chevron-right')}
    </button>`).join('')}</div>` : '<p class="subtle">暂无对话</p>';
}

function renderHome() {
  const subjects = [...new Set(state.projects.map(item => item.subject))];
  const courses = state.projects.filter(item => !view.subject || item.subject === view.subject);
  const filters = [['', '全部'], ...subjects.map(item => [item, item])];
  renderSection('我的课程', `${state.projects.length} 门课程`, `
    <div class="subject-filters" role="group" aria-label="按学科筛选">${filters.map(([value, label], index) => `
      <button data-action="subject" data-index="${index}" aria-pressed="${view.subject === value}">${safe(label)}</button>`).join('')}</div>
    <div class="course-list">${courses.map(course => {
      const info = Demo.course(course);
      const points = topics(course);
      const mastered = points.filter(item => (mastery(item, 'project', course) || 0) >= 75).length;
      const conversations = course.conversations.filter(item => !item.archived).length;
      return `<button class="course-card" data-action="set-project" data-id="${course.id}">
        <span class="course-mark ${info?.color || 'sage'}">${icon(info?.icon || 'book-open')}</span>
        <span class="course-summary"><small>${safe(course.subject)}${course.demo ? ' · 示例' : ''}</small><strong>${safe(course.name)}</strong>
          <span>${course.materials.length} 份资料<span class="stat-divider"></span>${conversations} 个对话</span></span>
        ${points.length ? `<span class="course-progress"><span>已掌握 ${mastered} / ${points.length}</span><progress aria-label="已掌握知识点" value="${mastered}" max="${points.length}"></progress></span>` : ''}
        ${icon('chevron-right')}
      </button>`;
    }).join('')}</div>`,
    `<button class="primary-button" data-action="projects">${icon('plus')}新建课程</button>`);
}

function renderCourse() {
  const course = project();
  const info = Demo.course(course);
  renderSection(safe(course.name), course.subject + (info ? ' · ' + info.chapter : ''), `
    <div class="course-sections">${destinations.map(([symbol, title, key], index) => `
      <button data-action="navigate" data-page="${key}">
        ${icon(symbol)}<strong>${title}</strong><span>${[course.materials.length + ' 份', topics().length + ' 个知识点', course.attempts.length + ' 次练习', topics().length + ' 个复习任务'][index]}</span>
        ${icon('chevron-right')}
      </button>`).join('')}</div>
    <div class="page-subheading"><h2>最近对话</h2><button class="text-button" data-action="search">${icon('search')}搜索</button></div>
    ${recentConversations([course], 5)}
    <div class="page-actions"><button class="outline-button" data-action="upload" data-drop>${icon('upload')}添加资料</button></div>`,
    `<button class="primary-button" data-action="new-chat">${icon('square-pen')}新建对话</button>`);
}

function composer() {
  const material = project().materials.find(item => item.id === view.context);
  const working = current() && pending.has(current().id);
  return `<div class="composer-area">
    <form class="composer" id="composer">
      ${material ? `<div class="attachment">${icon('paperclip')}<span>${safe(material.name)}</span>${iconButton('x', '取消限定资料', 'unlink')}</div>` : ''}
      <textarea id="question" name="question" maxlength="1500" rows="2" aria-label="课程问题" placeholder="${material ? '输入关于这份资料的问题' : '输入课程问题'}">${safe(drafts.get(current()?.id || project().id))}</textarea>
      <div class="composer-tools">
        ${iconButton('paperclip', '上传学习资料', 'upload')}
        <button type="button" class="ghost-button" data-action="select-material">${icon('library-big')}<span>选择资料</span>${icon('chevron-down')}</button>
        <button type="submit" class="send-button" title="发送问题" aria-label="发送问题" ${working ? 'disabled' : ''}>${icon('arrow-up')}</button>
      </div>
    </form>
    <p class="composer-note">${StudyAPI.isRemote ? '已配置后端' : '本地资料检索'}</p>
  </div>`;
}

function emptyConversation() {
  const topic = pointById(Demo.course(project())?.defaultPoint);
  return `<header class="chat-heading"><h1>新对话</h1><p>${safe(project().name)}</p></header>
    <div class="chat-starters"><button class="outline-button" data-action="upload" data-drop>${icon('upload')}添加资料</button>
    ${topic ? `<button class="outline-button" data-action="ask-point" data-id="${topic.id}">${icon('book-open')}${topic.name}</button>` : ''}</div>`;
}

function messageMarkup(message) {
  if (message.role === 'user') return `<article class="message from-user"><div class="bubble">${safe(message.body)}</div></article>`;
  if (message.role === 'error') return `<article class="message message-error" role="status">${safe(message.body)} <button class="text-button" data-action="retry" data-id="${message.id}">重试</button></article>`;
  const point = pointById(message.pointId);
  const content = message.body.split(/(\[\d+\])/).map(part => {
    const number = part.match(/^\[(\d+)\]$/);
    const reference = number && message.citations?.find(item => item.order === Number(number[1]));
    return reference ? citationButton(reference, true) : safe(part);
  }).join('');
  return `<article class="message from-assistant">
    <div class="assistant-name">${icon('book-open')}<strong>答复</strong></div>
    <div class="answer-text">${content}</div>
    ${message.citations?.length ? `<div class="sources"><span>资料引用</span>${message.citations.map(citation => citationButton(citation)).join('')}</div>` : ''}
    ${point ? `<div class="answer-actions">
      <button class="text-button" data-action="point" data-id="${point.id}">${icon('network')}${point.name}</button>
      <button class="text-button" data-action="practice" data-id="${point.id}">${icon('target')}练一道题</button>
    </div>` : ''}
  </article>`;
}

function renderChat(scrollToEnd) {
  const conversation = current();
  const hasChat = Boolean(conversation?.messages.length);
  $('#workspace-content').innerHTML = `<div class="chat-layout ${hasChat ? 'has-chat' : 'fresh-chat'}">
    <div id="chat-scroll" class="chat-scroll">
      <div class="chat-inner ${hasChat ? 'transcript' : 'fresh-inner'}">
        ${hasChat ? conversation.messages.map(messageMarkup).join('') : emptyConversation()}
        ${conversation && pending.has(conversation.id) ? `<div class="typing" role="status"><span>正在检索资料</span><i></i><i></i><i></i></div>` : ''}
      </div>
    </div>
    ${composer()}
  </div>`;
  if (scrollToEnd) {
    const section = $('#chat-scroll');
    section.scrollTop = section.scrollHeight;
  }
}

function spanScope() {
  if (!current()) return '';
  return `<div class="scope-toggle" role="group" aria-label="查看范围">${[['project', '整个课程'], ['conversation', '当前对话']].map(([key, name]) =>
    `<button data-action="scope" data-scope="${key}" type="button" aria-pressed="${view.scope === key}">${name}</button>`).join('')}</div>`;
}

function renderSection(title, subtitle, html, actions = '') {
  $('#workspace-content').innerHTML = `<div class="page-scroll"><div class="page-inner">
    <header class="page-heading"><div><h1>${title}</h1><p>${safe(subtitle)}</p></div>${actions}</header>${html}
  </div></div>`;
}

function renderLibrary() {
  const list = project().materials;
  renderSection('资料库', project().name, `
    <div class="material-list">${list.length ? list.map(item => `
      <article class="material-row">
        <span class="item-icon ${item.kind === 'pptx' ? 'peach' : 'sage'}">${icon(item.kind === 'pptx' ? 'presentation' : 'file-text')}</span>
        <div><h2>${safe(item.name)}</h2><p>${safe(item.category)} · ${item.demo ? '示例资料' : item.chunks.length ? `${item.chunks.length} 个可检索片段` : '原件可查看'}${item.pageCount ? ` · ${item.pageCount} 张幻灯片` : ''}</p></div>
        ${iconButton('folder-open', '查看 ' + safe(item.name), 'source', `data-material="${item.id}"`)}
        ${iconButton('messages-square', '围绕此资料提问', 'use-material', `data-id="${item.id}"`)}
      </article>`).join('') : '<div class="empty-state">资料库还是空的。</div>'}</div>`,
    '<button class="primary-button" data-action="upload">' + icon('upload') + '添加资料</button>');
}

function renderGraph() {
  const points = pointsInScope();
  const selected = points.find(item => item.id === view.point) || points[0];
  const edgeBetween = (from, to) => relationships().find(edge => edge.from === from && edge.to === to);
  const relations = selected && relationships().filter(edge => (edge.from === selected.id || edge.to === selected.id)
    && points.some(item => item.id === edge.from) && points.some(item => item.id === edge.to));
  const source = project().materials.find(item => item.demo);
  const chunk = source?.chunks.find(item => item.page === selected?.page);
  renderSection('知识图谱', view.scope === 'conversation' && current() ? current().title : project().name, points.length ? `
    <div class="graph-chain" aria-label="知识点关系">${points.map((item, index) => {
      const edge = index > 0 && edgeBetween(points[index - 1].id, item.id);
      return `${edge ? `<div class="graph-connector"><span>${edge.label}</span><i></i></div>` : ''}
        <button class="graph-node ${item.color} ${item.id === selected.id ? 'active' : ''}" data-action="point" data-id="${item.id}" aria-pressed="${item.id === selected.id}">${icon(item.icon)}<strong>${safe(item.name)}</strong></button>`;
    }).join('')}</div>
    <article class="point-info">
      <h2>${safe(selected.name)}</h2><p>${safe(selected.explanation)}</p>
      ${relations.map(edge => `<div class="relation"><button class="text-button" data-action="point" data-id="${edge.from === selected.id ? edge.to : edge.from}">${safe(pointById(edge.from).name)} → ${safe(pointById(edge.to).name)}</button><p>${safe(edge.note)}</p></div>`).join('')}
      <div class="page-actions">
        <button class="primary-button" data-action="ask-point" data-id="${selected.id}">${icon('messages-square')}提问</button>
        <button class="outline-button" data-action="practice" data-id="${selected.id}">${icon('target')}练一道题</button>
        ${chunk ? `<button class="outline-button" data-action="source" data-material="${source.id}" data-chunk="${chunk.no}">${icon('book-open')}查看原文</button>` : ''}
      </div>
    </article>` : '<div class="empty-state">这个范围里还没有知识点。</div>', spanScope());
}

function renderProgress() {
  const scoped = view.scope === 'conversation' && current();
  const conversations = scoped ? [current()] : project().conversations;
  const questions = conversations.reduce((total, item) => total + item.messages.filter(message => message.role === 'user').length, 0);
  const attempts = scoped ? project().attempts.filter(item => item.conversationId === current().id) : project().attempts;
  const points = pointsInScope();
  const mastered = points.filter(item => mastery(item) >= 75).length;
  renderSection('学习档案', scoped ? current().title : project().name, `
    <div class="stats-row">
      <div><span>${icon('messages-square')}提问次数</span><strong>${questions}</strong></div>
      <div><span>${icon('target')}完成练习</span><strong>${attempts.length}</strong></div>
      <div><span>${icon('trophy')}已掌握</span><strong>${mastered}<small> / ${points.length}</small></strong></div>
    </div>
    <div class="page-subheading"><h2>知识点掌握情况</h2>${project().demo && !scoped ? '<span class="small-label">初始值为示例</span>' : ''}</div>
    ${points.length ? points.map(item => {
      const level = mastery(item);
      return `<div class="mastery-row"><button class="text-button" data-action="point" data-id="${item.id}">${safe(item.name)}</button><progress value="${level ?? 0}" max="100" aria-label="${safe(item.name)}掌握度"></progress><strong>${level == null ? '未测' : level + '%'}</strong>${iconButton('target', '练习 ' + safe(item.name), 'practice', `data-id="${item.id}"`)}</div>`;
    }).join('') : '<div class="empty-state">这个范围里还没有知识点评估。</div>'}
    <div class="page-actions"><button class="primary-button" data-action="navigate" data-page="review">${icon('scroll-text')}查看复习计划</button><button class="outline-button" data-action="leaderboard">${icon('trophy')}学习榜单</button></div>`,
    spanScope());
}

function renderReview() {
  const list = [...pointsInScope()].sort((first, second) => (mastery(first) ?? -1) - (mastery(second) ?? -1));
  renderSection('复习计划', view.scope === 'conversation' && current() ? current().title : project().name, `
    <div class="page-subheading"><h2>建议练习</h2></div>
    ${list.length ? list.map(item => {
      const level = mastery(item);
      return `<article class="review-row"><span class="item-icon ${item.color}">${icon(item.icon)}</span><div><h3>${safe(item.name)}</h3><p>${safe(item.subtitle)}</p></div><span class="small-label">${level == null ? '未测' : '掌握度 ' + level + '%'}</span><button class="outline-button" data-action="practice" data-id="${item.id}">开始练习</button></article>`;
    }).join('') : '<div class="empty-state">这个范围里还没有复习任务。</div>'}`, spanScope());
}

function render(scrollToEnd = false) {
  renderSidebar();
  renderTopbar();
  renderInspector();
  if (view.page === 'home') renderHome();
  if (view.page === 'course') renderCourse();
  if (view.page === 'chat') renderChat(scrollToEnd);
  if (view.page === 'library') renderLibrary();
  if (view.page === 'graph') renderGraph();
  if (view.page === 'progress') renderProgress();
  if (view.page === 'review') renderReview();
  renderDrawers();
}

function renderDrawers() {
  $('#shell').classList.toggle('side-closed', !view.expanded);
  $('#shell').dataset.drawer = view.drawer || '';
  $('#scrim').hidden = !view.drawer;
  const mobile = matchMedia('(max-width: 760px)').matches;
  const drawer = matchMedia('(max-width: 1100px)').matches;
  $('#sidebar').inert = mobile && view.drawer !== 'left';
  $('#inspector').inert = drawer ? view.drawer !== 'right' : !view.expanded;
  $('#sidebar-toggle')?.setAttribute('aria-expanded', String(view.drawer === 'left'));
  $('.clues-toggle')?.setAttribute('aria-expanded', String(drawer ? view.drawer === 'right' : view.expanded));
}

function showDialog(title, content) {
  $('#dialog-content').innerHTML = `<header class="dialog-header"><h2 id="dialog-title">${safe(title)}</h2>${iconButton('x', '关闭', 'close-dialog')}</header><div class="dialog-body">${content}</div>`;
  if (!$('#dialog').open) $('#dialog').showModal();
}

function closeDialog() {
  if ($('#dialog').open) $('#dialog').close();
}

async function showSource(id, number) {
  const material = project().materials.find(item => item.id === id);
  if (!material) return;
  if (material.serverOnly && !material.chunks.length) {
    const course = project();
    try { material.chunks = (await StudySync.lookupMaterial(course, material)).chunks; }
    catch (error) { return notify(error.message); }
    if (course !== project() || !course.materials.includes(material)) return;
  }
  const chunk = material.chunks.find(item => item.no === Number(number)) || material.chunks[0];
  const index = material.chunks.indexOf(chunk);
  showDialog(material.name, `
    <div class="source-heading"><strong>${safe(Materials.location(material, chunk))}</strong><span class="small-label">${material.demo ? '示例课件' : '本地文件'}</span></div>
    ${chunk ? `<div class="excerpt"><h3>${safe(chunk.title)}</h3><p>${safe(chunk.text)}</p></div>` : '<div class="empty-state">没有可预览的文本片段。</div>'}
    <div class="source-controls">
      ${index > 0 ? `<button class="outline-button" data-action="source" data-material="${id}" data-chunk="${material.chunks[index - 1].no}">上一段</button>` : ''}
      ${chunk && index < material.chunks.length - 1 ? `<button class="outline-button" data-action="source" data-material="${id}" data-chunk="${material.chunks[index + 1].no}">下一段</button>` : ''}
      ${material.demo ? '' : `<button class="outline-button" data-action="original" data-id="${id}">${icon(material.kind === 'pdf' ? 'book-open' : 'download')}${material.kind === 'pdf' ? '打开 PDF' : '下载原件'}</button>`}
      <button class="primary-button" data-action="use-material" data-id="${id}">${icon('messages-square')}围绕资料提问</button>
    </div>`);
}

async function openOriginal(id) {
  const material = project().materials.find(item => item.id === id);
  if (!material) return;
  try {
    const file = material.serverOnly ? await StudySync.original(project(), material)
      : files.get(id) || await accessFile(id).catch(() => null)
        || (material.remote ? await StudySync.original(project(), material) : null);
    if (!file) return notify('浏览器未保留原件，可以重新上传。');
    const url = URL.createObjectURL(material.kind === 'pdf' ? new Blob([file], { type: 'application/pdf' }) : file);
    const link = document.createElement('a');
    link.href = url;
    if (material.kind === 'pdf') {
      link.target = '_blank';
      link.rel = 'noopener';
    } else {
      link.download = material.name;
    }
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch { notify('浏览器暂时无法打开原件。'); }
}

function chooseMaterial() {
  showDialog('选择资料', `<div class="dialog-list">
    ${project().materials.map(item => `<button data-action="use-material" data-id="${item.id}">${icon('file-text')}<span>${safe(item.name)}</span>${icon('chevron-right')}</button>`).join('') || '<p class="subtle">这个课程还没有资料。</p>'}
    <button data-action="upload">${icon('upload')}<span>添加学习资料</span></button>
  </div>`);
}

function useMaterial(id) {
  closeDialog();
  if (view.page !== 'chat') navigate('chat');
  persistDraft();
  view.context = id;
  renderChat(false);
  $('#question').focus();
}

function beginUpload() {
  uploadTarget = project().id;
  closeDialog();
  $('#files').click();
}

async function addFiles(selected, destination) {
  if (!selected.length) return;
  const results = [];
  let lastAdded;
  parseCount++;
  renderInspector();
  closeDialog();
  notify(StudyAPI.isRemote ? '正在上传并解析资料，请稍候…' : '正在解析资料，请稍候…');
  for (const file of selected) {
    const kind = file.name.split('.').pop()?.toLowerCase();
    if (!Materials.accept.has(kind)) {
      results.push(`${file.name} 格式暂不支持`);
      continue;
    }
    if (file.size > Materials.maxFileSize || !file.size) {
      results.push(`${file.name} ${file.size ? '超过 50 MiB' : '是空文件'}`);
      continue;
    }
    try {
      const id = Demo.id();
      const { chunks, pageCount, note, knowledgePoints, category } = await StudyAPI.parseMaterial(file, kind, destination, id);
      const item = { id, name: file.name, kind, size: file.size, pageCount,
        category: category || (StudyAPI.isRemote ? '待分类' : /习题|练习|试题/.test(file.name) ? '习题' : kind === 'pptx' ? '课件' : '参考资料'),
        remote: StudyAPI.isRemote, chunks: chunks.map((chunk, index) => ({ ...chunk, no: index + 1 })), knowledgePoints };
      files.set(item.id, file);
      try { await accessFile(item.id, file); } catch { results.push(`${file.name} 原件仅在本次页面可用`); }
      destination.materials.push(item);
      Demo.extractCustomPoints(destination, item);
      lastAdded = item;
      if (note || !chunks.length) results.push(note || `${file.name} 没有可提取的文本`);
    } catch (error) {
      results.push(`${file.name} ${StudyAPI.isRemote ? error.message : '读取失败，请检查文件后重试'}`);
    }
  }
  parseCount--;
  if (lastAdded) {
    save();
    if (project().id === destination.id) {
      if (globalThis.Ocean) {
        view.point = Ocean.points(destination).find(point => point.materialId === lastAdded.id)?.id || null;
        navigate('graph', { scope: 'project', point: view.point });
      } else useMaterial(lastAdded.id);
    }
  }
  renderInspector();
  if (results.length) notify(results.join('；'));
  else if (lastAdded) notify('已添加资料。');
}

function ask(value) {
  const question = value.trim();
  if (!question || (current() && pending.has(current().id))) return;
  const course = project();
  let conversation = current();
  drafts.delete(conversation?.id || course.id);
  if (!conversation) {
    conversation = { id: Demo.id(), title: [...question].slice(0, 34).join(''), messages: [], date: new Date().toISOString() };
    course.conversations.push(conversation);
  }
  const message = Demo.message('user', question, { materialId: view.context });
  Object.assign(view, { conversation: conversation.id, page: 'chat', drawer: null });
  conversation.date = new Date().toISOString();
  conversation.messages.push(message);
  void requestAnswer(course, conversation, message);
  $('#question').focus();
}

async function requestAnswer(course, conversation, message, retryId = null) {
  pending.add(conversation.id);
  save();
  render(true);
  let reply;
  try {
    const result = await StudyAPI.getAnswer(course, conversation, message, message.materialId);
    reply = Demo.message('assistant', result.body, result);
  } catch (error) {
    reply = Demo.message('error', error.message || '答复暂时不可用，请稍后重试。', { replyTo: message.id });
  }
  const index = retryId ? conversation.messages.findIndex(item => item.id === retryId) : -1;
  if (index >= 0) conversation.messages.splice(index, 1, reply);
  else conversation.messages.push(reply);
  pending.delete(conversation.id);
  save();
  if (current()?.id === conversation.id && view.page === 'chat') {
    const wasFocused = document.activeElement === $('#question');
    const scroll = $('#chat-scroll');
    const atEnd = scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop < 90;
    const oldTop = scroll.scrollTop;
    persistDraft();
    render(atEnd);
    if (!atEnd) $('#chat-scroll').scrollTop = oldTop;
    if (wasFocused) $('#question').focus({ preventScroll: true });
  }
}

function projectPicker() {
  showDialog('新建课程', `<form id="project-form" class="fields">
      <label for="project-name">课程名称</label><input id="project-name" name="name" maxlength="40" required autofocus>
      <label for="project-subject">学科</label><input id="project-subject" name="subject" list="subjects" maxlength="20" required>
      <datalist id="subjects">${[...new Set(state.projects.map(item => item.subject))].map(subject => `<option value="${safe(subject)}"></option>`).join('')}</datalist>
      <div class="page-actions"><button class="primary-button" type="submit">创建课程</button></div></form>`);
}

function switchProject(id, conversation = null) {
  persistDraft();
  state.projectId = id;
  Object.assign(view, { page: conversation ? 'chat' : 'course', conversation, scope: 'project', context: null, point: null, drawer: null });
  closeDialog();
  save();
  render();
}

function searchResults() {
  const query = $('#history-query').value.trim().toLowerCase();
  const topic = $('#history-topic').value;
  const period = Number($('#history-period').value);
  const rows = project().conversations.filter(item => {
    const matches = item.messages.find(message => message.body.toLowerCase().includes(query));
    return (!query || item.title.toLowerCase().includes(query) || matches)
      && (!topic || item.messages.some(message => message.pointId === topic))
      && (!period || Date.now() - Date.parse(item.date) <= period * 86400000);
  }).sort((first, second) => second.date.localeCompare(first.date));
  $('#history-results').innerHTML = rows.length ? rows.map(item => `
    <button data-action="conversation" data-id="${item.id}">${icon(item.archived ? 'archive' : 'messages-square')}<span><strong>${safe(item.title)}</strong><small>${safe(item.messages.find(message => query && message.body.toLowerCase().includes(query))?.body.slice(0, 60) || (item.archived ? '已归档 · ' : '') + day(item.date))}</small></span>${icon('chevron-right')}</button>`).join('')
    : '<div class="empty-state">没有匹配的历史对话。</div>';
}

function search() {
  showDialog('搜索历史对话', `<div class="search-field">${icon('search')}<input id="history-query" type="search" aria-label="搜索关键词" placeholder="按关键词搜索" autofocus></div>
    <div class="search-filters">
      <label>时间<select id="history-period"><option value="0">全部时间</option><option value="1">过去 24 小时</option><option value="7">近 7 天</option><option value="30">近 30 天</option></select></label>
      <label>知识点<select id="history-topic"><option value="">全部知识点</option>${topics().map(point => `<option value="${point.id}">${point.name}</option>`).join('')}</select></label>
    </div><div class="dialog-list search-results" id="history-results"></div>`);
  searchResults();
  $('#history-query').focus();
}

function leaderboard() {
  const rankings = topics().map(point => ({
    point, level: mastery(point, 'project'), attempts: project().attempts.filter(item => item.pointId === point.id).length,
  })).sort((first, second) => (second.level ?? -1) - (first.level ?? -1) || second.attempts - first.attempts);
  showDialog('学习榜单', `
    <p class="subtle">个人知识点排名 · 按掌握度排序</p>
    <div class="ranking-list">${rankings.length ? rankings.map(({ point, level, attempts }, index) => `
      <button data-action="point" data-id="${point.id}"><span class="rank rank-${index + 1}">${index + 1}</span><span><strong>${point.name}</strong><small>${attempts} 次练习</small></span><strong>${level == null ? '未测' : level + '%'}</strong></button>`).join('') : '<div class="empty-state">暂无知识点可排名。</div>'}</div>`);
}

function practice(id) {
  const list = pointsInScope();
  const point = pointById(id) || [...list].sort((first, second) => (mastery(first) ?? -1) - (mastery(second) ?? -1))[0];
  if (!point || !project().demo) return notify('这个课程还没有可用的练习题。');
  showDialog('练习 · ' + point.name, `<form id="practice-form" data-id="${point.id}">
    <fieldset><legend>${point.question}</legend>
      ${point.options.map((option, index) => `<label class="quiz-option"><input type="radio" name="answer" value="${index}" required><span>${option}</span></label>`).join('')}
    </fieldset><div class="page-actions"><button type="submit" class="primary-button">提交答案</button></div>
  </form>`);
}

function submitAttempt(form) {
  const item = pointById(form.dataset.id);
  const choice = new FormData(form).get('answer');
  if (!item || choice == null) return;
  const correct = Number(choice) === item.correct;
  project().attempts.push({ pointId: item.id, conversationId: current()?.id || null, correct, date: new Date().toISOString() });
  persistDraft();
  save();
  render();
  showDialog(correct ? '答对了！' : '再看一眼解析', `
    <div class="feedback ${correct ? 'sage' : 'peach'}"><strong>${correct ? icon('check') : icon('lightbulb')}${correct ? '已记录本次练习' : '这次的答案'}</strong><p>${item.feedback}</p></div>
    <div class="page-actions"><button class="primary-button" data-action="close-dialog">完成</button><button class="outline-button" data-action="navigate" data-page="progress">看学习档案</button></div>`);
}

function conversationMenu() {
  const item = current();
  if (!item) return;
  showDialog('对话选项', `<div class="dialog-list">
    <button data-action="pin">${icon('pin')}<span>${item.pinned ? '取消置顶' : '置顶对话'}</span></button>
    <button data-action="archive">${icon(item.archived ? 'rotate-ccw' : 'archive')}<span>${item.archived ? '恢复对话' : '归档对话'}</span></button>
    <button data-action="view-scope" data-page="progress">${icon('chart-no-axes-column-increasing')}<span>查看本对话的学习档案</span></button>
    <button data-action="view-scope" data-page="graph">${icon('network')}<span>查看本对话的知识图谱</span></button>
  </div>`);
}

const actions = {
  home: () => navigate('home', { conversation: null, point: null, scope: 'project' }),
  'new-chat': startChat,
  subject: ({ index }) => {
    view.subject = ['', ...new Set(state.projects.map(item => item.subject))][Number(index)] || '';
    renderHome();
    document.querySelector(`.subject-filters [data-index="${index}"]`)?.focus();
  },
  'pet-settings': () => showDialog('桌宠设置', `<form id="pet-form" class="fields">
    <label for="pet-name">名字</label><input id="pet-name" name="name" maxlength="24" value="${safe(state.petName)}" placeholder="可留空" autofocus>
    <div class="page-actions"><button class="primary-button" type="submit">保存</button></div></form>`),
  search,
  projects: projectPicker,
  'set-project': ({ id }) => switchProject(id),
  navigate: ({ page }) => { closeDialog(); navigate(page); },
  conversation: ({ id, project: courseId }) => {
    if (courseId && courseId !== project().id) {
      switchProject(courseId, id);
      return;
    }
    closeDialog();
    view.context = null;
    navigate('chat', { conversation: id, point: null, scope: 'project' });
  },
  point: ({ id }) => {
    closeDialog();
    const scope = pointsInScope().some(point => point.id === id) ? view.scope : 'project';
    navigate('graph', { point: id, scope });
  },
  'ask-point': ({ id }) => {
    view.context = null;
    ask('解释「' + pointById(id).name + '」');
  },
  sidebar: () => { view.drawer = 'left'; renderDrawers(); },
  inspector: () => {
    if (matchMedia('(max-width: 1100px)').matches) view.drawer = view.drawer === 'right' ? null : 'right';
    else view.expanded = !view.expanded;
    renderDrawers();
  },
  'close-inspector': () => {
    view.drawer = null;
    view.expanded = false;
    renderDrawers();
    $('.clues-toggle')?.focus();
  },
  'close-drawer': () => { view.drawer = null; renderDrawers(); },
  'close-dialog': closeDialog,
  upload: beginUpload,
  original: ({ id }) => void openOriginal(id),
  'select-material': chooseMaterial,
  'use-material': ({ id }) => useMaterial(id),
  unlink: () => { persistDraft(); view.context = null; renderChat(false); $('#question').focus(); },
  retry: ({ id }) => {
    const conversation = current();
    if (!conversation || pending.has(conversation.id)) return;
    const failed = conversation.messages.find(item => item.id === id);
    const message = conversation.messages.find(item => item.id === failed?.replyTo);
    if (message) {
      persistDraft();
      void requestAnswer(project(), conversation, message, id);
    }
  },
  source: ({ material, chunk }) => showSource(material, chunk),
  leaderboard,
  practice: ({ id }) => practice(id),
  scope: ({ scope }) => navigate(view.page, { scope }),
  'view-scope': ({ page }) => { closeDialog(); navigate(page, { scope: 'conversation' }); },
  'conversation-menu': conversationMenu,
  pin: () => { current().pinned = !current().pinned; save(); closeDialog(); renderSidebar(); },
  archive: () => {
    current().archived = !current().archived;
    save();
    closeDialog();
    if (current().archived) startChat();
    else renderSidebar();
  },
};

document.addEventListener('click', event => {
  const { dataset } = event.target.closest('[data-action]') || {};
  if (dataset) actions[dataset.action]?.(dataset);
  if (event.target === $('#dialog')) closeDialog();
});

document.addEventListener('submit', async event => {
  const form = event.target;
  event.preventDefault();
  if (form.id === 'composer') ask($('#question').value);
  if (form.id === 'practice-form') submitAttempt(form);
  if (form.id === 'project-form') {
    const name = $('#project-name').value.trim();
    const subject = $('#project-subject').value.trim();
    if (!name || !subject) return notify('请填写课程名称和学科。');
    if (state.projects.some(item => item.name === name && item.subject === subject)) return notify('该学科已有同名课程。');
    const id = Demo.id();
    const course = { id, name, subject, conversations: [], materials: [], attempts: [] };
    const submitter = event.submitter || form.querySelector('[type="submit"]');
    if (submitter) submitter.disabled = true;
    try { await StudySync.saveCourse(course); }
    catch (error) { return notify(error.message); }
    finally { if (submitter) submitter.disabled = false; }
    state.projects.push(course);
    switchProject(id);
  }
  if (form.id === 'pet-form') {
    state.petName = $('#pet-name').value.trim();
    save();
    closeDialog();
    renderInspector();
    $('#inspector [data-action="pet-settings"]').focus();
  }
});

document.addEventListener('keydown', event => {
  if (event.isComposing || event.keyCode === 229) return;
  if (event.target.id === 'question' && event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    $('#composer').requestSubmit();
  }
  if (event.key === 'Escape' && !$('#dialog').open && view.drawer) actions['close-drawer']();
});

document.addEventListener('input', event => {
  if (event.target.id === 'history-query') searchResults();
});
document.addEventListener('change', event => {
  if (event.target.matches('#history-period, #history-topic')) searchResults();
});

$('#files').addEventListener('change', event => {
  const destination = state.projects.find(item => item.id === uploadTarget) || project();
  void addFiles([...event.target.files], destination);
  event.target.value = '';
});

document.addEventListener('dragover', event => {
  if (!event.dataTransfer.types.includes('Files')) return;
  event.preventDefault();
  const target = event.target.closest('[data-drop]');
  if (target) target.classList.add('dragging');
  event.dataTransfer.dropEffect = target ? 'copy' : 'none';
});
document.addEventListener('dragleave', event => {
  const target = event.target.closest('[data-drop]');
  if (target && !target.contains(event.relatedTarget)) target.classList.remove('dragging');
});
document.addEventListener('drop', event => {
  if (!event.dataTransfer.types.includes('Files')) return;
  event.preventDefault();
  const target = event.target.closest('[data-drop]');
  if (!target) return;
  target.classList.remove('dragging');
  void addFiles([...event.dataTransfer.files], project());
});

for (const width of [760, 1100]) {
  matchMedia(`(max-width: ${width}px)`).addEventListener('change', () => {
    view.drawer = null;
    renderDrawers();
  });
}

$('#brand-icon').innerHTML = icon('book-open');
$('#workspace-mode').textContent = StudyAPI.isRemote ? '已配置后端' : '本地工作区';
render();
