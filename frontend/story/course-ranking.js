'use strict';

// One exploration source for course covers, the map counters and the personal ranking.
const CourseExploration = (() => {
  let phase = 'local', paintFrame = null, requestNumber = 0, remote = new Map(), account = '';
  const identity = () => `${StudyAPI.getBase()}\n${StudyAPI.getToken()}`;
  function stats(course, local = Ocean.localStats(course)) {
    if (!StudyAPI.isRemote) return { ...local, source: 'local', stale: false };
    const saved = account === identity() ? remote.get(course.id) : null;
    return { groups: local.groups, storms: 0, total: 0, known: 0, assessed: 0, exploration: 0,
      ...saved, source: saved ? 'database' : 'pending', stale: false };
  }

  function rows() {
    const sorted = state.projects.map((course, index) => ({ course, index, ...stats(course) }))
      .sort((a, b) => Number(b.total > 0) - Number(a.total > 0) || b.exploration - a.exploration || a.index - b.index);
    let rank = 0, previous = null;
    sorted.forEach((row, index) => {
      if (!row.total) { row.rank = null; return; }
      if (row.exploration !== previous) rank = index + 1;
      row.rank = rank;
      previous = row.exploration;
    });
    return sorted;
  }

  function syncLabel() {
    if (!StudyAPI.isRemote) return '本机学习记录 · 两种界面共用 · 随练习即时更新';
    if (phase === 'loading') return '正在读取数据库记录…';
    if (phase === 'error') return '无法读取数据库记录，请检查连接后刷新。';
    return phase === 'remote' ? '数据库学习记录 · 随提交练习更新' : '等待数据库记录';
  }

  function courseNames(list) {
    return list.map(row => `「${safe(row.course.name)}」`).join('、');
  }

  function courseButton(course, page, label, style = 'outline-button') {
    return `<button class="${style}" data-action="rank-course" data-id="${safe(course.id)}" data-page="${page}" data-course-rank-key="${page}-${safe(course.id)}">${label}${icon('arrow-up-right')}</button>`;
  }

  function advice(list) {
    const eligible = list.filter(row => row.total > 0);
    if (!eligible.length) return `<section class="cr-advice"><div class="cr-section-label">${icon('compass')}下一段航行建议</div><h3>先装载资料，绘出你的第一片海。</h3><p>有了课程知识点后，这里会按探索度排列海域，并为你选择优先补给的科目。</p><button class="primary-button" data-action="${state.projects.length ? 'rank-course' : 'projects'}" ${state.projects.length ? `data-id="${safe(state.projects[0].id)}" data-page="library"` : ''}>${state.projects.length ? '前往资料舱' : '创建第一门课程'}${icon('arrow-up-right')}</button></section>`;
    const assessed = eligible.filter(row => row.assessed > 0);
    if (!assessed.length) return `<section class="cr-advice"><div class="cr-section-label">${icon('compass')}下一段航行建议</div><h3>先做一次初测，再判断航向。</h3><p>目前 ${eligible.length} 门课程的知识点都还没有测评记录。0% 表示尚未探索，不直接代表你不擅长；建议先在每门课程各完成 2—3 次登岛自测。</p>${courseButton(eligible[0].course, 'review', '开始初次补给')}</section>`;
    const highest = assessed[0].exploration;
    const lowest = Math.min(...assessed.map(row => row.exploration));
    const leaders = assessed.filter(row => row.exploration === highest);
    const weakest = assessed.filter(row => row.exploration === lowest);
    const unassessed = eligible.filter(row => row.assessed === 0);
    const priority = weakest[0];
    let headline, summary;
    if (assessed.length === 1) {
      headline = '先稳住已探索海域，再补齐测评。';
      summary = `目前只有${courseNames(assessed)}有测评记录，探索度为 ${highest}%。${unassessed.length ? `其余 ${unassessed.length} 门课程先完成初测，再比较科目间的探索情况。` : '继续补给未探索的知识点，积累更多练习记录。'}`;
    } else if (highest === lowest) {
      headline = highest === 100 ? '所有已测海域，均已点亮。' : '各片已测海域，航程齐头并进。';
      summary = `已有测评的 ${assessed.length} 门课程探索度均为 ${highest}%，暂不区分相对优势和薄弱科目。${highest === 100 ? '接下来用混合练习和间隔复习保持掌握。' : '建议优先选择近期有测验、或风暴较多的课程补给。'}`;
    } else {
      headline = '稳住优势海域，给薄弱科目多一点补给。';
      summary = `${courseNames(leaders)}探索较充分（${highest}%）；${courseNames(weakest)}相对待加强（${lowest}%），相差 ${highest - lowest} 个百分点。建议下一轮优先安排${courseNames(weakest)}的未探索知识点。`;
    }
    const localTopics = priority.source === 'local' ? Ocean.points(priority.course)
      .map(point => ({ point, value: Ocean.status(point, priority.course) }))
      .filter(item => item.value.level == null || item.value.level < 50)
      .sort((a, b) => (a.value.level ?? -1) - (b.value.level ?? -1)).slice(0, 3) : [];
    return `<section class="cr-advice"><div class="cr-section-label">${icon('compass')}下一段航行建议</div><h3>${headline}</h3><p>${summary}</p>
      <div class="cr-advice-pair"><div><span>相对优势海域</span><strong>${assessed.length > 1 && highest > lowest ? courseNames(leaders) : '继续观察'}</strong><small>${assessed.length > 1 && highest > lowest ? '保留少量复习，保持航线清晰' : '暂不做优势科目判断'}</small></div><div><span>优先补给海域</span><strong>${highest === 100 && lowest === 100 ? '保持各科复习' : courseNames(weakest)}</strong><small>${highest === 100 && lowest === 100 ? '安排混合题与间隔复习' : '先回顾概念与例题，再完成 2—3 次自测'}</small></div></div>
      ${localTopics.length ? `<p class="cr-topic-hint">可先补给：${localTopics.map(item => `${safe(item.point.name)}（${item.value.level == null ? '未测' : item.value.level + '%'}）`).join('、')}。</p>` : ''}
      ${unassessed.length ? `<p class="cr-topic-hint">另有 ${courseNames(unassessed)}尚未初测，先做自测再判断是否薄弱。</p>` : ''}
      <div class="cr-advice-actions">${courseButton(priority.course, 'review', highest === 100 && lowest === 100 ? '安排巩固复习' : '前往补给航线', 'primary-button')}${courseButton(priority.course, 'graph', '查看这片海域')}</div>
    </section>`;
  }

  function paint() {
    const container = document.querySelector('#course-ranking-content');
    if (!container || !document.querySelector('#dialog').open) return;
    const list = rows(), ranked = list.filter(row => row.total > 0), waiting = list.filter(row => !row.total);
    const focusedKey = document.activeElement?.dataset.courseRankKey;
    const scroll = document.querySelector('#dialog').scrollTop;
    const status = document.querySelector('#course-ranking-status');
    status.textContent = syncLabel(list);
    status.dataset.phase = phase;
    const refreshButton = document.querySelector('[data-action="rank-refresh"]');
    refreshButton.disabled = phase === 'loading';
    refreshButton.setAttribute('aria-busy', String(phase === 'loading'));
    container.innerHTML = `<div class="cr-overview"><span>${icon('waves')}<b>${state.projects.length}</b> 片课程海域</span><span>${icon('map')}<b>${ranked.reduce((sum, row) => sum + row.known, 0)}</b> / ${ranked.reduce((sum, row) => sum + row.total, 0)} 座岛已探索</span></div>
      <div class="cr-columns"><span>我的课程 · 按探索度从高到低</span><span>海域探索度</span></div>
      ${ranked.length ? `<ol class="cr-list">${ranked.map(row => `<li class="cr-row ${row.rank === 1 ? 'cr-leading' : ''}" data-course-id="${safe(row.course.id)}" data-exploration="${row.exploration}">
        <span class="cr-position" aria-label="第 ${row.rank} 名">${String(row.rank).padStart(2, '0')}</span>
        <div class="cr-course"><button data-action="rank-course" data-id="${safe(row.course.id)}" data-page="graph" data-course-rank-key="graph-${safe(row.course.id)}">${safe(row.course.name)}${icon('arrow-up-right')}</button><p>${safe(row.course.subject || '我的课程')} · ${row.known} / ${row.total} 座岛已探索${row.assessed === 0 ? ' · 待初测' : ''}</p><progress max="100" value="${row.exploration}" aria-label="${safe(row.course.name)}探索度 ${row.exploration}%"></progress></div>
        <strong class="cr-percent">${row.exploration}<small>%</small></strong>
      </li>`).join('')}</ol>` : '<div class="cr-empty">海图还在等待绘制，装载资料后即可开始探索。</div>'}
      ${waiting.length ? `<section class="cr-waiting"><h3>待启航海域 <span>${waiting.length}</span></h3><p>暂无知识点，暂不参与排序和强弱比较。</p>${waiting.map(row => `<div><span>${safe(row.course.name)}</span>${courseButton(row.course, 'library', '装载资料', 'text-button')}</div>`).join('')}</section>` : ''}
      ${advice(list)}<p class="cr-definition">探索度 = 掌握度达到 50% 的知识点数 ÷ 课程知识点总数 × 100%，四舍五入到整数；同值并列。新资料中的知识点计入总数，课程规模不同，排行用于比较自己的学习覆盖情况。</p>
      <p class="cr-data-note">${StudyAPI.isRemote ? '统计已保存的知识点评估及练习得分。' : '课程探索度保存在此浏览器，两种界面共用。'}</p>`;
    if (focusedKey) [...container.querySelectorAll('[data-course-rank-key]')].find(element => element.dataset.courseRankKey === focusedKey)?.focus({ preventScroll: true });
    document.querySelector('#dialog').scrollTop = scroll;
  }

  function queuePaint() {
    if (paintFrame !== null) return;
    paintFrame = requestAnimationFrame(() => { paintFrame = null; paint(); });
  }

  async function refresh() {
    const request = ++requestNumber;
    const currentAccount = identity();
    if (account !== currentAccount) remote = new Map();
    account = currentAccount;
    phase = StudyAPI.isRemote ? 'loading' : 'local';
    queuePaint();
    if (!StudyAPI.isRemote) return;
    try {
      const result = await StudyAPI.request('/projects/exploration', { method: 'GET' });
      if (request !== requestNumber || account !== identity()) return;
      remote = new Map(result.items.map(row => [row.projectId, row]));
      phase = 'remote';
      if (!document.querySelector('#dialog').open) render();
    } catch {
      if (request !== requestNumber || account !== identity()) return;
      remote = new Map();
      phase = 'error';
    }
    queuePaint();
  }


  function open() {
    showDialog('我的课程海域探索榜', `<div class="course-ranking"><div class="cr-hero"><span class="cr-hero-icon">${icon('trophy')}</span><div><span class="cr-eyebrow">MY LEARNING OCEAN</span><h3>看见所长，也找到下一片海。</h3><p>把自己的课程放在一起，规划更均衡的航程。</p></div></div><div class="cr-sync"><span id="course-ranking-status" role="status" aria-live="polite"></span><button class="text-button" data-action="rank-refresh">${icon('rotate-ccw')}刷新</button></div><div id="course-ranking-content"></div></div>`);
    paint();
    refresh();
  }

  document.addEventListener('study:state-changed', queuePaint);
  actions['rank-refresh'] = () => refresh();
  actions['rank-course'] = ({ id, page }) => {
    if (!state.projects.some(course => course.id === id)) return;
    switchProject(id);
    navigate(['graph', 'review', 'library'].includes(page) ? page : 'graph', { conversation: null, scope: 'project', point: null });
  };
  // Refresh the local ranking after the global service is available.
  setTimeout(refresh, 0);
  return { stats, rows, open, refresh };
})();
globalThis.CourseExploration = CourseExploration;
