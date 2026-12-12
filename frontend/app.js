'use strict';

const $ = selector => document.querySelector(selector);
const safe = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[ch]);
const icon = name => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${iconPaths[name] || ''}</svg>`;
const iconButton = (name, label, action, attrs = '') =>
  `<button type="button" class="icon-button" data-action="${action}" aria-label="${label}" title="${label}" ${attrs}>${icon(name)}</button>`;
const day = value => new Date(value).toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' });
const storageKey = 'lili-study-v1';

function readState() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (saved?.version === 1 && Array.isArray(saved.projects) && saved.projects.some(p => p.id === saved.projectId)) {
      return Demo.migrate(saved);
    }
  } catch { /* fallback to fresh seed */ }
  return Demo.seed();
}

const state = readState();
const project = () => state.projects.find(item => item.id === state.projectId) || state.projects[0];
const current = () => project()?.conversations.find(item => item.id === view.conversation);
const topics = (course = project()) => Demo.allPoints(course);
const relationships = (course = project()) => Demo.allEdges(course);
const pointById = (id, course = project()) => Demo.point(course, id);

const view = {
  page: 'home',
  subject: '',
  conversation: null,
  point: null,
  scope: 'project',
  context: null,
  drawer: null,
  leftClosed: false,
  expanded: true,
  rankTab: 'courses',
};

const drafts = new Map();
const pending = new Set();
const files = new Map();
const streaming = new Map(); // messageId -> current displayed text
let toastTimer;
let uploadTarget;
let parseCount = 0;
let databasePromise;
let splashTimer;

/* ==========================================================================
   Persistence (localStorage + IndexedDB for uploaded original files)
   ========================================================================== */
function fileDatabase() {
  if (!databasePromise) {
    databasePromise = new Promise((resolve, reject) => {
      const request = indexedDB.open('lili-study-originals', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('files');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });
  }
  return databasePromise;
}

async function accessFile(id, file) {
  const database = await fileDatabase();
  return new Promise((resolve, reject) => {
    const tx = database.transaction('files', file ? 'readwrite' : 'readonly');
    const store = tx.objectStore('files');
    const request = file ? store.put(file, id) : store.get(id);
    tx.oncomplete = () => resolve(request.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(globalThis.StudySync?.keepLocal() || state));
  } catch {
    notify('浏览器存储空间已满，近期操作仅保留在当前页面。');
  }
}

function notify(message) {
  const toast = $('#toast');
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 4000);
}

/* ==========================================================================
   Theme & Splash Screen
   ========================================================================== */
function applyTheme(nextTheme) {
  const theme = nextTheme === 'dark' ? 'dark' : 'light';
  state.theme = theme;
  document.documentElement.setAttribute('data-theme', theme);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = theme === 'dark' ? '#0b0b0d' : '#ffffff';
  save();
}

function hideSplash() {
  clearTimeout(splashTimer);
  const splash = $('#splash-screen');
  if (!splash || splash.classList.contains('splash-leave')) return;
  splash.classList.add('splash-leave');
  setTimeout(() => { splash.hidden = true; }, 440);
  try { sessionStorage.setItem('study-splash-seen', '1'); } catch {}
}

function showSplash(force = false) {
  const splash = $('#splash-screen');
  if (!splash) return;
  const alreadySeen = (() => {
    try { return sessionStorage.getItem('study-splash-seen') === '1'; } catch { return false; }
  })();
  if (!force && alreadySeen) {
    splash.hidden = true;
    splash.classList.add('splash-leave');
    return;
  }
  splash.hidden = false;
  splash.classList.remove('splash-leave');
  clearTimeout(splashTimer);
  splashTimer = setTimeout(hideSplash, 1850);
}

/* ==========================================================================
   Story XP, Mastery & Achievements Calculations
   ========================================================================== */
function mastery(point, scope = view.scope, course = project()) {
  return StudyProgress.mastery(point, course.attempts, scope === 'conversation' ? current()?.id : null);
}

function courseMasteryAvg(course) {
  const pts = topics(course);
  if (!pts.length) return 0;
  const total = pts.reduce((sum, pt) => sum + (mastery(pt, 'project', course) || 0), 0);
  return Math.round(total / pts.length);
}

function computeStudyStats() {
  const totalQuestions = state.projects.reduce((sum, p) =>
    sum + p.conversations.reduce((cSum, c) => cSum + c.messages.filter(m => m.role === 'user').length, 0), 0);
  const totalMaterials = state.projects.reduce((sum, p) => sum + p.materials.length, 0);
  const uploadedMaterials = state.projects.reduce((sum, p) => sum + p.materials.filter(m => !m.demo).length, 0);
  const totalAttempts = state.projects.reduce((sum, p) => sum + p.attempts.length, 0);
  const correctAttempts = state.projects.reduce((sum, p) => sum + p.attempts.filter(a => a.correct).length, 0);
  const allPts = state.projects.flatMap(p => topics(p).map(pt => ({ course: p, pt, level: mastery(pt, 'project', p) || 0 })));
  const masteredCount = allPts.filter(x => x.level >= 75).length;

  const xp = totalQuestions * 15
    + uploadedMaterials * 45
    + totalAttempts * 25
    + correctAttempts * 15
    + masteredCount * 30
    + (state.petName ? 20 : 0)
    + (state.stats?.citationsViewed || 0) * 8;

  let story = Demo.storyChapters[0];
  let nextChapter = Demo.storyChapters[1] || null;
  for (let i = 0; i < Demo.storyChapters.length; i++) {
    if (xp >= Demo.storyChapters[i].minXp) {
      story = Demo.storyChapters[i];
      nextChapter = Demo.storyChapters[i + 1] || null;
    }
  }

  const subjectsCovered = new Set(state.projects.filter(p => p.conversations.length > 0).map(p => p.subject)).size;
  const achievements = [
    {
      id: 'name-pet',
      icon: 'sparkles',
      tone: 'coral',
      title: '命名仪式',
      desc: '为你的桌面学习伙伴取一个专属名字',
      unlocked: Boolean(state.petName),
    },
    {
      id: 'feed-pet',
      icon: 'upload',
      tone: 'cobalt',
      title: '初次召唤',
      desc: '上传或拖入第一份课程资料（PPTX/DOCX/PDF/MD）',
      unlocked: uploadedMaterials > 0 || (state.stats?.filesFedToPet || 0) > 0,
    },
    {
      id: 'cite-check',
      icon: 'book-open',
      tone: 'amber',
      title: '溯源侦探',
      desc: '点击问答中的角标查看一次课件原文定位',
      unlocked: (state.stats?.citationsViewed || 0) > 0,
    },
    {
      id: 'quiz-pass',
      icon: 'check-circle',
      tone: 'emerald',
      title: '薄弱点克星',
      desc: '在自测训练中答对至少 1 道巩固题目',
      unlocked: correctAttempts > 0,
    },
    {
      id: 'graph-nav',
      icon: 'network',
      tone: 'cobalt',
      title: '星图织网者',
      desc: '进入知识图谱探索概念间的前后依赖关系',
      unlocked: (state.stats?.graphExplored || 0) > 0,
    },
    {
      id: 'multi-subject',
      icon: 'graduation-cap',
      tone: 'amber',
      title: '多学科探索者',
      desc: '在 2 个及以上不同学科课程中开启学习对话',
      unlocked: subjectsCovered >= 2,
    },
  ];

  return {
    totalQuestions,
    totalMaterials,
    uploadedMaterials,
    totalAttempts,
    correctAttempts,
    accuracy: totalAttempts ? Math.round((correctAttempts / totalAttempts) * 100) : null,
    masteredCount,
    totalPointsCount: allPts.length,
    xp,
    story,
    nextChapter,
    achievements,
    unlockedCount: achievements.filter(a => a.unlocked).length,
  };
}

/* ==========================================================================
   Navigation & Formatting Helpers
   ========================================================================== */
function persistDraft() {
  if ($('#question')) drafts.set(current()?.id || project().id, $('#question').value);
}

function navigate(page, { conversation = view.conversation, point = view.point, scope = view.scope } = {}) {
  persistDraft();
  if (page === 'graph') {
    state.stats.graphExplored = (state.stats.graphExplored || 0) + 1;
    save();
  }
  Object.assign(view, { page, conversation, point, scope, drawer: null });
  render();
}

function startChat() {
  view.context = null;
  navigate('chat', { conversation: null, point: null, scope: 'project' });
}

function pointsInScope() {
  const graph = view.page === 'graph' && globalThis.StudySync?.graphFor(project());
  if (graph) return graph.points;
  if (view.scope !== 'conversation' || !current()) return topics();
  const ids = new Set(current().messages.map(m => m.pointId).filter(Boolean));
  return topics().filter(pt => ids.has(pt.id));
}

function latestAnswer() {
  return current()?.messages.findLast(m => m.role === 'assistant');
}

function materialDetails(citation) {
  const material = project().materials.find(item => item.id === citation.materialId);
  const chunk = material?.chunks.find(item => item.no === citation.chunkNo);
  return { material, chunk };
}

function citationButton(citation, compact = false) {
  const { material, chunk } = materialDetails(citation);
  if (!material || !chunk) {
    if (!citation?.quoted) return '';
    const label = citation.remoteTitle || `片段 #${citation.chunkNo || 1}`;
    const attrs = `data-action="remote-source" data-title="${safe(label)}" data-quoted="${safe(citation.quoted)}"`;
    if (compact) return `<button class="reference-number" type="button" ${attrs} title="${safe(label)}">${citation.order}</button>`;
    return `<button class="reference-link" type="button" ${attrs} title="${safe(label)}">${icon('book-open')}<span>[${citation.order}] ${safe(label)}</span>${icon('arrow-up-right')}</button>`;
  }
  const titleAttr = `${safe(material.name)} · ${safe(Materials.location(material, chunk))}`;
  if (compact) {
    return `<button class="reference-number" type="button" data-action="source" data-material="${material.id}" data-chunk="${chunk.no}" title="${titleAttr}">${citation.order}</button>`;
  }
  return `<button class="reference-link" type="button" data-action="source" data-material="${material.id}" data-chunk="${chunk.no}" title="${titleAttr}">${icon('book-open')}<span>[${citation.order}] ${safe(Materials.location(material, chunk))}</span>${icon('arrow-up-right')}</button>`;
}

// Structured Markdown-lite formatting for AI answers (bold, inline code, bullet lists, inline [1] citations)
function formatAnswerBody(rawText, citations) {
  const renderInline = str => {
    const tokens = str.split(/(\[\d+\]|\*\*[^*]+\*\*|`[^`]+`)/g);
    return tokens.map(part => {
      const citeMatch = part.match(/^\[(\d+)\]$/);
      if (citeMatch) {
        const ref = citations?.find(item => item.order === Number(citeMatch[1]));
        return ref ? citationButton(ref, true) : safe(part);
      }
      const boldMatch = part.match(/^\*\*([^*]+)\*\*$/);
      if (boldMatch) return `<strong>${safe(boldMatch[1])}</strong>`;
      const codeMatch = part.match(/^`([^`]+)`$/);
      if (codeMatch) return `<code>${safe(codeMatch[1])}</code>`;
      return safe(part);
    }).join('');
  };

  const blocks = String(rawText || '').split(/\n{2,}/);
  return blocks.map(block => {
    const lines = block.split('\n').filter(Boolean);
    if (lines.every(line => /^[-•]\s+/.test(line.trim()))) {
      return `<ul>${lines.map(line => `<li>${renderInline(line.trim().replace(/^[-•]\s+/, ''))}</li>`).join('')}</ul>`;
    }
    return `<p>${lines.map(renderInline).join('<br>')}</p>`;
  }).join('');
}

