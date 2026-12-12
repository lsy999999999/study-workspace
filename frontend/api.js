'use strict';

const StudyAPI = (() => {
  const overrideKey = 'study-api-base-override';
  const tokenKey = 'study-api-token-override';

  function readMetaBase() {
    const configured = document.querySelector('meta[name="study-api-base"]')?.content.trim();
    return configured?.replace(/\/+$/, '') || '';
  }

  function getBase() {
    try {
      const override = localStorage.getItem(overrideKey)?.trim();
      if (override) return override.replace(/\/+$/, '');
    } catch { /* ignore storage errors */ }
    return readMetaBase();
  }

  function setBase(url) {
    const cleaned = String(url || '').trim().replace(/\/+$/, '');
    try {
      if (cleaned) localStorage.setItem(overrideKey, cleaned);
      else localStorage.removeItem(overrideKey);
    } catch { /* ignore storage errors */ }
    return getBase();
  }

  function getToken() {
    try {
      return localStorage.getItem(tokenKey)?.trim() || '';
    } catch {
      return '';
    }
  }

  function setToken(token) {
    const cleaned = String(token || '').trim();
    try {
      if (cleaned) localStorage.setItem(tokenKey, cleaned);
      else localStorage.removeItem(tokenKey);
    } catch { /* ignore storage errors */ }
    return getToken();
  }

  function buildHeaders(json = true, customToken = null) {
    const headers = {};
    if (json) headers['Content-Type'] = 'application/json';
    const token = customToken !== null ? String(customToken).trim() : getToken();
    if (token) headers['Authorization'] = token.startsWith('Bearer ') ? token : `Bearer ${token}`;
    return Object.keys(headers).length ? headers : undefined;
  }

  async function request(path, { method = 'POST', body, json = true, timeoutMs = 300000 } = {}) {
    const base = getBase();
    if (!base) throw new Error('当前处于离线模式，未配置后端 API 地址');
    let response;
    try { response = await fetch(base + path, {
      method,
      credentials: 'same-origin',
      headers: buildHeaders(json),
      body: body === undefined ? undefined : (json ? JSON.stringify(body) : body),
      signal: AbortSignal.timeout(timeoutMs),
    }); } catch (cause) {
      throw new Error(cause.name === 'TimeoutError' ? '等待服务超时，请检查后端和模型是否已启动后重试。'
        : '连接不到学习服务，请检查后端是否已启动。', { cause });
    }
    if (!response.ok) {
      const hints = {
        401: '登录凭证已失效，请在个人空间更新 ClueDesk Token。',
        403: '当前账号没有执行此操作的权限。',
        409: '这条记录与已保存的内容冲突，请重新提交。',
        413: '资料超过 50 MiB，请缩小文件后重试。',
        415: '无法读取这种资料格式，请检查文件内容。',
        503: '学习服务暂时不可用，请稍后重试。',
      };
      let detail;
      try { detail = (await response.json()).detail; } catch {}
      const message = typeof detail === 'string' ? detail : detail?.message;
      const error = new Error((response.status === 401 ? hints[401] : message) || hints[response.status] || `请求失败（HTTP ${response.status}）`);
      error.code = detail?.code;
      error.status = response.status;
      throw error;
    }
    if (response.status === 204) return null;
    return response.json();
  }

  async function parseMaterial(file, kind, course, id) {
    if (!getBase()) return Materials.parse(file, kind);
    const form = new FormData();
    form.set('projectId', course.id);
    form.set('materialId', id);
    form.set('file', file);
    const data = await request('/materials', { method: 'POST', body: form, json: false, timeoutMs: 300000 });
    if (!Array.isArray(data.chunks) || data.chunks.length > 200) {
      throw new Error('资料响应格式有误');
    }
    const chunks = data.chunks.map(item => {
      if (typeof item?.text !== 'string' || typeof item.title !== 'string') {
        throw new Error('资料片段格式有误');
      }
      return {
        title: item.title.slice(0, 180),
        text: item.text.slice(0, 2400),
        page: Number.isSafeInteger(item.page) && item.page > 0 ? item.page : undefined,
      };
    });
    return {
      chunks,
      pageCount: Number.isSafeInteger(data.pageCount) && data.pageCount > 0 ? data.pageCount : undefined,
      category: typeof data.category === 'string' && data.category !== 'unclassified' ? data.category : undefined,
    };
  }

  async function getAnswer(course, conversation, message, materialId) {
    if (!getBase()) {
      await new Promise(resolve => setTimeout(resolve, 260));
      return Demo.answer(message.body, course, materialId);
    }
    const data = await request('/answers', {
      method: 'POST',
      body: {
        projectId: course.id,
        conversationId: conversation.id,
        messageId: message.id,
        question: message.body,
        materialId: materialId || null,
      },
    });
    if (typeof data.body !== 'string' || !data.body.trim()) {
      throw new Error('答复响应缺少 body 文本');
    }
    const rawCitations = Array.isArray(data.citations) ? data.citations : [];
    const order = new Set();
    const citations = rawCitations.slice(0, 30).flatMap((item, index) => {
      const displayOrder = Number.isSafeInteger(item?.order) && item.order >= 1 ? item.order : (index + 1);
      if (order.has(displayOrder)) return [];
      const material = course.materials.find(source => source.id === item?.materialId);
      const chunk = material?.chunks.find(c => c.no === item?.chunkNo);
      if (material && chunk && (!materialId || item.materialId === materialId)) {
        order.add(displayOrder);
        return [{ materialId: material.id, chunkNo: chunk.no, order: displayOrder, quoted: item.quoted || chunk.text }];
      }
      // Graceful fallback when backend cites a DB material not cached locally yet
      if (typeof item?.quoted === 'string' && item.quoted.trim()) {
        order.add(displayOrder);
        return [{
          materialId: item.materialId || 'remote',
          chunkNo: Number.isSafeInteger(item.chunkNo) ? item.chunkNo : 1,
          order: displayOrder,
          quoted: item.quoted.slice(0, 2400),
          remoteTitle: item.title || item.materialName || '后端资料原文',
        }];
      }
      return [];
    }).sort((first, second) => first.order - second.order);

    const pointId = (globalThis.Ocean ? Ocean.points(course).find(point => point.id === data.pointId)?.id : Demo.point(course, data.pointId)?.id)
      || course.customPoints?.find(item => item.id === data.pointId)?.id;
    return {
      body: data.body.slice(0, 25000),
      citations,
      pointId,
      followUps: Array.isArray(data.followUps) ? data.followUps.slice(0, 3).map(String) : undefined,
    };
  }

  // Optional REST hooks reserved for full 21-table PostgreSQL backend integration
  const endpoints = {
    health: 'GET /health (连通性检查)',
    materials: 'POST /materials (teaching_material + material_chunk + qwen3-embedding:0.6b)',
    answers: 'POST /answers (chat_message + message_citation + message_knowledge_point)',
    labels: 'GET /materials · PUT /projects/:id/materials/:materialId/labels',
    profiles: 'GET/POST /projects/:id/profiles (learning_profile + profile_knowledge_assessment)',
    graphs: 'GET/POST /projects/:id/graphs (knowledge_graph + graph_node + graph_edge)',
    reviews: 'GET/POST /projects/:id/reviews · POST /attempts',
    exploration: 'GET /projects/exploration',
    search: 'GET /projects/:id/history',
  };

  async function healthCheck(customBase = null, customToken = null) {
    const targetBase = (customBase !== null ? String(customBase).trim() : getBase()).replace(/\/+$/, '');
    if (!targetBase) {
      return { ok: false, mode: 'local', message: '未填写后端地址，当前处于离线 Mock 模式。' };
    }
    const url = targetBase + '/health';
    const started = performance.now();
    try {
      const res = await fetch(url, {
        method: 'GET',
        credentials: 'same-origin',
        headers: buildHeaders(false, customToken),
        signal: AbortSignal.timeout(6000),
      });
      const latency = Math.round(performance.now() - started);
      if (res.ok) {
        return { ok: true, mode: 'remote', status: res.status, latency, message: `连接成功（HTTP ${res.status} · ${latency} ms）` };
      }
      return {
        ok: false,
        mode: 'remote',
        status: res.status,
        latency,
        message: `已触达服务器，但 /health 返回 HTTP ${res.status}（${latency} ms）。请确认后端已提供 GET /health 或检查鉴权。`,
      };
    } catch (error) {
      const hint = error?.name === 'TimeoutError'
        ? '连接超时（6s），请确认后端服务已启动。'
        : '无法连接目标地址，请检查端口是否正确，或后端是否已开启 CORS 跨域放行。';
      return { ok: false, mode: 'remote', message: hint };
    }
  }

  return {
    get isRemote() { return Boolean(getBase()); },
    getBase,
    setBase,
    getToken,
    setToken,
    readMetaBase,
    parseMaterial,
    request,
    async download(path) {
      const response = await fetch(getBase() + path, {
        headers: buildHeaders(false), signal: AbortSignal.timeout(30000), credentials: 'same-origin',
      });
      if (!response.ok) throw new Error(`原件下载失败（HTTP ${response.status}）`);
      return response.blob();
    },
    getAnswer,
    healthCheck,
    endpoints,
  };
})();
