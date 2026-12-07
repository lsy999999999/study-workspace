'use strict';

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

/* Integration with the current authenticated backend and canonical browser workspace. */
(() => {
  'use strict';
  document.querySelector('.story-account > span:last-child').innerHTML = icon('compass');
  // Bring older uploads into the same model used by both UIs, without replacing originals.
  for (const course of state.projects) {
    for (const material of course.materials.filter(item => !item.demo)) Demo.extractCustomPoints(course, material);
  }
  const previousMessage = messageMarkup;
  messageMarkup = function (message) {
    const template = document.createElement('template');
    template.innerHTML = previousMessage(message);
    const answer = template.content.querySelector('.answer-text');
    if (answer) answer.innerHTML = formatAnswerBody(message.body, message.citations);
    return template.innerHTML;
  };
  const originalCitation = citationButton;
  citationButton = function (citation, compact = false) {
    const details = materialDetails(citation);
    if (details.material && details.chunk) return originalCitation(citation, compact);
    if (!citation?.quoted) return '';
    const title = citation.remoteTitle || `资料片段 ${citation.chunkNo || 1}`;
    return `<button type="button" class="${compact ? 'reference-number' : 'reference-link'}" data-action="remote-source" data-title="${safe(title)}" data-quoted="${safe(citation.quoted)}">${compact ? citation.order : `[${citation.order}] ${safe(title)}`}</button>`;
  };
  actions['remote-source'] = ({ title, quoted }) => showDialog(title, `<div class="excerpt">${safe(quoted)}</div>`);

  function connectionSettings() {
    const base = StudyAPI.getBase();
    const modelSettings = base ? new URL(base.replace(/\/api\/v1\/?$/, '') + '/model-settings', location.href) : null;
    showDialog('我的船舱 · 学习服务', `<form id="story-connection-form" class="connection-form">
      <p class="connection-help">两个界面共用学习记录与服务配置。在这里连接课程资料和问答服务。</p>
      <div class="connection-field"><label for="story-api-base">学习服务地址</label><input id="story-api-base" type="text" value="${safe(base)}" placeholder="例如 http://127.0.0.1:8000/api/v1" maxlength="200" spellcheck="false"></div>
      <div class="connection-field"><label for="story-api-token">ClueDesk 登录凭证</label><input id="story-api-token" type="password" value="${safe(StudyAPI.getToken())}" maxlength="512" autocomplete="off"><small class="connection-help">填写账号的 Token；免登录演示服务可留空。</small></div>
      <div id="story-connection-status" class="connection-status" role="status" aria-live="polite" hidden></div>
      <div class="page-actions"><button class="primary-button" type="submit">保存配置</button><button class="outline-button" type="button" data-action="story-test-api">测试连接</button></div>
      ${modelSettings && ['http:', 'https:'].includes(modelSettings.protocol) ? `<a class="text-button" href="${safe(modelSettings.href)}" target="_blank" rel="noopener">管理我的模型服务 ${icon('arrow-up-right')}</a>` : ''}
      <p class="connection-help">资料与答复由学习服务保存；课程探索度、练习和界面偏好保存在此浏览器。</p>
    </form>`);
  }
  actions['connection-settings'] = connectionSettings;
  actions['story-test-api'] = async () => {
    const button = document.querySelector('[data-action="story-test-api"]');
    const box = document.querySelector('#story-connection-status');
    button.disabled = true; box.hidden = false; box.textContent = '正在连接学习服务…';
    const result = await StudyAPI.healthCheck($('#story-api-base').value, $('#story-api-token').value);
    if (button.isConnected) { button.disabled = false; box.textContent = result.message; }
  };
  document.addEventListener('submit', event => {
    if (event.target.id !== 'story-connection-form') return;
    event.preventDefault();
    if (parseCount || pending.size) return notify('请等待当前资料或答复处理完成，再更换服务。');
    StudyAPI.setBase($('#story-api-base').value);
    StudyAPI.setToken($('#story-api-token').value);
    closeDialog(); render();
    notify(StudyAPI.isRemote ? '学习服务配置已保存，两个界面均已更新。' : '已切换为本地试航。');
  });
  render();
})();