const courseDestinations = [
  ['messages-square', 'AI 答疑对话', 'chat'],
  ['library-big', '教学资料库', 'library'],
  ['network', '知识图谱', 'graph'],
  ['chart-no-axes-column-increasing', '学习档案', 'progress'],
  ['scroll-text', '复习计划', 'review'],
];

/* ==========================================================================
   Sidebar & Topbar Rendering
   ========================================================================== */
function renderSidebar() {
  const activeCourse = project();
  const conversations = activeCourse.conversations
    .filter(item => !item.archived)
    .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || b.date.localeCompare(a.date));
  const inCourseView = view.page !== 'home' && view.page !== 'leaderboard';

  $('#sidebar-content').innerHTML = `
    <button type="button" class="sidebar-cta" data-action="new-chat">
      <span>${icon('square-pen')}新建答疑对话</span>
      <kbd>⌘K</kbd>
    </button>

    <div class="sidebar-group">
      <div class="nav-stack">
        <button type="button" class="nav-item ${view.page === 'home' ? 'chosen' : ''}" data-action="home">
          ${icon('home')}<span class="nav-label">全部课程</span><span class="nav-count">${state.projects.length}</span>
        </button>
        <button type="button" class="nav-item ${view.page === 'leaderboard' ? 'chosen' : ''}" data-action="navigate" data-page="leaderboard">
          ${icon('trophy')}<span class="nav-label">学习榜单与成长</span>
        </button>
      </div>
    </div>

    <div class="sidebar-group">
      <div class="group-heading">
        <h2>多学科课程</h2>
        <div class="group-heading-actions">
          ${iconButton('plus', '新建课程', 'projects')}
        </div>
      </div>
      <div class="nav-stack">
        ${state.projects.map(c => {
          const info = Demo.course(c);
          const isCurrent = inCourseView && c.id === activeCourse.id;
          return `<button type="button" class="nav-item ${isCurrent ? 'course-active' : ''}" data-action="set-project" data-id="${c.id}">
            <span class="course-dot tone-${info?.tone || 'cobalt'}">${icon(info?.icon || 'book-open')}</span>
            <span class="nav-label" title="${safe(c.name)}">${safe(c.name)}</span>
            <span class="nav-count">${safe(c.subject)}</span>
          </button>`;
        }).join('')}
      </div>
    </div>

    ${inCourseView ? `
      <div class="sidebar-group">
        <div class="group-heading"><h2>当前课程功能</h2></div>
        <nav class="nav-stack" aria-label="当前课程功能">
          ${courseDestinations.map(([sym, label, page]) => `
            <button type="button" class="nav-item ${view.page === page ? 'chosen' : ''}" data-action="navigate" data-page="${page}">
              ${icon(sym)}<span class="nav-label">${label}</span>
            </button>`).join('')}
        </nav>
      </div>

      <div class="sidebar-group">
        <div class="group-heading">
          <h2>历史对话</h2>
          <div class="group-heading-actions">
            ${iconButton('search', '搜索历史对话 (⌘K)', 'search')}
            ${iconButton('plus', '新建对话', 'new-chat')}
          </div>
        </div>
        <div class="nav-stack">
          ${conversations.length
            ? conversations.slice(0, 8).map(item => `
              <button type="button" class="nav-item ${view.page === 'chat' && current()?.id === item.id ? 'chosen' : ''}" data-action="conversation" data-id="${item.id}" title="${safe(item.title)}">
                ${icon(item.pinned ? 'pin' : 'messages-square')}
                <span class="nav-label">${safe(item.title)}</span>
              </button>`).join('')
            : '<p class="sidebar-empty">暂无对话，点击上方发起提问</p>'}
        </div>
      </div>` : ''}`;

  $('#user-nickname').textContent = state.user?.nickname || '学习探索者';
  $('#user-avatar').textContent = (state.user?.nickname || '学').slice(0, 1);
  $('#workspace-mode').textContent = StudyAPI.isRemote ? '已连接后端 API' : '离线 Mock 模式';
}

function renderTopbar() {
  const activeCourse = project();
  const isDark = state.theme === 'dark';
  const pageTitle = view.page === 'home'
    ? '全部课程'
    : view.page === 'leaderboard'
      ? '学习榜单与成长'
      : view.page === 'course'
        ? ''
        : view.page === 'chat'
          ? (current()?.title || '新对话')
          : (courseDestinations.find(([, , p]) => p === view.page)?.[1] || '');

  const crumbHtml = (view.page === 'home' || view.page === 'leaderboard')
    ? `<strong>${safe(pageTitle)}</strong>`
    : `<button type="button" data-action="home">全部课程</button>
       ${icon('chevron-right')}
       <button type="button" data-action="set-project" data-id="${activeCourse.id}">${safe(activeCourse.name)}</button>
       ${pageTitle ? icon('chevron-right') + `<strong>${safe(pageTitle)}</strong>` : ''}`;

  $('#topbar').innerHTML = `
    ${iconButton('panel-left', '展开侧边栏', 'toggle-sidebar', 'class="icon-button sidebar-open-btn"')}
    <div class="breadcrumb">${crumbHtml}</div>
    <div class="top-actions">
      ${iconButton('search', '搜索历史对话 (⌘K)', 'search')}
      ${iconButton(isDark ? 'sun' : 'moon', isDark ? '切换纯净白昼模式' : '切换极简暗黑模式', 'toggle-theme')}
      ${current() && view.page === 'chat' ? iconButton('ellipsis', '对话管理选项', 'conversation-menu') : ''}
      <button type="button" class="ghost-button clues-toggle" data-action="inspector" aria-expanded="${view.expanded}">
        ${icon('panel-right')}<span>${view.page === 'home' || view.page === 'leaderboard' ? '学习概览' : '学习线索'}</span>
      </button>
    </div>`;
}

/* ==========================================================================
   Right Inspector (学习线索 · Clear Clue Trail)
   ========================================================================== */
function renderInspector() {
  const stats = computeStudyStats();
  if (view.page === 'home' || view.page === 'leaderboard') {
    $('#inspector').innerHTML = `
      <div class="inspector-heading">
        <h2>${icon('sparkles')}学习概览</h2>
        ${iconButton('panel-right-close', '收起侧栏', 'close-inspector')}
      </div>
      <div class="inspector-body">
        <section class="overview-metrics" aria-label="核心学习数据">
          <div class="metric-mini"><strong>${state.projects.length}</strong><span>门课程</span></div>
          <div class="metric-mini"><strong>${stats.totalMaterials}</strong><span>份资料</span></div>
          <div class="metric-mini"><strong>${stats.xp}</strong><span>成长 XP</span></div>
        </section>

        <section class="side-progress-card">
          <div class="section-heading">
            <h3>${icon('trophy')}全学科掌握率</h3>
            <button type="button" class="text-button" data-action="navigate" data-page="leaderboard">看榜单 ${icon('chevron-right')}</button>
          </div>
          <div class="progress-caption">
            <span>已精通知识点</span>
            <strong>${stats.masteredCount}<span> / ${stats.totalPointsCount}</span></strong>
          </div>
          <div class="progress-track">
            <div class="progress-fill fill-cobalt" style="width:${stats.totalPointsCount ? Math.round((stats.masteredCount / stats.totalPointsCount) * 100) : 0}%"></div>
          </div>
          <p class="subtle" style="font-size:12px">${safe(stats.story.title)} · 已解锁 ${stats.unlockedCount}/${stats.achievements.length} 枚成长徽章</p>
        </section>

        <section>
          <div class="section-heading"><h3>${icon('clock')}最近对话</h3></div>
          ${recentConversations(state.projects, 5)}
        </section>
      </div>`;
    return;
  }

  const activeCourse = project();
  const answer = latestAnswer();
  const activePoint = pointById(view.page === 'graph' ? view.point : answer?.pointId);
  const rows = topics();
  const details = Demo.course(activeCourse);
  const suggested = activePoint || pointById(details?.defaultPoint) || rows[0];
  const sample = activeCourse.materials.find(item => item.demo) || activeCourse.materials[0];
  const fallbackChunk = sample?.chunks.find(c => c.page === suggested?.page) || sample?.chunks[0];
  const reference = view.page === 'chat' && answer?.citations?.length
    ? answer.citations[0]
    : (sample && fallbackChunk ? { materialId: sample.id, chunkNo: fallbackChunk.no, order: 1 } : null);
  const mastered = rows.filter(pt => (mastery(pt, 'project') || 0) >= 75).length;
  const pct = rows.length ? Math.round((mastered / rows.length) * 100) : 0;

  $('#inspector').innerHTML = `
    <div class="inspector-heading">
      <h2>${icon('compass')}学习线索</h2>
      ${iconButton('panel-right-close', '收起学习线索', 'close-inspector')}
    </div>
    <div class="inspector-body">
      <section>
        <div class="section-heading">
          <h3>${icon('network')}${activePoint ? '当前概念上下游' : '课程知识路径'}</h3>
          ${rows.length ? `<button type="button" class="text-button" data-action="navigate" data-page="graph">完整图谱 ${icon('arrow-up-right')}</button>` : ''}
        </div>
        ${rows.length ? `
          <ol class="trail-list">
            ${rows.map((item, idx) => {
              const lv = mastery(item, 'project');
              const isCur = item.id === suggested?.id;
              const edge = relationships().find(e => e.from === item.id && e.to === rows[idx + 1]?.id);
              return `<li class="trail-node-wrap">
                <button type="button" class="trail-item ${isCur ? 'trail-current' : ''}" data-action="point" data-id="${item.id}" aria-current="${isCur ? 'true' : 'false'}">
                  <span class="trail-icon tone-${item.tone || 'cobalt'}">${icon(item.icon || 'book-open')}</span>
                  <span class="trail-copy">
                    <strong>${safe(item.name)}</strong>
                    <small>${safe(item.subtitle)}</small>
                  </span>
                  <span class="trail-pct">${lv == null ? '待学' : lv + '%'}</span>
                </button>
                ${rows[idx + 1] ? `<span class="trail-edge">${safe(edge?.label || '衔接推进')}</span>` : ''}
              </li>`;
            }).join('')}
          </ol>`
          : `<div class="empty-state" style="padding:16px">拖入 PPT / 文档给右下角小搭子，自动为你生成课程线索。</div>`}

        ${reference ? `
          <div class="side-source-card">
            <div class="side-source-head">
              <span>${view.page === 'chat' && answer ? '本轮问答原文溯源' : '推荐对照课件'}</span>
              <span>点击定位原页</span>
            </div>
            ${citationButton(reference)}
          </div>` : ''}
      </section>

      <section class="side-progress-card">
        <div class="section-heading">
          <h3>${icon('trophy')}本课掌握进度</h3>
          <button type="button" class="text-button" data-action="navigate" data-page="leaderboard">榜单 ${icon('chevron-right')}</button>
        </div>
        <div class="progress-caption">
          <span>已精通概念</span>
          <strong>${mastered}<span> / ${rows.length}</span></strong>
        </div>
        <div class="progress-track">
          <div class="progress-fill fill-emerald" style="width:${pct}%"></div>
        </div>
      </section>
    </div>`;
}

