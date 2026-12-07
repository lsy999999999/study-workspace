/* Runs before styles so a remembered appearance never flashes the other UI. */
(() => {
  'use strict';
  const root = new URL('.', document.currentScript.src);
  const story = new URL('story/', root);
  const active = location.pathname.startsWith(story.pathname) ? 'story' : 'minimal';
  const requested = new URL(location.href).searchParams.get('appearance');
  let preferred = active;
  try {
    if (['minimal', 'story'].includes(requested)) {
      preferred = requested;
      localStorage.setItem('study-appearance-v1', preferred);
    } else {
      preferred = localStorage.getItem('study-appearance-v1') || active;
    }
    const transfer = JSON.parse(sessionStorage.getItem('study-appearance-transfer') || 'null');
    if (transfer?.target === active && Date.now() - transfer.at < 300000) {
      document.documentElement.dataset.appearanceArriving = active;
      // Keep the same curtain across the document navigation, including slow assets.
      const style = document.createElement('style');
      style.id = 'appearance-arrival-cover';
      style.textContent = `html::after{content:'';position:fixed;inset:0;z-index:2147483646;background:${active === 'story' ? '#dceff3' : '#f5f5f3'}}`;
      document.head.append(style);
    }
  } catch { /* Direct links and switching also work without browser storage. */ }
  document.documentElement.dataset.appearance = active;
  window.StudyAppearanceRoot = root.href;
  if (['minimal', 'story'].includes(preferred) && preferred !== active) {
    const target = preferred === 'story' ? story : root;
    target.searchParams.set('appearance', preferred);
    location.replace(target.href);
  }
})();
