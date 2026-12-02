'use strict';

const StudyAPI = (() => {
  const configured = document.querySelector('meta[name="study-api-base"]')?.content.trim();
  const base = configured?.replace(/\/+$/, '') || '';

  async function send(path, body, json = true) {
    const response = await fetch(base + path, {
      method: 'POST',
      credentials: 'same-origin',
      headers: json ? { 'Content-Type': 'application/json' } : undefined,
      body: json ? JSON.stringify(body) : body,
      signal: AbortSignal.timeout(45000),
    });
    if (!response.ok) throw new Error(`请求失败（HTTP ${response.status}）`);
    return response.json();
  }

  async function parseMaterial(file, kind, course, id) {
    if (!base) return Materials.parse(file, kind);
    const form = new FormData();
    form.set('projectId', course.id);
    form.set('materialId', id);
    form.set('file', file);
    const data = await send('/materials', form, false);
    if (!Array.isArray(data.chunks) || data.chunks.length > 200) throw new Error('资料响应格式有误');
    const chunks = data.chunks.map(item => {
      if (typeof item?.text !== 'string' || typeof item.title !== 'string') throw new Error('资料片段格式有误');
      return { title: item.title.slice(0, 180), text: item.text.slice(0, 2400),
        page: Number.isSafeInteger(item.page) && item.page > 0 ? item.page : undefined };
    });
    return { chunks, pageCount: Number.isSafeInteger(data.pageCount) && data.pageCount > 0 ? data.pageCount : undefined };
  }

  async function getAnswer(course, conversation, message, materialId) {
    if (!base) {
      await new Promise(resolve => setTimeout(resolve, 240));
      return Demo.answer(message.body, course, materialId);
    }
    const data = await send('/answers', {
      projectId: course.id, conversationId: conversation.id, messageId: message.id,
      question: message.body, materialId: materialId || null,
    });
    if (typeof data.body !== 'string' || !data.body.trim() || !Array.isArray(data.citations)) {
      throw new Error('答复响应格式有误');
    }
    const order = new Set();
    const citations = data.citations.slice(0, 30).map(item => {
      const material = course.materials.find(source => source.id === item?.materialId);
      const chunk = material?.chunks.find(chunk => chunk.no === item.chunkNo);
      if (!chunk || !Number.isSafeInteger(item.order) || item.order < 1 || order.has(item.order)
        || (materialId && item.materialId !== materialId)) throw new Error('答复引用与课程资料不匹配');
      order.add(item.order);
      return { materialId: material.id, chunkNo: chunk.no, order: item.order };
    }).sort((first, second) => first.order - second.order);
    return { body: data.body.slice(0, 25000), citations, pointId: Demo.point(course, data.pointId)?.id };
  }

  return { isRemote: Boolean(base), parseMaterial, getAnswer };
})();