function recentConversations(courses, limit) {
  const records = courses
    .flatMap(c => c.conversations.filter(item => !item.archived && item.messages.length).map(item => ({ item, course: c })))
    .sort((a, b) => b.item.date.localeCompare(a.item.date))
    .slice(0, limit);
  if (!records.length) return '<p class="subtle">暂无最近对话</p>';
  return `<div class="activity-list">${records.map(({ item, course }) => `
    <button type="button" class="activity-row" data-action="conversation" data-id="${item.id}" data-project="${course.id}">
      ${icon(item.pinned ? 'pin' : 'messages-square')}
      <span class="activity-row-body">
        <strong>${safe(item.title)}</strong>
        <small>${safe(courses.length > 1 ? course.name + ' · ' : '')}${day(item.date)} · ${item.messages.length} 条消息</small>
      </span>
      ${icon('chevron-right')}
    </button>`).join('')}</div>`;
}

/* ==========================================================================
   Workspace Pages
   ========================================================================== */
function renderSection(title, subtitle, html, actions = '') {
  $('#workspace-content').innerHTML = `
    <div class="page-scroll">
      <div class="page-inner">
        <header class="page-heading">
          <div><h1>${title}</h1><p>${safe(subtitle)}</p></div>
          <div class="page-heading-actions">${actions}</div>
        </header>
        ${html}
      </div>
    </div>`;
}

function renderHome() {
  const stats = computeStudyStats();
  const subjects = [...new Set(state.projects.map(item => item.subject))];
  const filtered = state.projects.filter(item => !view.subject || item.subject === view.subject);
  const filters = [['', '全部学科'], ...subjects.map(s => [s, s])];
  const petLabel = state.petName || '你的学习伙伴';

  renderSection(
    '我的课程空间',
    `共 ${state.projects.length} 门课程 · 支持多学科资料整理、问答溯源与知识图谱`,
    `
      <section class="story-banner">
        <div class="story-banner-main">
          <span class="story-kicker">${icon('sparkles')}${safe(stats.story.title)}</span>
          <h2>和${safe(petLabel)}一起点亮知识线索</h2>
          <p>${safe(stats.story.subtitle)} 把 PPT 或讲义直接拖到右下角伙伴身上即可召唤答疑。</p>
        </div>
        <div class="story-banner-meta">
          <div class="story-stat-pill"><strong>${stats.xp}</strong><small>累计成长 XP</small></div>
          <div class="story-stat-pill"><strong>${state.stats?.streakDays || 1} 天</strong><small>连续自习</small></div>
          <button type="button" class="outline-button" data-action="navigate" data-page="leaderboard">${icon('trophy')}学习榜单</button>
        </div>
      </section>

      <div class="subject-filters" role="group" aria-label="按学科筛选">
        ${filters.map(([val, label], idx) => `
          <button type="button" data-action="subject" data-index="${idx}" aria-pressed="${view.subject === val}">${safe(label)}</button>`).join('')}
      </div>

      <div class="course-grid">
        ${filtered.map(c => {
          const info = Demo.course(c);
          const pts = topics(c);
          const mastered = pts.filter(pt => (mastery(pt, 'project', c) || 0) >= 75).length;
          const avg = courseMasteryAvg(c);
          const convCount = c.conversations.filter(x => !x.archived).length;
          return `<button type="button" class="course-card" data-action="set-project" data-id="${c.id}">
            <div class="course-card-top">
              <span class="course-mark tone-${info?.tone || 'cobalt'}">${icon(info?.icon || 'book-open')}</span>
              <span class="pill-badge tone-neutral">${safe(c.subject)}</span>
            </div>
            <div class="course-summary">
              <strong>${safe(c.name)}</strong>
              <p>${safe(c.description || info?.chapter || '自定义学科课程 · 上传资料自动建立检索与线索')}</p>
            </div>
            <div class="course-card-foot">
              <div class="course-meta-row">
                <span>${c.materials.length} 份资料 · ${convCount} 个对话</span>
                <span>${pts.length ? `精通 ${mastered}/${pts.length} · ${avg}%` : '待添加资料'}</span>
              </div>
              <div class="progress-track">
                <div class="progress-fill fill-${info?.tone || 'cobalt'}" style="width:${avg}%"></div>
              </div>
            </div>
          </button>`;
        }).join('')}
      </div>`,
    `<button type="button" class="outline-button" data-action="replay-splash">${icon('play')}重播开屏</button>
     <button type="button" class="primary-button" data-action="projects">${icon('plus')}新建课程</button>`
  );
}

function renderCourse() {
  const c = project();
  const info = Demo.course(c);
  const pts = topics(c);
  const avg = courseMasteryAvg(c);
  const hubItems = [
    ['library-big', '教学资料库', `${c.materials.length} 份课件与文档`, 'library', 'cobalt'],
    ['network', '知识图谱', `${pts.length} 个知识点 · ${relationships(c).length} 条关系`, 'graph', 'amber'],
    ['chart-no-axes-column-increasing', '学习档案', `平均掌握度 ${avg}% · ${c.attempts.length} 次训练`, 'progress', 'emerald'],
    ['scroll-text', '复习计划', `${pts.filter(p => (mastery(p, 'project', c) || 0) < 75).length} 项待强化任务`, 'review', 'coral'],
  ];

  renderSection(
    safe(c.name),
    `${c.subject}${info?.chapter ? ' · ' + info.chapter : ''}`,
    `
      <div class="course-sections">
        ${hubItems.map(([sym, title, desc, page, tone]) => `
          <button type="button" class="hub-card" data-action="navigate" data-page="${page}">
            <span class="trail-icon tone-${tone}">${icon(sym)}</span>
            <span class="hub-card-copy"><strong>${title}</strong><small>${safe(desc)}</small></span>
            ${icon('chevron-right')}
          </button>`).join('')}
      </div>

      <div class="page-subheading">
        <h2>最近答疑对话</h2>
        <button type="button" class="text-button" data-action="search">${icon('search')}按关键词 / 知识点检索</button>
      </div>
      ${recentConversations([c], 6)}

      <div class="page-actions">
        <button type="button" class="outline-button" data-action="upload" data-drop>${icon('upload')}上传 PPT / 文档</button>
        <button type="button" class="outline-button" data-action="practice">${icon('target')}来一道薄弱点自测</button>
      </div>`,
    `<button type="button" class="primary-button" data-action="new-chat">${icon('square-pen')}新建对话</button>`
  );
}

/* ---------- Chat Page ---------- */
function composerMarkup() {
  const material = project().materials.find(item => item.id === view.context);
  const working = Boolean(current() && pending.has(current().id));
  return `
    <div class="composer-area">
      <form class="composer" id="composer" data-drop="chat">
        ${material ? `<div class="attachment">${icon('paperclip')}<span>限定资料：${safe(material.name)}</span>${iconButton('x', '取消限定资料', 'unlink')}</div>` : ''}
        <textarea id="question" name="question" maxlength="1500" rows="2" aria-label="输入课程问题" placeholder="${material ? `围绕《${safe(material.name)}》向 AI 提问…` : `向 ${safe(project().name)} 学习助手提问，或把 PPT 拖给右下角桌宠…`}">${safe(drafts.get(current()?.id || project().id) || '')}</textarea>
        <div class="composer-tools">
          ${iconButton('paperclip', '上传课件 / 习题', 'upload')}
          <button type="button" class="ghost-button" data-action="select-material">${icon('library-big')}<span>${material ? '切换资料' : '限定资料'}</span>${icon('chevron-down')}</button>
          <button type="button" class="ghost-button" data-action="practice">${icon('target')}<span>出题自测</span></button>
          <button type="submit" class="send-button" title="发送（Enter）" aria-label="发送问题" ${working ? 'disabled' : ''}>${icon('arrow-up')}</button>
        </div>
      </form>
      <div class="composer-note">
        <span>${icon('shield-check')}${StudyAPI.isRemote ? '已连接后端 REST API' : '本地智能检索 Mock（可随时接入后端 API）'}</span>
        <span>·</span>
        <span>支持 PPTX / DOCX / PDF / TXT / MD 溯源</span>
      </div>
    </div>`;
}

function emptyChatMarkup() {
  const c = project();
  const pts = topics(c);
  const starters = [
    pts[0] && { icon: 'sparkles', title: `梳理「${pts[0].name}」核心要点`, desc: pts[0].subtitle, query: `帮我系统梳理一下「${pts[0].name}」的核心概念与考试重点` },
    pts[2] && { icon: 'network', title: `辨析「${pts[2].name}」`, desc: pts[2].subtitle, query: `请结合课件原文帮我讲解「${pts[2].name}」，并给出判断步骤` },
    { icon: 'upload', title: '拖入或上传 PPT / 习题', desc: '立即解析幻灯片文本并建立可点击溯源角标', action: 'upload' },
    { icon: 'target', title: '针对薄弱点出一道自测题', desc: '自动从学习档案挑出最需要巩固的知识点', action: 'practice' },
  ].filter(Boolean);

  return `
    <div class="chat-hero-badge">${icon('sparkles')}${safe(c.subject)} · ${safe(c.name)}</div>
    <header class="chat-heading">
      <h1>今天想先攻克哪条线索？</h1>
      <p>所有回答均会关联课程知识点并附带原文溯源角标，拖入 PPT 给右下角小搭子也能直接召唤解答。</p>
    </header>
    <div class="chat-starter-grid">
      ${starters.map(s => s.action
        ? `<button type="button" class="starter-card" data-action="${s.action}" ${s.action === 'upload' ? 'data-drop' : ''}>
             <span class="starter-card-head">${icon(s.icon)}${safe(s.title)}</span>
             <small>${safe(s.desc)}</small>
           </button>`
        : `<button type="button" class="starter-card" data-action="quick-ask" data-query="${safe(s.query)}">
             <span class="starter-card-head">${icon(s.icon)}${safe(s.title)}</span>
             <small>${safe(s.desc)}</small>
           </button>`).join('')}
    </div>`;
}

