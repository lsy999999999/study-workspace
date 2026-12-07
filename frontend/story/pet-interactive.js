'use strict';

/**
 * Interactive Desktop Companion (桌宠)
 * - Intentionally has NO default name until the user sets one.
 * - Accepts drag-and-drop PPTX / DOCX / PDF / TXT / MD files to summon AI Q&A.
 * - Animated vector SVG mascot with mood states (idle, drag, thinking, happy, sleepy).
 */
const StudyPet = (() => {
  let root;
  let mood = 'idle';
  let popoverOpen = false;
  let bubbleText = '';
  let bubbleActions = [];
  let bubbleTimer = null;
  let moodTimer = null;
  let globalDragDepth = 0;

  function renderSvg(currentMood) { return `<img class="captain-sprite mood-${currentMood}" src="assets/captain-simple.png" alt="眼罩小船长领航员">`; }
function legacyPetSvg(currentMood) {
    const isHappy = currentMood === 'happy';
    const isThinking = currentMood === 'thinking';
    const isDrag = currentMood === 'drag';
    const isSleepy = currentMood === 'sleepy';

    const eyes = isHappy
      ? `<path class="pet-eye-happy" d="M27 42c2.2-3 5.8-3 8 0" />
         <path class="pet-eye-happy" d="M45 42c2.2-3 5.8-3 8 0" />`
      : isSleepy
        ? `<path class="pet-eye-happy" d="M27 42h8" />
           <path class="pet-eye-happy" d="M45 42h8" />`
        : `<g class="pet-eyes-blink">
             <circle cx="31" cy="41.5" r="${isDrag ? '4.1' : '3.5'}" fill="#241D1B" />
             <circle cx="49" cy="41.5" r="${isDrag ? '4.1' : '3.5'}" fill="#241D1B" />
             <circle cx="32.2" cy="40.1" r="1.25" fill="#FFFFFF" />
             <circle cx="50.2" cy="40.1" r="1.25" fill="#FFFFFF" />
           </g>`;

    const glasses = isThinking
      ? `<g class="pet-glasses" stroke="#3F3F46" stroke-width="1.6" fill="rgba(255,255,255,0.28)">
           <circle cx="31" cy="41.5" r="7.2" />
           <circle cx="49" cy="41.5" r="7.2" />
           <path d="M38.2 41.5h3.6" fill="none" />
         </g>`
      : '';

    const mouth = isDrag
      ? `<ellipse cx="40" cy="48.5" rx="3.4" ry="2.7" fill="#E26D5A" />`
      : isHappy
        ? `<path d="M36 47.2q4 4.2 8 0" fill="none" stroke="#3A2A24" stroke-width="1.8" stroke-linecap="round" />`
        : `<path d="M37.4 47.5q2.6 2.2 5.2 0" fill="none" stroke="#3A2A24" stroke-width="1.7" stroke-linecap="round" />`;

    const sparkles = (isHappy || isDrag)
      ? `<g class="pet-sparkles" fill="#F59E0B">
           <path d="M12 18l1.4 3.2L16.6 22.6l-3.2 1.4L12 27.2l-1.4-3.2-3.2-1.4 3.2-1.4z" />
           <path d="M68 14l1.1 2.4 2.4 1.1-2.4 1.1-1.1 2.4-1.1-2.4-2.4-1.1 2.4-1.1z" />
         </g>`
      : isThinking
        ? `<g class="pet-think-dots" fill="currentColor">
             <circle cx="64" cy="18" r="2.2" />
             <circle cx="70" cy="12" r="3" />
           </g>`
        : '';

    return `<svg class="pet-svg mood-${currentMood}" viewBox="0 0 80 80" width="64" height="64" aria-hidden="true">
      <defs>
        <linearGradient id="pet-coat" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#FFB97A" />
          <stop offset="100%" stop-color="#F29552" />
        </linearGradient>
      </defs>
      ${sparkles}
      <g class="pet-body-group">
        <!-- Soft drop shadow -->
        <ellipse cx="40" cy="70" rx="20" ry="4" fill="currentColor" opacity="0.1" />
        <!-- Ears -->
        <path class="pet-ear-left" d="M19 34 L15 15 Q14.5 11 18.5 13 L33 23 Z" fill="url(#pet-coat)" />
        <path class="pet-ear-left" d="M20.5 29 L18.5 18 L28 24.5 Z" fill="#FFE6D1" />
        <path class="pet-ear-right" d="M61 34 L65 15 Q65.5 11 61.5 13 L47 23 Z" fill="url(#pet-coat)" />
        <path class="pet-ear-right" d="M59.5 29 L61.5 18 L52 24.5 Z" fill="#FFE6D1" />
        <!-- Round head & mochi body -->
        <path d="M16 45 C16 27 26 20 40 20 C54 20 64 27 64 45 C64 59 54 66 40 66 C26 66 16 59 16 45 Z" fill="url(#pet-coat)" />
        <!-- Cream cheeks / muzzle -->
        <path d="M19 49 C19 42 28 39 40 43 C52 39 61 42 61 49 C61 60 51 65 40 65 C29 65 19 60 19 49 Z" fill="#FFF7EE" />
        <!-- Soft blush -->
        <ellipse cx="24.5" cy="47.5" rx="3.8" ry="2.1" fill="#F27D68" opacity="${isHappy || isDrag ? '0.52' : '0.32'}" />
        <ellipse cx="55.5" cy="47.5" rx="3.8" ry="2.1" fill="#F27D68" opacity="${isHappy || isDrag ? '0.52' : '0.32'}" />
        <!-- Eyes & glasses -->
        ${eyes}
        ${glasses}
        <!-- Tiny nose & mouth -->
        <ellipse cx="40" cy="44.8" rx="2.1" ry="1.5" fill="#3A2A24" />
        ${mouth}
        <!-- Little paws -->
        <ellipse class="pet-paw-l" cx="28" cy="63.5" rx="5" ry="3.2" fill="#FFF7EE" stroke="#EFA062" stroke-width="1" />
        <ellipse class="pet-paw-r" cx="52" cy="63.5" rx="5" ry="3.2" fill="#FFF7EE" stroke="#EFA062" stroke-width="1" />
      </g>
    </svg>`;
  }

  function say(text, { actions = [], duration = 6500, nextMood = null } = {}) {
    bubbleText = text;
    bubbleActions = actions;
    if (nextMood) setMood(nextMood, duration);
    clearTimeout(bubbleTimer);
    if (duration > 0) {
      bubbleTimer = setTimeout(() => {
        bubbleText = '';
        bubbleActions = [];
        render();
      }, duration);
    }
    render();
  }

  function setMood(next, revertAfterMs = 0) {
    mood = next;
    clearTimeout(moodTimer);
    if (revertAfterMs > 0) {
      moodTimer = setTimeout(() => {
        mood = 'idle';
        render();
      }, revertAfterMs);
    }
    render();
  }

  function togglePopover(force) {
    popoverOpen = force !== undefined ? force : !popoverOpen;
    if (popoverOpen) {
      bubbleText = '';
      bubbleActions = [];
    }
    render();
  }

  function getDisplayLabel(state) {
    return state.petName ? state.petName : '未命名伙伴';
  }

  function render() {
    if (!root || typeof getPetContext !== 'function') return;
    const ctx = getPetContext();
    const { state, story, xp, nextChapter, isBusy, minimized, inspectorOpen } = ctx;
    const activeMood = globalDragDepth > 0 ? 'drag' : isBusy ? 'thinking' : mood;
    const displayName = getDisplayLabel(state);
    const hasName = Boolean(state.petName);
    const pct = nextChapter
      ? Math.min(100, Math.round(((xp - story.minXp) / Math.max(1, nextChapter.minXp - story.minXp)) * 100))
      : 100;

    root.classList.toggle('pet-drag-active', globalDragDepth > 0);
    root.classList.toggle('pet-is-minimized', Boolean(minimized));

    if (minimized) {
      root.innerHTML = `
        <button type="button" class="pet-mini-pill" data-pet-action="expand" data-drop="pet" aria-label="展开桌面伙伴" title="点击展开或直接拖入课件">
          <span class="pet-mini-avatar">${renderSvg(activeMood)}</span>
          <span class="pet-mini-text">${hasName ? safe(displayName) : '召唤伙伴'}</span>
        </button>`;
      return;
    }

    const dragPrompt = globalDragDepth > 0
      ? `<div class="pet-bubble pet-bubble-drag" role="status">
           <p>把 PPT / 文档放这里！一起整理新的航海线索</p>
         </div>`
      : bubbleText
        ? `<div class="pet-bubble" role="status">
             <button type="button" class="pet-bubble-close" data-pet-action="dismiss-bubble" aria-label="关闭提示">${icon('x')}</button>
             <p>${safe(bubbleText)}</p>
             ${bubbleActions.length ? `<div class="pet-bubble-actions">${bubbleActions.map((act, idx) =>
               `<button type="button" class="pet-chip" data-pet-bubble-idx="${idx}">${safe(act.label)}</button>`
             ).join('')}</div>` : ''}
           </div>`
        : '';

    const popover = popoverOpen
      ? `<div class="pet-popover" role="dialog" aria-label="伙伴面板">
           <div class="pet-popover-head">
             <div>
               <span class="pet-stage-tag">${safe(story.title)}</span>
               <p class="pet-stage-sub">${safe(story.subtitle)}</p>
             </div>
             <button type="button" class="icon-button" data-pet-action="close-popover" aria-label="关闭">${icon('x')}</button>
           </div>
           <form class="pet-rename-form" id="pet-inline-form">
             <label class="sr-only" for="pet-inline-name">自定义伙伴名字</label>
             <input id="pet-inline-name" name="name" maxlength="20" value="${safe(state.petName)}" placeholder="给它起个专属名字…" autocomplete="off">
             <button type="submit" class="pet-save-btn">保存</button>
           </form>
           <div class="pet-xp-row">
             <div class="pet-xp-meta">
               <span>成长经验 <strong>${xp} XP</strong></span>
               <span>${nextChapter ? `距下一章还差 ${Math.max(0, nextChapter.minXp - xp)} XP` : '已达最高篇章'}</span>
             </div>
             <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
           </div>
           <div class="pet-quick-grid">
             <button type="button" class="pet-quick-btn" data-pet-action="feed-file">
               ${icon('upload')}<span>装载航海资料</span>
             </button>
             <button type="button" class="pet-quick-btn" data-pet-action="quick-quiz">
               ${icon('target')}<span>考我一道薄弱题</span>
             </button>
             <button type="button" class="pet-quick-btn" data-pet-action="open-leaderboard">
               ${icon('trophy')}<span>课程探索榜</span>
             </button>
             <button type="button" class="pet-quick-btn" data-pet-action="minimize">
               ${icon('minimize')}<span>收起到角落</span>
             </button>
           </div>
         </div>`
      : '';

    root.innerHTML = `
      ${popover}
      ${dragPrompt}
      <div class="pet-dock" data-drop="pet">
        <button type="button" class="pet-avatar-btn" data-pet-action="toggle-popover" aria-expanded="${popoverOpen}" aria-label="${hasName ? safe(displayName) : '点击与学习伙伴互动或取名'}" title="点击互动 / 拖入 PPT 或文档召唤 AI">
          <span class="pet-drop-halo" aria-hidden="true"></span>
          ${renderSvg(activeMood)}
        </button>
        <div class="pet-label-bar">
          <button type="button" class="pet-name-pill" data-pet-action="toggle-popover" title="点击自定义伙伴名字">
            <span>${safe(displayName)}</span>
            ${hasName ? '' : '<small>取名</small>'}
          </button>
          <button type="button" class="pet-mini-icon" data-pet-action="feed-file" aria-label="上传资料召唤 AI" title="上传 PPT/文档给它">${icon('upload')}</button>
        </div>
      </div>`;
  }

  function init(container, hooks) {
    root = container;
    window.getPetContext = hooks.getContext;

    root.addEventListener('click', event => {
      const bubbleBtn = event.target.closest('[data-pet-bubble-idx]');
      if (bubbleBtn) {
        event.stopPropagation();
        const action = bubbleActions[Number(bubbleBtn.dataset.petBubbleIdx)];
        bubbleText = '';
        bubbleActions = [];
        render();
        action?.onClick?.();
        return;
      }
      const btn = event.target.closest('[data-pet-action]');
      if (!btn) return;
      event.stopPropagation();
      const action = btn.dataset.petAction;
      if (action === 'toggle-popover') {
        togglePopover();
      } else if (action === 'close-popover') {
        togglePopover(false);
      } else if (action === 'dismiss-bubble') {
        bubbleText = '';
        bubbleActions = [];
        render();
      } else if (action === 'feed-file') {
        togglePopover(false);
        hooks.onFeedFile();
      } else if (action === 'quick-quiz') {
        togglePopover(false);
        hooks.onQuickQuiz();
      } else if (action === 'open-leaderboard') {
        togglePopover(false);
        hooks.onOpenLeaderboard();
      } else if (action === 'minimize') {
        togglePopover(false);
        hooks.onToggleMinimize(true);
      } else if (action === 'expand') {
        hooks.onToggleMinimize(false);
        say('我回来啦！拖入课件或随时点我互动～', { duration: 3600, nextMood: 'happy' });
      }
    });

    root.addEventListener('submit', event => {
      if (event.target.id !== 'pet-inline-form') return;
      event.preventDefault();
      const input = root.querySelector('#pet-inline-name');
      const nextName = input.value.trim();
      hooks.onRename(nextName);
      popoverOpen = false;
      say(nextName ? `以后我就叫「${nextName}」啦！请多关照～` : '名字已清空，随时可以重新为我命名。', {
        duration: 4200,
        nextMood: 'happy',
      });
    });

    // Global drag detection so the pet wakes up and invites file drop immediately
    document.addEventListener('dragenter', event => {
      if (!event.dataTransfer?.types?.includes('Files')) return;
      globalDragDepth++;
      if (globalDragDepth === 1) render();
    });
    document.addEventListener('dragleave', event => {
      if (!event.dataTransfer?.types?.includes('Files')) return;
      globalDragDepth = Math.max(0, globalDragDepth - 1);
      if (globalDragDepth === 0) render();
    });
    document.addEventListener('drop', () => {
      if (globalDragDepth > 0) {
        globalDragDepth = 0;
        render();
      }
    });

    // Close popover when clicking outside (use composedPath so inner re-renders never self-close)
    document.addEventListener('click', event => {
      if (popoverOpen && !event.composedPath().includes(root)) {
        togglePopover(false);
      }
    });

    render();
  }

  return { init, render, say, setMood, togglePopover };
})();
