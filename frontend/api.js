'use strict';

const StudyAPI = (() => {
  const overrideKey = 'study-api-base-override';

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

  async function request(path, { method = 'POST', body, json = true, timeoutMs = 45000 } = {}) {
    const base = getBase();
    if (!base) throw new Error('当前处于离线模式，未配置后端 API 地址');
    const response = await fetch(base + path, {
      method,
      credentials: 'same-origin',
      headers: json ? { 'Content-Type': 'application/json' } : undefined,
      body: body === undefined ? undefined : (json ? JSON.stringify(body) : body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) throw new Error(`请求失败（HTTP ${response.status}）`);
    if (response.status === 204) return null;
    return response.json();
  }

  async function parseMaterial(file, kind, course, id) {
    if (!getBase()) return Materials.parse(file, kind);
    const form = new FormData();
    form.set('projectId', course.id);
    form.set('materialId', id);
    form.set('file', file);
    const data = await request('/materials', { method: 'POST', body: form, json: false });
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
    if (typeof data.body !== 'string' || !data.body.trim() || !Array.isArray(data.citations)) {
      throw new Error('答复响应格式有误');
    }
    const order = new Set();
    const citations = data.citations.slice(0, 30).map(item => {
      const material = course.materials.find(source => source.id === item?.materialId);
      const chunk = material?.chunks.find(chunk => chunk.no === item.chunkNo);
      if (!chunk || !Number.isSafeInteger(item.order) || item.order < 1 || order.has(item.order)
        || (materialId && item.materialId !== materialId)) {
        throw new Error('答复引用与课程资料不匹配');
      }
      order.add(item.order);
      return { materialId: material.id, chunkNo: chunk.no, order: item.order, quoted: chunk.text };
    }).sort((first, second) => first.order - second.order);
    const pointId = Demo.point(course, data.pointId)?.id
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
    materials: 'POST /materials (teaching_material + material_chunk + qwen3-embedding:0.6b)',
    answers: 'POST /answers (chat_message + message_citation + message_knowledge_point)',
    projects: 'GET/POST/DELETE /projects (study_project)',
    conversations: 'GET/POST/PATCH/DELETE /conversations (conversation)',
    profiles: 'GET/POST /projects/:id/profiles (learning_profile + profile_knowledge_assessment)',
    graphs: 'GET/POST /projects/:id/graphs (knowledge_graph + graph_node + graph_edge)',
    reviews: 'GET/POST /projects/:id/reviews (review_plan + review_task + practice_question + practice_attempt)',
    search: 'POST /projects/:id/search (pgvector HNSW cosine Top-K + SQL filter)',
  };

  async function healthCheck() {
    if (!getBase()) return { ok: false, mode: 'local', message: '离线 Mock 模式' };
    try {
      const res = await fetch(getBase() + '/health', { method: 'GET', signal: AbortSignal.timeout(5000) });
      return { ok: res.ok, mode: 'remote', status: res.status };
    } catch (error) {
      return { ok: false, mode: 'remote', message: error.message };
    }
  }

  return {
    get isRemote() { return Boolean(getBase()); },
    getBase,
    setBase,
    readMetaBase,
    parseMaterial,
    getAnswer,
    healthCheck,
    endpoints,
  };
})();