function messageMarkup(msg, isLastAssistant) {
  if (msg.role === 'user') {
    return `<article class="message from-user"><div class="bubble">${safe(msg.body)}</div></article>`;
  }
  if (msg.role === 'error') {
    return `<article class="message message-error" role="status">
      ${icon('alert-triangle')}
      <span>${safe(msg.body)}</span>
      <button type="button" class="outline-button" data-action="retry" data-id="${msg.id}">重试</button>
    </article>`;
  }

  const displayed = streaming.has(msg.id) ? streaming.get(msg.id) : msg.body;
  const isStreaming = streaming.has(msg.id);
  const pt = pointById(msg.pointId);
  const assistantLabel = state.petName ? `${state.petName} · 学习助手` : '学习助手';

  return `
    <article class="message from-assistant" data-message-id="${msg.id}">
      <div class="assistant-head">
        <span class="assistant-badge">${icon('sparkles')}</span>
        <strong>${safe(assistantLabel)}</strong>
        ${msg.citations?.length ? `<span>· 引用 ${msg.citations.length} 处课件原文</span>` : ''}
      </div>
      <div class="answer-text">${formatAnswerBody(displayed, msg.citations)}</div>
      ${!isStreaming ? `
        <div class="assistant-footer">
          ${msg.citations?.length ? `
            <div class="sources">
              <span class="sources-label">原文溯源</span>
              ${msg.citations.map(cit => citationButton(cit)).join('')}
            </div>` : ''}
          ${pt ? `
            <div class="clue-strip">
              <span class="clue-strip-tag">${icon('network')}已关联线索：<strong>${safe(pt.name)}</strong></span>
              <button type="button" class="clue-mini-btn" data-action="point" data-id="${pt.id}">${icon('compass')}看上下游图谱</button>
              <button type="button" class="clue-mini-btn" data-action="practice" data-id="${pt.id}">${icon('target')}巩固练一题</button>
            </div>` : ''}
          ${isLastAssistant && msg.followUps?.length ? `
            <div class="followup-row">
              ${msg.followUps.map(q => `<button type="button" class="followup-chip" data-action="quick-ask" data-query="${safe(q)}">${icon('arrow-right')}${safe(q)}</button>`).join('')}
            </div>` : ''}
        </div>` : ''}
    </article>`;
}

function renderChat(scrollToEnd = false) {
  const conv = current();
  const hasChat = Boolean(conv?.messages.length);
  const lastAssistantId = conv?.messages.findLast(m => m.role === 'assistant')?.id;
  $('#workspace-content').innerHTML = `
    <div class="chat-layout">
      <div id="chat-scroll" class="chat-scroll">
        <div class="chat-inner ${hasChat ? 'transcript' : 'fresh-inner'}">
          ${hasChat ? conv.messages.map(m => messageMarkup(m, m.id === lastAssistantId)).join('') : emptyChatMarkup()}
          ${conv && pending.has(conv.id) ? `<div class="typing" role="status"><span>正在检索资料并生成回答，本机模型首次加载可能需要一两分钟</span><i></i><i></i><i></i></div>` : ''}
        </div>
      </div>
      ${composerMarkup()}
    </div>`;
  if (scrollToEnd) {
    const scroller = $('#chat-scroll');
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
  }
}

/* ---------- Library Page ---------- */
function renderLibrary() {
  const list = project().materials;
  renderSection(
    '教学资料库',
    `${project().name} · 支持 PPTX / DOCX / PDF / TXT / MD（单文件最大 50 MiB）`,
    `
      <div class="drop-banner" data-drop="library">
        <div class="drop-banner-copy">
          <span class="item-icon tone-cobalt">${icon('upload')}</span>
          <div>
            <strong>将课件或习题文件拖放至此，或直接拖给右下角桌宠</strong>
            <small>自动切片解析文本并建立问答溯源索引，原件保存在当前浏览器 IndexedDB（接入后端后写入私有存储目录）</small>
          </div>
        </div>
        <button type="button" class="outline-button" data-action="upload">选择文件</button>
      </div>

      <div class="material-list">
        ${list.length ? list.map(item => `
          <article class="material-row">
            <span class="item-icon tone-${item.kind === 'pptx' ? 'coral' : item.kind === 'docx' ? 'cobalt' : 'amber'}">${icon(item.kind === 'pptx' ? 'presentation' : 'file-text')}</span>
            <div class="material-row-body">
              <h2>${safe(item.name)}</h2>
              <p>${safe(item.category)} · ${item.demo ? '示例资料' : '本地上传'} · ${item.chunks.length ? `${item.chunks.length} 个可检索片段` : '支持打开原件'}${item.pageCount ? ` · ${item.pageCount} 页` : ''}</p>
            </div>
            <div class="row-actions">
              <button type="button" class="outline-button" data-action="source" data-material="${item.id}">${icon('folder-open')}查看</button>
              <button type="button" class="primary-button" data-action="use-material" data-id="${item.id}">${icon('messages-square')}围绕提问</button>
            </div>
          </article>`).join('') : '<div class="empty-state">资料库目前为空，上传第一份课件开始吧。</div>'}
      </div>`,
    `<button type="button" class="primary-button" data-action="upload">${icon('upload')}添加资料</button>`
  );
}

/* ---------- Interactive SVG Knowledge Graph Page ---------- */
function spanScope() {
  if (!current()) return '';
  return `<div class="scope-toggle" role="group" aria-label="分析作用范围">
    ${[['project', '项目级（全课程）'], ['conversation', '对话框级（本对话）']].map(([key, label]) =>
      `<button type="button" data-action="scope" data-scope="${key}" aria-pressed="${view.scope === key}">${label}</button>`).join('')}
  </div>`;
}

function buildGraphSvg(pts, edges, selectedId) {
  // Responsive horizontal-staggered node layout (up to 5+ nodes cleanly arranged)
  const cols = Math.min(pts.length, 3);
  const nodeW = 196;
  const nodeH = 66;
  const gapX = 74;
  const gapY = 74;
  const padX = 24;
  const padY = 26;

  const coords = new Map();
  pts.forEach((pt, idx) => {
    const row = Math.floor(idx / cols);
    const colInRow = idx % cols;
    // Serpentine layout so arrows flow smoothly without crossing!
    const col = row % 2 === 0 ? colInRow : (cols - 1 - colInRow);
    const x = padX + col * (nodeW + gapX);
    const y = padY + row * (nodeH + gapY);
    coords.set(pt.id, { x, y, cx: x + nodeW / 2, cy: y + nodeH / 2, row, col });
  });

  const rows = Math.max(1, Math.ceil(pts.length / cols));
  const svgW = padX * 2 + cols * nodeW + Math.max(0, cols - 1) * gapX;
  const svgH = padY * 2 + rows * nodeH + Math.max(0, rows - 1) * gapY;

  const edgeSvg = edges.map(edge => {
    const a = coords.get(edge.from);
    const b = coords.get(edge.to);
    if (!a || !b) return '';
    const active = edge.from === selectedId || edge.to === selectedId;
    let d;
    let lx;
    let ly;
    if (a.row === b.row) {
      const forward = b.cx > a.cx;
      const x1 = forward ? a.x + nodeW : a.x;
      const x2 = forward ? b.x - 4 : b.x + nodeW + 4;
      const y1 = a.cy;
      const y2 = b.cy;
      d = `M ${x1} ${y1} L ${x2} ${y2}`;
      lx = (x1 + x2) / 2;
      ly = y1 - 14;
    } else {
      const x1 = a.cx;
      const y1 = a.y + nodeH;
      const x2 = b.cx;
      const y2 = b.y - 4;
      const midY = (y1 + y2) / 2;
      d = `M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`;
      lx = (x1 + x2) / 2;
      ly = midY;
    }
    const labelW = Math.max(58, edge.label.length * 11 + 16);
    return `
      <path class="graph-edge-path ${active ? 'edge-active' : ''}" d="${d}" marker-end="url(#${active ? 'arrow-active' : 'arrow-muted'})" />
      <rect class="graph-edge-pill" x="${lx - labelW / 2}" y="${ly - 11}" width="${labelW}" height="22" rx="11" />
      <text class="graph-edge-text" x="${lx}" y="${ly}">${safe(edge.label)}</text>`;
  }).join('');

  const nodeSvg = pts.map(pt => {
    const pos = coords.get(pt.id);
    const lv = mastery(pt);
    const dotColor = lv == null ? 'var(--faint)' : lv >= 75 ? 'var(--emerald)' : lv >= 45 ? 'var(--amber)' : 'var(--coral)';
    const isSel = pt.id === selectedId;
    const shortName = pt.name.length > 11 ? pt.name.slice(0, 11) + '…' : pt.name;
    return `
      <g class="graph-node-group ${isSel ? 'is-selected' : ''}" data-action="point" data-id="${pt.id}" role="button" tabindex="0" aria-label="${safe(pt.name)}">
        <rect class="graph-node-rect" x="${pos.x}" y="${pos.y}" width="${nodeW}" height="${nodeH}" rx="12" />
        <circle cx="${pos.x + 20}" cy="${pos.y + 24}" r="5" fill="${dotColor}" />
        <text class="graph-node-title" x="${pos.x + 32}" y="${pos.y + 28}">${safe(shortName)}</text>
        <text class="graph-node-sub" x="${pos.x + 16}" y="${pos.y + 49}">${safe(pt.chapter || '知识点')} · ${lv == null ? '待测' : '掌握 ' + lv + '%'}</text>
      </g>`;
  }).join('');

  return `
    <svg class="graph-svg" viewBox="0 0 ${svgW} ${svgH}" role="img" aria-label="课程知识图谱">
      <defs>
        <marker id="arrow-muted" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--strong-line)" />
        </marker>
        <marker id="arrow-active" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--cobalt)" />
        </marker>
      </defs>
      ${edgeSvg}
      ${nodeSvg}
    </svg>`;
}

