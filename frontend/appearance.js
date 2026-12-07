/* Shared navigation between two independent presentations of the same workspace. */
(() => {
  'use strict';
  const active = document.documentElement.dataset.appearance;
  const transferKey = 'study-appearance-transfer';
  let switching = false;
  const symbol = ocean => ocean
    ? '<path d="M12 3v14M12 4 4 14h8m3-7 5 7h-5M3 18h18l-4 4H7z"/>'
    : '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M9 4v16m0-10h11"/>';
  const svg = ocean => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${symbol(ocean)}</svg>`;
  function curtain(target, arriving = false) {
    const element = document.createElement('div');
    element.className = `appearance-curtain to-${target}${arriving ? ' arrived' : ''}`;
    element.setAttribute('aria-hidden', 'true');
    element.innerHTML = `<div>${svg(target === 'story')}<span>${target === 'story' ? '带上好奇，向学海启航' : '回到书桌，专注此刻'}</span></div>`;
    document.body.append(element);
    return element;
  }
  function switchAppearance(target) {
    if (switching || target === active) return;
    if (parseCount > 0 || pending.size || (typeof streaming !== 'undefined' && streaming.size)) {
      notify('资料或答复正在处理中，完成后即可切换界面。');
      return;
    }
    if (document.querySelector('#dialog').open) {
      notify('请先完成或关闭当前窗口，再切换界面。');
      return;
    }
    persistDraft();
    save();
    const snapshot = {
      target, at: Date.now(), projectId: project().id,
      view: { page: view.page, conversation: view.conversation, point: view.point, scope: view.scope, context: view.context, expanded: view.expanded },
      drafts: [...drafts],
    };
    try {
      localStorage.setItem('study-appearance-v1', target);
      sessionStorage.setItem(transferKey, JSON.stringify(snapshot));
      sessionStorage.setItem('study-splash-seen', '1');
    } catch { /* Navigation remains usable when storage is disabled. */ }
    switching = true;
    curtain(target);
    const next = new URL(target === 'story' ? 'story/' : './', window.StudyAppearanceRoot);
    next.searchParams.set('appearance', target);
    setTimeout(() => location.assign(next.href), matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 380);
  }
  function mount() {
    const host = document.querySelector('#topbar .top-actions');
    if (!host || host.querySelector('.appearance-switch')) return;
    const group = document.createElement('div');
    group.className = 'appearance-switch';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', '学习界面风格');
    group.innerHTML = [['minimal', '极简版'], ['story', '学海航行']].map(([key, title]) => `<button type="button" aria-pressed="${active === key}" data-appearance-choice="${key}" title="${key === 'story' ? '故事型个性化界面' : 'ClueDesk 极简界面'}">${svg(key === 'story')}<span>${title}</span></button>`).join('');
    group.addEventListener('click', event => {
      const button = event.target.closest('[data-appearance-choice]');
      if (button) switchAppearance(button.dataset.appearanceChoice);
    });
    host.prepend(group);
  }
  const previousTopbar = renderTopbar;
  renderTopbar = function (...args) { const result = previousTopbar(...args); mount(); return result; };
  let incoming;
  try {
    incoming = JSON.parse(sessionStorage.getItem(transferKey) || 'null');
    sessionStorage.removeItem(transferKey);
  } catch { /* No navigation context to restore. */ }
  if (incoming?.target === active && Date.now() - incoming.at < 300000) {
    if (state.projects.some(course => course.id === incoming.projectId)) state.projectId = incoming.projectId;
    const pages = ['home', 'course', 'chat', 'library', 'graph', 'progress', 'review', 'leaderboard'];
    Object.assign(view, incoming.view);
    if (!pages.includes(view.page)) view.page = 'home';
    if (active === 'story' && view.page === 'leaderboard') view.page = 'home';
    if (view.conversation && !current()) { view.conversation = null; view.page = 'course'; }
    if (view.point && !pointById(view.point)) view.point = null;
    for (const entry of incoming.drafts || []) if (Array.isArray(entry) && entry.length === 2) drafts.set(...entry);
    document.querySelector('.dream-splash')?.remove();
    const minimalSplash = document.querySelector('#splash-screen');
    if (minimalSplash) minimalSplash.hidden = true;
    render();
    const cover = curtain(active, true);
    document.querySelector('#appearance-arrival-cover')?.remove();
    requestAnimationFrame(() => requestAnimationFrame(() => cover.classList.add('leaving')));
    setTimeout(() => cover.remove(), 520);
    document.querySelector(`[data-appearance-choice="${active}"]`)?.focus({ preventScroll: true });
  } else {
    document.querySelector('#appearance-arrival-cover')?.remove();
    mount();
  }
  // A back/forward cache restores the old document, including its exit curtain.
  window.addEventListener('pageshow', event => {
    if (!event.persisted) return;
    switching = false;
    document.querySelectorAll('.appearance-curtain').forEach(element => element.remove());
    try { localStorage.setItem('study-appearance-v1', active); } catch {}
  });
})();