function renderGraph() {
  const pts = pointsInScope();
  const selected = pts.find(item => item.id === view.point) || pts[0];
  const validEdges = relationships().filter(e => pts.some(p => p.id === e.from) && pts.some(p => p.id === e.to));
  const relatedEdges = selected ? validEdges.filter(e => e.from === selected.id || e.to === selected.id) : [];
  const sourceMat = selected?.materialId
    ? project().materials.find(m => m.id === selected.materialId)
    : project().materials.find(m => m.demo);
  const chunk = sourceMat?.chunks.find(c => (selected?.chunkNo ? c.no === selected.chunkNo : c.page === selected?.page));
  const lv = selected ? mastery(selected) : null;

  renderSection(
    '知识图谱',
    view.scope === 'conversation' && current() ? `对话框级图谱 · ${current().title}` : `项目级图谱 · ${project().name}`,
    pts.length ? `
      <div class="graph-canvas-card">
        <div class="graph-canvas-head">
          <span>点击任意节点查看概念解析、上下游线索与原页出处</span>
          <div class="graph-legend">
            <span><i class="legend-dot" style="background:var(--emerald)"></i>已精通</span>
            <span><i class="legend-dot" style="background:var(--amber)"></i>巩固中</span>
            <span><i class="legend-dot" style="background:var(--coral)"></i>薄弱</span>
          </div>
        </div>
        <div class="graph-svg-wrap">${buildGraphSvg(pts, validEdges, selected.id)}</div>
      </div>

      <article class="point-detail-card">
        <div class="point-detail-top">
          <div>
            <h2>${safe(selected.name)}</h2>
            <p class="subtle">${safe(selected.chapter || '')}${selected.subtitle ? ' · ' + safe(selected.subtitle) : ''}</p>
          </div>
          <span class="pill-badge ${lv == null ? 'tone-neutral' : lv >= 75 ? 'tone-emerald' : lv >= 45 ? 'tone-amber' : 'tone-coral'}">
            ${lv == null ? '待自测' : `掌握度 ${lv}%`}
          </span>
        </div>
        <div class="point-detail-body">${formatAnswerBody(selected.explanation, [])}</div>
        ${relatedEdges.length ? `
          <div class="relations-grid">
            ${relatedEdges.map(edge => {
              const targetId = edge.from === selected.id ? edge.to : edge.from;
              const isNext = edge.from === selected.id;
              return `<div class="relation-card">
                <div>
                  <button type="button" class="text-button" data-action="point" data-id="${targetId}">
                    ${safe(pointById(edge.from)?.name)} ${icon('arrow-right')} ${safe(pointById(edge.to)?.name)}
                  </button>
                  <p>${safe(edge.note)}</p>
                </div>
                <span class="pill-badge tone-neutral">${isNext ? '后续推导' : '前置依赖'}</span>
              </div>`;
            }).join('')}
          </div>` : ''}
        <div class="page-actions" style="margin-top:4px">
          <button type="button" class="primary-button" data-action="ask-point" data-id="${selected.id}">${icon('messages-square')}向 AI 追问</button>
          <button type="button" class="outline-button" data-action="practice" data-id="${selected.id}">${icon('target')}巩固练一道题</button>
          ${chunk ? `<button type="button" class="outline-button" data-action="source" data-material="${sourceMat.id}" data-chunk="${chunk.no}">${icon('book-open')}溯源原文</button>` : ''}
        </div>
      </article>` : '<div class="empty-state">当前范围里还没有识别出知识点。可以切换到项目级视图，或先发起一次提问 / 上传资料。</div>',
    spanScope()
  );
}

/* ---------- Learning Profile Page ---------- */
function renderProgress() {
  const scoped = view.scope === 'conversation' && current();
  const conversations = scoped ? [current()] : project().conversations;
  const questions = conversations.reduce((t, c) => t + c.messages.filter(m => m.role === 'user').length, 0);
  const attempts = scoped ? project().attempts.filter(a => a.conversationId === current().id) : project().attempts;
  const pts = pointsInScope();
  const masteredList = pts.filter(pt => (mastery(pt) || 0) >= 75);
  const weakList = pts.filter(pt => (mastery(pt) ?? 0) < 55);

  const strengthText = masteredList.length
    ? `你在「${masteredList.map(p => p.name).join('、')}」上理解扎实，能够准确把握核心定义与推理方向。`
    : '完成几次自测练习后，系统将为你自动识别擅长知识点。';
  const weaknessText = weakList.length
    ? `「${weakList.map(p => p.name).join('、')}」当前掌握度偏低，建议先对照原文溯源再完成对应复习任务。`
    : '当前范围内暂未发现明显薄弱项，可以继续拓展下一章节或上传新习题挑战！';

  renderSection(
    '学习档案',
    `${scoped ? `对话框级档案 · ${current().title}` : `项目级档案 · ${project().name}`} · 快照版本 v${project().profileVersion || 1}`,
    `
      <div class="stats-grid-3">
        <div class="stat-card">
          <span class="stat-card-label">${icon('messages-square')}累计提问</span>
          <strong>${questions}</strong>
        </div>
        <div class="stat-card">
          <span class="stat-card-label">${icon('target')}完成练习</span>
          <strong>${attempts.length}</strong>
        </div>
        <div class="stat-card">
          <span class="stat-card-label">${icon('trophy')}精通知识点</span>
          <strong>${masteredList.length}<small> / ${pts.length}</small></strong>
        </div>
      </div>

      <div class="summary-pair">
        <div class="summary-box">
          <div class="summary-box-head">${icon('check-circle')}擅长点摘要</div>
          <p>${safe(strengthText)}</p>
        </div>
        <div class="summary-box">
          <div class="summary-box-head">${icon('lightbulb')}薄弱点诊断</div>
          <p>${safe(weaknessText)}</p>
        </div>
      </div>

      <div class="page-subheading">
        <h2>知识点掌握评估明细</h2>
        <button type="button" class="text-button" data-action="refresh-profile">${icon('refresh')}生成新档案快照</button>
      </div>
      <div class="mastery-list">
        ${pts.length ? pts.map(item => {
          const lv = mastery(item);
          const tone = lv == null ? 'neutral' : lv >= 75 ? 'emerald' : lv >= 45 ? 'amber' : 'coral';
          return `<div class="mastery-row">
            <button type="button" class="text-button" data-action="point" data-id="${item.id}">${safe(item.name)}</button>
            <div class="progress-track"><div class="progress-fill fill-${tone}" style="width:${lv ?? 0}%"></div></div>
            <strong>${lv == null ? '未测' : lv + '%'}</strong>
            <button type="button" class="outline-button" data-action="practice" data-id="${item.id}" style="min-height:30px;padding:0 10px;font-size:12px">练习</button>
          </div>`;
        }).join('') : '<div class="empty-state">当前范围里还没有可评估的知识点。</div>'}
      </div>

      <div class="page-actions">
        <button type="button" class="primary-button" data-action="navigate" data-page="review">${icon('scroll-text')}查看个性化复习计划</button>
        <button type="button" class="outline-button" data-action="navigate" data-page="leaderboard">${icon('trophy')}打开学习榜单</button>
      </div>`,
    spanScope()
  );
}

/* ---------- Review Plan Page ---------- */
function renderReview() {
  const list = [...pointsInScope()].sort((a, b) => (mastery(a) ?? -1) - (mastery(b) ?? -1));
  renderSection(
    '复习计划与训练',
    `${view.scope === 'conversation' && current() ? current().title : project().name} · 按薄弱程度自动排序`,
    `
      <div class="page-subheading">
        <h2>今日推荐复习任务</h2>
        <span class="subtle">${list.filter(p => (mastery(p) || 0) < 75).length} 项待强化</span>
      </div>
      <div class="material-list">
        ${list.length ? list.map((item, idx) => {
          const lv = mastery(item);
          const priority = (lv ?? 0) < 45 ? ['高优先', 'coral'] : (lv ?? 0) < 75 ? ['中优先', 'amber'] : ['巩固复盘', 'emerald'];
          return `<article class="review-row">
            <span class="item-icon tone-${item.tone || 'cobalt'}">${icon(item.icon || 'target')}</span>
            <div class="review-row-body">
              <h3>任务 ${idx + 1} · ${safe(item.name)}</h3>
              <p>${safe(item.subtitle)} · ${lv == null ? '尚未完成自测' : `当前掌握度 ${lv}%`}</p>
            </div>
            <span class="pill-badge tone-${priority[1]}">${priority[0]}</span>
            <button type="button" class="outline-button" data-action="practice" data-id="${item.id}">开始训练</button>
          </article>`;
        }).join('') : '<div class="empty-state">当前范围里还没有复习任务。</div>'}
      </div>`,
    spanScope()
  );
}

/* ---------- Cohesive Leaderboard & Story Achievements Page ---------- */
function renderLeaderboard() {
  const stats = computeStudyStats();
  const petDisplay = state.petName || '未命名伙伴';
  const pct = stats.nextChapter
    ? Math.min(100, Math.round(((stats.xp - stats.story.minXp) / Math.max(1, stats.nextChapter.minXp - stats.story.minXp)) * 100))
    : 100;

  let tabBody = '';
  if (view.rankTab === 'courses') {
    const rankedCourses = [...state.projects]
      .map(c => ({
        course: c,
        avg: courseMasteryAvg(c),
        qCount: c.conversations.reduce((s, x) => s + x.messages.filter(m => m.role === 'user').length, 0),
        ptsCount: topics(c).length,
      }))
      .sort((a, b) => b.avg - a.avg || b.qCount - a.qCount);

    tabBody = `<div class="ranking-list">
      ${rankedCourses.map((row, idx) => `
        <button type="button" class="rank-card" data-action="set-project" data-id="${row.course.id}">
          <span class="rank-num rank-${idx + 1}">${idx + 1}</span>
          <span class="rank-info">
            <strong>${safe(row.course.name)}</strong>
            <small>${safe(row.course.subject)} · ${row.course.materials.length} 份资料 · ${row.qCount} 次提问 · ${row.ptsCount} 个知识点</small>
          </span>
          <div class="progress-track"><div class="progress-fill fill-cobalt" style="width:${row.avg}%"></div></div>
          <span class="rank-score">${row.avg}%</span>
        </button>`).join('')}
    </div>`;
  } else if (view.rankTab === 'points') {
    const rankedPoints = state.projects
      .flatMap(c => topics(c).map(pt => ({
        course: c,
        pt,
        lv: mastery(pt, 'project', c),
        attempts: c.attempts.filter(a => a.pointId === pt.id).length,
      })))
      .sort((a, b) => (b.lv ?? -1) - (a.lv ?? -1) || b.attempts - a.attempts);

    tabBody = `<div class="ranking-list">
      ${rankedPoints.map((row, idx) => `
        <button type="button" class="rank-card" data-action="jump-point" data-project="${row.course.id}" data-id="${row.pt.id}">
          <span class="rank-num rank-${idx + 1}">${idx + 1}</span>
          <span class="rank-info">
            <strong>${safe(row.pt.name)}</strong>
            <small>${safe(row.course.name)} · ${row.attempts} 次自测</small>
          </span>
          <div class="progress-track"><div class="progress-fill fill-${(row.lv || 0) >= 75 ? 'emerald' : (row.lv || 0) >= 45 ? 'amber' : 'coral'}" style="width:${row.lv ?? 0}%"></div></div>
          <span class="rank-score">${row.lv == null ? '待测' : row.lv + '%'}</span>
        </button>`).join('')}
    </div>`;
  } else {
    tabBody = `<div class="badge-grid">
      ${stats.achievements.map(a => `
        <article class="achievement-card ${a.unlocked ? '' : 'is-locked'}">
          <div style="display:flex;align-items:center;justify-content:space-between">
            <span class="achievement-icon tone-${a.unlocked ? a.tone : 'neutral'}">${icon(a.icon)}</span>
            <span class="pill-badge ${a.unlocked ? 'tone-emerald' : 'tone-neutral'}">${a.unlocked ? '已点亮' : '未解锁'}</span>
          </div>
          <strong>${safe(a.title)}</strong>
          <p>${safe(a.desc)}</p>
        </article>`).join('')}
    </div>`;
  }

  renderSection(
    '学习榜单与成长手账',
    `统计你在各学科的累计提问、资料探索、知识点掌握情况与故事成就`,
    `
      <section class="story-banner" style="flex-direction:column;align-items:stretch;gap:14px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">
          <div class="story-banner-main">
            <span class="story-kicker">${icon('award')}${safe(stats.story.title)}</span>
            <h2>学习伙伴：${safe(petDisplay)}</h2>
            <p>${safe(stats.story.subtitle)}</p>
          </div>
          <div class="story-banner-meta">
            <div class="story-stat-pill"><strong>${stats.xp} XP</strong><small>${stats.nextChapter ? `下一章需 ${stats.nextChapter.minXp} XP` : '满级篇章'}</small></div>
            <div class="story-stat-pill"><strong>${stats.accuracy == null ? '—' : stats.accuracy + '%'}</strong><small>答题正确率</small></div>
          </div>
        </div>
        <div class="progress-track"><div class="progress-fill fill-coral" style="width:${pct}%"></div></div>
      </section>

      <div class="stats-grid-3">
        <div class="stat-card"><span class="stat-card-label">${icon('messages-square')}累计提问</span><strong>${stats.totalQuestions}</strong></div>
        <div class="stat-card"><span class="stat-card-label">${icon('library-big')}收集资料</span><strong>${stats.totalMaterials}</strong></div>
        <div class="stat-card"><span class="stat-card-label">${icon('star')}点亮徽章</span><strong>${stats.unlockedCount}<small> / ${stats.achievements.length}</small></strong></div>
      </div>

      <div class="rank-tabs" role="tablist">
        <button type="button" role="tab" data-action="rank-tab" data-tab="courses" aria-selected="${view.rankTab === 'courses'}">全学科课程榜</button>
        <button type="button" role="tab" data-action="rank-tab" data-tab="points" aria-selected="${view.rankTab === 'points'}">知识点征服榜</button>
        <button type="button" role="tab" data-action="rank-tab" data-tab="badges" aria-selected="${view.rankTab === 'badges'}">成长徽章墙</button>
      </div>
      ${tabBody}`,
    `<button type="button" class="outline-button" data-action="home">${icon('home')}返回课程</button>`
  );
}

/* ==========================================================================
   Master Render & Drawers
   ========================================================================== */
function render(scrollToEnd = false) {
  document.body.classList.toggle('is-chat-page', view.page === 'chat');
  renderSidebar();
  renderTopbar();
  renderInspector();
  if (view.page === 'home') renderHome();
  else if (view.page === 'course') renderCourse();
  else if (view.page === 'chat') renderChat(scrollToEnd);
  else if (view.page === 'library') renderLibrary();
  else if (view.page === 'graph') renderGraph();
  else if (view.page === 'progress') renderProgress();
  else if (view.page === 'review') renderReview();
  else if (view.page === 'leaderboard') renderLeaderboard();
  renderDrawers();
  StudyPet.render();
}

function renderDrawers() {
  const shell = $('#shell');
  shell.classList.toggle('side-closed', !view.expanded);
  shell.classList.toggle('left-closed', view.leftClosed);
  shell.dataset.drawer = view.drawer || '';
  $('#scrim').hidden = !view.drawer;
  const mobile = matchMedia('(max-width: 760px)').matches;
  const tablet = matchMedia('(max-width: 1024px)').matches;
  $('#sidebar').inert = mobile ? view.drawer !== 'left' : view.leftClosed;
  $('#inspector').inert = tablet ? view.drawer !== 'right' : !view.expanded;
  StudyPet.render();
}

/* ==========================================================================
   Dialogs (Source Provenance, Quiz, Search, New Course, Conv Menu, Settings)
   ========================================================================== */
function showDialog(title, content) {
  $('#dialog-content').innerHTML = `
    <header class="dialog-header">
      <h2 id="dialog-title">${safe(title)}</h2>
      ${iconButton('x', '关闭弹窗', 'close-dialog')}
    </header>
    <div class="dialog-body">${content}</div>`;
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
  state.stats.citationsViewed = (state.stats.citationsViewed || 0) + 1;
  save();
  const chunk = material.chunks.find(item => item.no === Number(number)) || material.chunks[0];
  const idx = material.chunks.indexOf(chunk);
  showDialog(material.name, `
    <div class="source-heading">
      <strong>${safe(Materials.location(material, chunk))}</strong>
      <span class="pill-badge tone-cobalt">${material.demo ? '示例课件' : '本地原件'} · 片段 #${chunk?.no || 1}</span>
    </div>
    ${chunk ? `<div class="excerpt"><h3>${safe(chunk.title)}</h3><p>${safe(chunk.text)}</p></div>` : '<div class="empty-state">该文件暂未提取文本片段，可直接打开原件查看。</div>'}
    <div class="page-actions">
      ${idx > 0 ? `<button type="button" class="outline-button" data-action="source" data-material="${id}" data-chunk="${material.chunks[idx - 1].no}">${icon('chevron-left')}上一段</button>` : ''}
      ${chunk && idx < material.chunks.length - 1 ? `<button type="button" class="outline-button" data-action="source" data-material="${id}" data-chunk="${material.chunks[idx + 1].no}">下一段${icon('chevron-right')}</button>` : ''}
      ${material.demo ? '' : `<button type="button" class="outline-button" data-action="original" data-id="${id}">${icon(material.kind === 'pdf' ? 'book-open' : 'download')}${material.kind === 'pdf' ? '打开 PDF' : '下载原件'}</button>`}
      <button type="button" class="primary-button" data-action="use-material" data-id="${id}">${icon('messages-square')}围绕此资料提问</button>
    </div>`);
}

async function openOriginal(id) {
  const material = project().materials.find(item => item.id === id);
  if (!material) return;
  try {
    const file = material.serverOnly ? await StudySync.original(project(), material)
      : files.get(id) || await accessFile(id).catch(() => null)
        || (material.remote ? await StudySync.original(project(), material) : null);
    if (!file) return notify('浏览器未缓存原件，请重新上传。');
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
  } catch {
    notify('当前浏览器暂时无法打开该原件。');
  }
}

function chooseMaterial() {
  showDialog('限定检索资料', `
    <div class="dialog-list">
      <button type="button" data-action="unlink">${icon('layers')}<span>全课程范围检索<small>综合当前课程所有课件与历史片段</small></span>${!view.context ? icon('check') : ''}</button>
      ${project().materials.map(item => `
        <button type="button" data-action="use-material" data-id="${item.id}">
          ${icon(item.kind === 'pptx' ? 'presentation' : 'file-text')}
          <span>${safe(item.name)}<small>${safe(item.category)} · ${item.chunks.length} 个片段</small></span>
          ${view.context === item.id ? icon('check') : icon('chevron-right')}
        </button>`).join('')}
      <button type="button" data-action="upload">${icon('upload')}<span>上传新的学习资料…</span></button>
    </div>`);
}

function useMaterial(id) {
  closeDialog();
  if (view.page !== 'chat') navigate('chat');
  persistDraft();
  view.context = id;
  renderChat(false);
  $('#question')?.focus();
}

function beginUpload() {
  uploadTarget = project().id;
  closeDialog();
  $('#files').click();
}

async function addFiles(selected, destination, viaPet = false) {
  if (!selected.length) return;
  const results = [];
  let lastAdded;
  parseCount++;
  StudyPet.setMood('thinking');
  closeDialog();
  notify(StudyAPI.isRemote ? '正在上传并解析资料，请稍候…' : '正在解析资料，请稍候…');

  for (const file of selected) {
    const kind = file.name.split('.').pop()?.toLowerCase();
    if (!Materials.accept.has(kind)) {
      results.push(`${file.name} 格式暂不支持（支持 pptx/docx/pdf/txt/md）`);
      continue;
    }
    if (file.size > Materials.maxFileSize || !file.size) {
      results.push(`${file.name} ${file.size ? '超过 50 MiB 限制' : '是空文件'}`);
      continue;
    }
    try {
      const id = Demo.id();
      const { chunks, pageCount, note, category } = await StudyAPI.parseMaterial(file, kind, destination, id);
      const item = {
        id,
        name: file.name,
        kind,
        size: file.size,
        pageCount,
        category: category || (StudyAPI.isRemote ? '待分类' : /习题|练习|试题|作业/.test(file.name) ? '习题' : kind === 'pptx' ? '课件' : '参考资料'),
        remote: StudyAPI.isRemote,
        chunks: chunks.map((chunk, index) => ({ ...chunk, no: index + 1 })),
      };
      files.set(item.id, file);
      try { await accessFile(item.id, file); } catch { results.push(`${file.name} 原件仅在本次会话可用`); }
      destination.materials.push(item);
      Demo.extractCustomPoints(destination, item);
      lastAdded = item;
      if (note || !chunks.length) results.push(note || `${file.name} 没有可提取的纯文本`);
    } catch (error) {
      results.push(`${file.name} ${StudyAPI.isRemote ? error.message : '解析失败，请确认文件未损坏'}`);
    }
  }

  parseCount--;
  if (lastAdded) {
    if (viaPet) state.stats.filesFedToPet = (state.stats.filesFedToPet || 0) + 1;
    save();
    if (project().id === destination.id) {
      view.context = lastAdded.id;
      navigate('chat');
      $('#question')?.focus();
    } else {
      render();
    }
    const countLabel = lastAdded.chunks.length ? `已读完 ${lastAdded.chunks.length} 个片段` : '已收好原件';
    StudyPet.say(`收到《${lastAdded.name}》啦！${countLabel}，随时向我提问吧～`, {
      duration: 25000,
      nextMood: 'happy',
      actions: [
        { label: '帮我梳理重点', onClick: () => ask(`帮我梳理《${lastAdded.name}》的核心重点`) },
        { label: '提炼关键概念', onClick: () => ask(`请总结《${lastAdded.name}》里最核心的概念`) },
      ],
    });
  } else {
    StudyPet.setMood('idle');
    render();
  }

  if (results.length) notify(results.join('；'));
  else if (lastAdded) notify('已添加资料。');
}

/* ---------- Streaming AI Q&A ---------- */
function streamMessage(convId, msgId, fullText) {
  const chars = [...fullText];
  let idx = 0;
  streaming.set(msgId, '');
  const step = () => {
    idx = Math.min(chars.length, idx + Math.max(4, Math.ceil(chars.length / 26)));
    if (idx >= chars.length) {
      streaming.delete(msgId);
      if (current()?.id === convId && view.page === 'chat') renderChat(true);
      StudyPet.setMood('idle');
      return;
    }
    streaming.set(msgId, chars.slice(0, idx).join(''));
    if (current()?.id === convId && view.page === 'chat') {
      const el = document.querySelector(`[data-message-id="${msgId}"] .answer-text`);
      const conv = current();
      const msg = conv?.messages.find(m => m.id === msgId);
      if (el && msg) {
        el.innerHTML = formatAnswerBody(streaming.get(msgId), msg.citations);
        const scroller = $('#chat-scroll');
        if (scroller && scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop < 120) {
          scroller.scrollTop = scroller.scrollHeight;
        }
      }
    }
    setTimeout(step, 20);
  };
  setTimeout(step, 20);
}

function ask(value) {
  const question = value.trim();
  if (!question || (current() && pending.has(current().id))) return;
  const c = project();
  let conv = current();
  drafts.delete(conv?.id || c.id);
  if (!conv) {
    conv = { id: Demo.id(), title: [...question].slice(0, 28).join(''), messages: [], date: new Date().toISOString(), pinned: false, archived: false };
    c.conversations.push(conv);
  }
  const msg = Demo.message('user', question, { materialId: view.context });
  Object.assign(view, { conversation: conv.id, page: 'chat', drawer: null });
  conv.date = new Date().toISOString();
  conv.messages.push(msg);
  void requestAnswer(c, conv, msg);
}

async function requestAnswer(c, conv, msg, retryId = null) {
  pending.add(conv.id);
  StudyPet.setMood('thinking');
  save();
  render(true);

  let reply;
  try {
    const result = await StudyAPI.getAnswer(c, conv, msg, msg.materialId);
    reply = Demo.message('assistant', result.body, result);
  } catch (error) {
    reply = Demo.message('error', error.message || '答复暂时不可用，请稍后重试。', { replyTo: msg.id });
  }

  const idx = retryId ? conv.messages.findIndex(item => item.id === retryId) : -1;
  if (idx >= 0) conv.messages.splice(idx, 1, reply);
  else conv.messages.push(reply);

  pending.delete(conv.id);
  save();

  if (reply.role === 'assistant' && !StudyAPI.isRemote) {
    streaming.set(reply.id, '');
    render(true);
    streamMessage(conv.id, reply.id, reply.body);
  } else {
    StudyPet.setMood('idle');
    render(true);
  }
  $('#question')?.focus({ preventScroll: true });
}

/* ---------- Project Creation & Switching ---------- */
function projectPicker() {
  const presets = ['计算机', '数学', '语言', '物理', '经济', '历史'];
  showDialog('新建课程项目', `
    <form id="project-form" class="fields">
      <div class="field-group">
        <label for="project-name">课程名称</label>
        <input id="project-name" name="name" maxlength="40" placeholder="例如：操作系统、线性代数、微观经济学" required autofocus>
      </div>
      <div class="field-group">
        <label for="project-subject">所属学科</label>
        <input id="project-subject" name="subject" maxlength="20" placeholder="选择下方标签或输入任意学科" required>
        <div class="subject-presets">
          ${presets.map(s => `<button type="button" class="preset-chip" data-action="fill-subject" data-value="${s}">${s}</button>`).join('')}
        </div>
      </div>
      <div class="field-group">
        <label for="project-desc">课程说明（可选）</label>
        <input id="project-desc" name="desc" maxlength="100" placeholder="简述课程目标或学习重点">
      </div>
      <div class="page-actions">
        <button type="submit" class="primary-button">${icon('plus')}创建并进入课程</button>
      </div>
    </form>`);
}

function switchProject(id, conversation = null) {
  persistDraft();
  state.projectId = id;
  Object.assign(view, {
    page: conversation ? 'chat' : 'course',
    conversation,
    scope: 'project',
    context: null,
    point: null,
    drawer: null,
  });
  closeDialog();
  save();
  render();
}

/* ---------- History Search (⌘K / Ctrl+K) ---------- */
function searchResults() {
  const query = $('#history-query').value.trim().toLowerCase();
  const topic = $('#history-topic').value;
  const period = Number($('#history-period').value);
  const rows = project().conversations.filter(item => {
    const matchedMsg = item.messages.find(m => m.body.toLowerCase().includes(query));
    return (!query || item.title.toLowerCase().includes(query) || Boolean(matchedMsg))
      && (!topic || item.messages.some(m => m.pointId === topic))
      && (!period || Date.now() - Date.parse(item.date) <= period * 86400000);
  }).sort((a, b) => b.date.localeCompare(a.date));

  $('#history-results').innerHTML = rows.length ? rows.map(item => `
    <button type="button" data-action="conversation" data-id="${item.id}">
      ${icon(item.archived ? 'archive' : 'messages-square')}
      <span>
        <strong>${safe(item.title)}</strong>
        <small>${safe(item.messages.find(m => query && m.body.toLowerCase().includes(query))?.body.slice(0, 64) || `${item.archived ? '已归档 · ' : ''}${day(item.date)} · ${item.messages.length} 条消息`)}</small>
      </span>
      ${icon('chevron-right')}
    </button>`).join('') : '<div class="empty-state">没有匹配的历史对话。</div>';
}

function search() {
  showDialog(`检索历史问答 · ${project().name}`, `
    <div class="search-field">
      ${icon('search')}
      <input id="history-query" type="search" aria-label="搜索关键词" placeholder="输入关键词搜索标题或消息内容…" autofocus>
    </div>
    <div class="search-filters">
      <label>时间范围
        <select id="history-period">
          <option value="0">全部时间</option>
          <option value="1">过去 24 小时</option>
          <option value="7">近 7 天</option>
          <option value="30">近 30 天</option>
        </select>
      </label>
      <label>关联知识点
        <select id="history-topic">
          <option value="">全部知识点</option>
          ${topics().map(pt => `<option value="${pt.id}">${safe(pt.name)}</option>`).join('')}
        </select>
      </label>
    </div>
    <div class="dialog-list" id="history-results"></div>`);
  searchResults();
  $('#history-query')?.focus();
}

/* ---------- Practice Quiz ---------- */
function practice(id) {
  const list = pointsInScope();
  const pt = pointById(id) || [...list].sort((a, b) => (mastery(a) ?? -1) - (mastery(b) ?? -1))[0];
  if (!pt || !pt.question) return notify('请先上传课程资料，系统将为你自动生成知识点与训练题。');
  showDialog(`巩固练习 · ${pt.name}`, `
    <form id="practice-form" data-id="${pt.id}">
      <fieldset>
        <legend>${safe(pt.question)}</legend>
        ${pt.options.map((opt, idx) => `
          <label class="quiz-option">
            <input type="radio" name="answer" value="${idx}" required>
            <span>${safe(opt)}</span>
          </label>`).join('')}
      </fieldset>
      <div class="page-actions">
        <button type="submit" class="primary-button">提交并判分</button>
      </div>
    </form>`);
}

function submitAttempt(form) {
  const item = pointById(form.dataset.id);
  const choice = new FormData(form).get('answer');
  if (!item || choice == null) return;
  const correct = Number(choice) === item.correct;
  project().attempts.push({
    pointId: item.id,
    conversationId: current()?.id || null,
    correct,
    date: new Date().toISOString(),
  });
  persistDraft();
  save();
  render();

  if (correct) {
    StudyPet.say(`漂亮！「${item.name}」答对啦，成长经验 +40 XP！`, { duration: 4800, nextMood: 'happy' });
  } else {
    StudyPet.say(`没关系，看完解析后再来挑战「${item.name}」吧～`, { duration: 4800 });
  }

  showDialog(correct ? '回答正确！+40 XP' : '再看一眼解析', `
    <div class="feedback-box ${correct ? 'tone-emerald' : 'tone-coral'}">
      <strong>${correct ? icon('check-circle') : icon('lightbulb')}${correct ? '已同步更新你的学习档案掌握度' : '解析与思路提示'}</strong>
      <p>${safe(item.feedback)}</p>
    </div>
    <div class="page-actions">
      <button type="button" class="primary-button" data-action="close-dialog">完成</button>
      <button type="button" class="outline-button" data-action="navigate" data-page="progress">查看学习档案</button>
    </div>`);
}

/* ---------- Conversation Menu (including Step 4 two-step confirmed delete) ---------- */
function conversationMenu() {
  const item = current();
  if (!item) return;
  showDialog('对话管理', `
    <div class="dialog-list">
      <button type="button" data-action="pin">${icon('pin')}<span>${item.pinned ? '取消置顶' : '置顶此对话'}</span></button>
      <button type="button" data-action="archive">${icon(item.archived ? 'rotate-ccw' : 'archive')}<span>${item.archived ? '恢复对话' : '归档对话（推荐日常隐藏）'}</span></button>
      <button type="button" data-action="view-scope" data-page="progress">${icon('chart-no-axes-column-increasing')}<span>查看本对话级学习档案</span></button>
      <button type="button" data-action="view-scope" data-page="graph">${icon('network')}<span>查看本对话级知识图谱</span></button>
      <button type="button" class="is-danger" data-action="confirm-delete-conv">${icon('trash')}<span>永久删除此对话（级联清理）</span></button>
    </div>`);
}

function confirmDeleteConversation() {
  const item = current();
  if (!item) return;
  showDialog('二次确认：永久删除对话', `
    <div class="feedback-box tone-coral" style="margin-bottom:14px">
      <strong>${icon('alert-triangle')}不可逆物理删除提醒</strong>
      <p>依据数据库第 4 步物理设计（<code>ON DELETE CASCADE</code> + 清理触发器），删除「${safe(item.title)}」将一并移除该对话下的全部消息、引用记录及对话框专属档案/图谱，项目级档案不受影响。</p>
    </div>
    <div class="page-actions">
      <button type="button" class="danger-button" data-action="delete-conv">${icon('trash')}确认永久删除</button>
      <button type="button" class="outline-button" data-action="close-dialog">取消</button>
    </div>`);
}

/* ---------- Settings, API Configuration & 21-Table DB Architecture Modal ---------- */
function openSettings() {
  const baseVal = StudyAPI.getBase();
  const tokenVal = StudyAPI.getToken();
  showDialog('ClueDesk 设置 · API 联调与 21 表映射', `
    <form id="settings-form" class="fields">
      <div class="field-group">
        <label for="user-nick-input">学生昵称（app_user.nickname）</label>
        <input id="user-nick-input" name="nickname" maxlength="24" value="${safe(state.user.nickname)}" required>
      </div>
      <div class="field-group">
        <label for="user-email-input">绑定邮箱（app_user.email · NOT NULL UNIQUE）</label>
        <input id="user-email-input" name="email" type="email" maxlength="120" value="${safe(state.user.email)}" required>
      </div>
      <div class="field-group">
        <label for="api-base-input">后端 REST API 地址（留空即离线 Mock，支持 /api/v1）</label>
        <div class="api-test-row">
          <input id="api-base-input" name="apiBase" maxlength="200" value="${safe(baseVal)}" placeholder="例如：/api/v1 或 http://localhost:8000/api/v1">
          <button type="button" class="outline-button" id="api-test-btn" data-action="test-api">${icon('zap')}测试 API 连通性</button>
        </div>
        <div id="api-health-status" class="api-status-box" hidden role="status"></div>
        <small class="subtle">已保留协议：<code>GET /health</code>、<code>POST /materials</code> 与 <code>POST /answers</code></small>
      </div>
      <div class="field-group">
        <label for="api-token-input">鉴权 Token（可选 · 如后端使用 JWT Bearer）</label>
        <input id="api-token-input" name="apiToken" type="password" maxlength="512" value="${safe(tokenVal)}" placeholder="若使用 Cookie 鉴权或免鉴权演示，留空即可" autocomplete="off">
      </div>
      <div class="page-actions" style="margin-top:4px">
        <button type="submit" class="primary-button">保存配置</button>
        <button type="button" class="outline-button" data-action="replay-splash">${icon('play')}重播开屏动画</button>
      </div>
    </form>

    <div class="page-subheading" style="margin-top:22px">
      <h2>第 4 步物理设计 · 21 表前端映射</h2>
      <span class="pill-badge tone-neutral">PostgreSQL 17 + pgvector</span>
    </div>
    <div class="schema-list">
      ${Demo.dbSchemaMap.map(([tbl, feat, desc]) => `
        <div class="schema-row">
          <code>${safe(tbl)}</code>
          <span><strong>${safe(feat)}</strong> · ${safe(desc)}</span>
        </div>`).join('')}
    </div>`);
}

async function runApiHealthTest() {
  const btn = $('#api-test-btn');
  const box = $('#api-health-status');
  const baseInput = $('#api-base-input');
  const tokenInput = $('#api-token-input');
  if (!btn || !box) return;
  btn.disabled = true;
  box.hidden = false;
  box.className = 'api-status-box tone-neutral';
  box.innerHTML = `${icon('refresh')}<span>正在请求 <code>${safe((baseInput?.value.trim().replace(/\/+$/, '') || '(未填写)') + '/health')}</code> …</span>`;
  const result = await StudyAPI.healthCheck(baseInput?.value ?? '', tokenInput?.value ?? '');
  btn.disabled = false;
  box.className = `api-status-box ${result.ok ? 'tone-emerald' : result.mode === 'local' ? 'tone-amber' : 'tone-coral'}`;
  box.innerHTML = `${icon(result.ok ? 'check-circle' : 'alert-triangle')}<span>${safe(result.message)}</span>`;
}

/* ==========================================================================
   Action Dispatcher & Event Listeners
   ========================================================================== */
const actions = {
  home: () => navigate('home', { conversation: null, point: null, scope: 'project' }),
  'new-chat': startChat,
  'toggle-theme': () => {
    applyTheme(state.theme === 'dark' ? 'light' : 'dark');
    renderTopbar();
  },
  'toggle-sidebar': () => {
    if (matchMedia('(max-width: 760px)').matches) {
      view.drawer = view.drawer === 'left' ? null : 'left';
    } else {
      view.leftClosed = !view.leftClosed;
    }
    renderDrawers();
  },
  inspector: () => {
    if (matchMedia('(max-width: 1024px)').matches) {
      view.drawer = view.drawer === 'right' ? null : 'right';
    } else {
      view.expanded = !view.expanded;
    }
    renderDrawers();
  },
  'close-inspector': () => {
    view.drawer = null;
    view.expanded = false;
    renderDrawers();
  },
  'close-drawer': () => {
    view.drawer = null;
    renderDrawers();
  },
  'close-dialog': closeDialog,
  'replay-splash': () => {
    closeDialog();
    showSplash(true);
  },
  subject: ({ index }) => {
    view.subject = ['', ...new Set(state.projects.map(item => item.subject))][Number(index)] || '';
    renderHome();
  },
  'fill-subject': ({ value }) => {
    const input = $('#project-subject');
    if (input) {
      input.value = value;
      input.focus();
    }
  },
  'rank-tab': ({ tab }) => {
    view.rankTab = tab;
    renderLeaderboard();
  },
  search,
  projects: projectPicker,
  settings: openSettings,
  'test-api': () => void runApiHealthTest(),
  'set-project': ({ id }) => switchProject(id),
  navigate: ({ page }) => {
    closeDialog();
    navigate(page);
  },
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
    const scope = pointsInScope().some(pt => pt.id === id) ? view.scope : 'project';
    navigate('graph', { point: id, scope });
  },
  'jump-point': ({ project: courseId, id }) => {
    state.projectId = courseId;
    save();
    navigate('graph', { point: id, scope: 'project', conversation: null });
  },
  'ask-point': ({ id }) => {
    view.context = null;
    const pt = pointById(id);
    if (pt) ask(`请结合课件原文详细讲解「${pt.name}」的核心逻辑`);
  },
  'quick-ask': ({ query }) => {
    if (query) ask(query);
  },
  upload: beginUpload,
  original: ({ id }) => void openOriginal(id),
  'select-material': chooseMaterial,
  'use-material': ({ id }) => useMaterial(id),
  unlink: () => {
    closeDialog();
    persistDraft();
    view.context = null;
    if (view.page === 'chat') {
      renderChat(false);
      $('#question')?.focus();
    }
  },
  retry: ({ id }) => {
    const conv = current();
    if (!conv || pending.has(conv.id)) return;
    const failed = conv.messages.find(item => item.id === id);
    const msg = conv.messages.find(item => item.id === failed?.replyTo);
    if (msg) {
      persistDraft();
      void requestAnswer(project(), conv, msg, id);
    }
  },
  source: ({ material, chunk }) => showSource(material, chunk),
  'remote-source': ({ title, quoted }) => showDialog(title || '后端资料原文', `
    <div class="source-heading"><strong>远程检索片段</strong><span class="pill-badge tone-cobalt">后端返回原文</span></div>
    <div class="excerpt"><p>${safe(quoted)}</p></div>`),
  practice: ({ id }) => practice(id),
  scope: ({ scope }) => navigate(view.page, { scope }),
  'view-scope': ({ page }) => {
    closeDialog();
    navigate(page, { scope: 'conversation' });
  },
  'refresh-profile': () => {
    project().profileVersion = (project().profileVersion || 1) + 1;
    save();
    renderProgress();
    notify(`已生成学习档案快照 v${project().profileVersion}`);
  },
  'conversation-menu': conversationMenu,
  'confirm-delete-conv': confirmDeleteConversation,
  'delete-conv': () => {
    const item = current();
    if (!item) return;
    const idx = project().conversations.findIndex(c => c.id === item.id);
    if (idx >= 0) project().conversations.splice(idx, 1);
    save();
    closeDialog();
    startChat();
    notify('已永久删除该对话及其专属关联记录。');
  },
  pin: () => {
    current().pinned = !current().pinned;
    save();
    closeDialog();
    renderSidebar();
  },
  archive: () => {
    current().archived = !current().archived;
    save();
    closeDialog();
    if (current().archived) startChat();
    else renderSidebar();
  },
};

document.addEventListener('click', event => {
  if (event.target.closest('#splash-screen')) {
    hideSplash();
    return;
  }
  const trigger = event.target.closest('[data-action]');
  if (trigger) {
    actions[trigger.dataset.action]?.(trigger.dataset);
    return;
  }
  if (event.target === $('#dialog')) closeDialog();
});

document.addEventListener('submit', async event => {
  const form = event.target;
  if (form.id === 'pet-inline-form') return; // Handled by StudyPet
  event.preventDefault();
  if (form.id === 'composer') ask($('#question').value);
  if (form.id === 'practice-form') submitAttempt(form);
  if (form.id === 'project-form') {
    const name = $('#project-name').value.trim();
    const subject = $('#project-subject').value.trim();
    const description = $('#project-desc').value.trim();
    if (!name || !subject) return notify('请填写课程名称和学科。');
    if (state.projects.some(item => item.name === name && item.subject === subject)) {
      return notify('该学科下已有同名课程。');
    }
    const id = Demo.id();
    const course = {
      id,
      name,
      subject,
      description,
      conversations: [],
      materials: [],
      attempts: [],
      customPoints: [],
      customEdges: [],
      profileVersion: 1,
    };
    const submitter = event.submitter || form.querySelector('[type="submit"]');
    if (submitter) submitter.disabled = true;
    try { await StudySync.saveCourse(course); }
    catch (error) { return notify(error.message); }
    finally { if (submitter) submitter.disabled = false; }
    state.projects.push(course);
    switchProject(id);
    StudyPet.say(`新课程《${name}》建好啦！把课件拖给我就能马上开始整理哦～`, { duration: 5000, nextMood: 'happy' });
  }
  if (form.id === 'settings-form') {
    const nickname = $('#user-nick-input').value.trim();
    const email = $('#user-email-input').value.trim();
    const apiBase = $('#api-base-input').value.trim();
    const apiToken = $('#api-token-input')?.value.trim() || '';
    if (nickname) state.user.nickname = nickname;
    if (email) state.user.email = email;
    StudyAPI.setBase(apiBase);
    StudyAPI.setToken(apiToken);
    save();
    closeDialog();
    render();
    notify(StudyAPI.isRemote ? `已切换至后端 API：${StudyAPI.getBase()}` : '已保存，当前使用离线 Mock 模式。');
  }
});

document.addEventListener('keydown', event => {
  if (event.isComposing || event.keyCode === 229) return;
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    search();
    return;
  }
  if (event.target.id === 'question' && event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    $('#composer')?.requestSubmit();
    return;
  }
  if (event.target.matches('.graph-node-group') && (event.key === 'Enter' || event.key === ' ')) {
    event.preventDefault();
    actions.point({ id: event.target.dataset.id });
    return;
  }
  if (event.key === 'Escape') {
    if (!$('#splash-screen').hidden) hideSplash();
    else if (!$('#dialog').open && view.drawer) actions['close-drawer']();
  }
});

document.addEventListener('input', event => {
  if (event.target.id === 'history-query') searchResults();
  if (event.target.id === 'question') {
    event.target.style.height = 'auto';
    event.target.style.height = Math.min(150, event.target.scrollHeight) + 'px';
  }
});
document.addEventListener('change', event => {
  if (event.target.matches('#history-period, #history-topic')) searchResults();
});

$('#files').addEventListener('change', event => {
  const destination = state.projects.find(item => item.id === uploadTarget) || project();
  void addFiles([...event.target.files], destination, true);
  event.target.value = '';
});

// Unified drag-and-drop file summoning (works on pet, chat composer, and library banner!)
document.addEventListener('dragover', event => {
  if (!event.dataTransfer?.types?.includes('Files')) return;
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
  if (!event.dataTransfer?.types?.includes('Files')) return;
  event.preventDefault();
  const target = event.target.closest('[data-drop]');
  if (!target) return;
  target.classList.remove('dragging');
  const viaPet = target.dataset.drop === 'pet';
  void addFiles([...event.dataTransfer.files], project(), viaPet);
});

for (const width of [760, 1024]) {
  matchMedia(`(max-width: ${width}px)`).addEventListener('change', () => {
    view.drawer = null;
    renderDrawers();
  });
}

/* ==========================================================================
   Bootstrap
   ========================================================================== */
$('#brand-icon').innerHTML = icon('book-open');
$('#sidebar-collapse-icon').innerHTML = icon('panel-left-close');
$('#user-gear-icon').innerHTML = icon('sliders');

StudyPet.init($('#study-pet'), {
  getContext: () => {
    const stats = computeStudyStats();
    const tablet = matchMedia('(max-width: 1024px)').matches;
    return {
      state,
      story: stats.story,
      xp: stats.xp,
      nextChapter: stats.nextChapter,
      isBusy: parseCount > 0 || Boolean(current() && pending.has(current().id)),
      minimized: Boolean(state.petMinimized),
      inspectorOpen: !tablet && view.expanded,
    };
  },
  onRename: nextName => {
    state.petName = nextName;
    save();
    render();
  },
  onFeedFile: () => beginUpload(),
  onQuickQuiz: () => practice(),
  onOpenLeaderboard: () => navigate('leaderboard'),
  onToggleMinimize: minimized => {
    state.petMinimized = minimized;
    save();
    StudyPet.render();
  },
});

applyTheme(state.theme);
render();
showSplash(false);
