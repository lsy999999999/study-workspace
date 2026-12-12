'use strict';

const StudySync = (() => {
  const graphs = new Map();
  const path = (course, resource = '') => `/projects/${encodeURIComponent(course.id)}${resource}`;
  const identity = () => JSON.stringify([StudyAPI.getBase(), StudyAPI.getToken()]);
  let account = identity();
  let loaded = '';
  let pendingKey = '';
  const projectId = () => project()?.id;
  const conversationId = () => view.scope === 'conversation' ? current()?.id : null;
  const graphKey = (course, conversation) => JSON.stringify([course.id, conversation || null]);
  const entry = (course, material) => path(course, '/materials/' + encodeURIComponent(material.id));

  function orderedPoints(record) {
    const ids = new Map(record.nodes.map(node => [node.id, node]));
    const remaining = new Set(ids.keys());
    const prerequisites = record.edges.filter(edge => /前置|先修|基础|prerequisite/i.test(edge.relation));
    const order = [];
    while (remaining.size) {
      const sorted = [...remaining].sort((a, b) => ids.get(a).name.localeCompare(ids.get(b).name, 'zh-CN'));
      const next = sorted.find(id => !prerequisites.some(edge => edge.target === id && remaining.has(edge.source))) ?? sorted[0];
      remaining.delete(next);
      order.push(ids.get(next));
    }
    return order;
  }

  function adoptGraph(course, conversation, record) {
    if (!record) { graphs.delete(graphKey(course, conversation)); return; }
    graphs.set(graphKey(course, conversation), {
      points: orderedPoints(record).map(node => ({ id: `kg-${node.id}`, name: node.name,
        explanation: node.description || '', subtitle: '知识图谱', chapter: '知识图谱',
        tone: 'cobalt', color: 'sage', icon: 'network', followUps: [], level: 0 })),
      edges: record.edges.map(edge => ({ from: `kg-${edge.source}`, to: `kg-${edge.target}`,
        label: edge.relation, note: edge.description })),
    });
    // Refresh the visible map without disturbing its active dialog.
    if (view.page === 'graph' && projectId() === course.id && !document.querySelector('#dialog').open) render();
  }

  function graphFor(course) {
    if (!StudyAPI.isRemote || account !== identity()) return undefined;
    const conversation = projectId() === course.id ? conversationId() : null;
    return graphs.get(graphKey(course, conversation));
  }

  function keepLocal() {
    const projects = state.projects.filter(course => !course.serverOnly).map(course => ({ ...course,
      materials: course.materials.filter(material => !material.serverOnly),
    }));
    if (!projects.length) return Demo.seed();
    return { ...state, projects, projectId: projects.some(course => course.id === state.projectId) ? state.projectId : projects[0].id };
  }

  function resetAccount() {
    const current = identity();
    if (account === current) return;
    const local = keepLocal();
    state.projects = local.projects;
    state.projectId = local.projectId;
    graphs.clear();
    loaded = pendingKey = '';
    account = current;
  }

  async function refresh(force = false) {
    resetAccount();
    if (!StudyAPI.isRemote) return;
    const snapshot = account;
    const selection = JSON.stringify([snapshot, projectId(), view.page, conversationId()]);
    if ((!force && loaded === selection) || pendingKey === selection) return;
    pendingKey = selection;
    const course = project();
    const conversation = conversationId();
    const selectedPage = view.page;
    try {
      const graph = selectedPage === 'graph'
        ? StudyAPI.request(path(course, '/graphs') + (conversation ? `?conversationId=${encodeURIComponent(conversation)}` : ''), { method: 'GET' })
          .catch(error => { if (error.status === 404) return null; throw error; }) : Promise.resolve(null);
      const listing = selectedPage === 'library' || selectedPage === 'chat' || selectedPage === 'graph';
      const materials = listing ? fetchMaterials(course) : Promise.resolve(null);
      const [projects, manifest, record] = await Promise.all([StudyAPI.request('/projects', { method: 'GET' }), materials, graph]);
      if (snapshot !== identity() || pendingKey !== selection) return;
      loaded = selection;
      let changed = false;
      for (const item of projects.items) {
        const existing = state.projects.find(candidate => candidate.id === item.id);
        if (!existing) {
          state.projects.push({ ...item, subject: item.subject || '我的课程', conversations: [], materials: [], attempts: [], serverOnly: true });
          changed = true;
        } else if (item.subject && (existing.name !== item.name || existing.subject !== item.subject || existing.description !== item.description)) {
          Object.assign(existing, { name: item.name, subject: item.subject, description: item.description });
          changed = true;
        }
      }
      if (manifest) {
        const originals = new Map(course.materials.map(item => [item.id, item]));
        const merged = course.materials.filter(item => !item.serverOnly);
        for (const item of manifest) {
          const local = originals.get(item.materialId);
          if (local && !local.serverOnly) {
            const category = item.category === 'unclassified' ? '待分类' : item.category;
            if (local.category !== category || !local.remote) changed = true;
            Object.assign(local, { category, remote: true });
            continue;
          }
          merged.push({ ...item, id: item.materialId, kind: item.format, chunks: local?.chunks || [],
            category: item.category === 'unclassified' ? '待分类' : item.category, remote: true, serverOnly: true });
        }
        if (JSON.stringify(merged.map(x => [x.id,x.category])) !== JSON.stringify(course.materials.map(x => [x.id,x.category]))) changed = true;
        course.materials = merged;
      }
      if (selectedPage === 'graph') adoptGraph(course, conversation, record);
      if (changed && !document.querySelector('#dialog').open && !pending.size && !parseCount) {
        persistDraft();
        render();
      }
    } catch (error) {
      if (force && snapshot === identity()) notify(error.message);
    } finally {
      if (pendingKey === selection) pendingKey = '';
    }
  }

  async function fetchMaterials(course) {
    const items = [];
    let next;
    do {
      const params = new URLSearchParams({ projectId: course.id });
      if (next) params.set('before', next);
      const page = await StudyAPI.request(`/materials?${params}`, { method: 'GET' });
      items.push(...page.items);
      next = page.next;
    } while (next);
    return items;
  }

  async function saveCourse(course) {
    if (!StudyAPI.isRemote) return;
    return StudyAPI.request(path(course), { method: 'PUT', body: {
      name: course.name, subject: course.subject, description: course.description || '',
    } });
  }

  function lookupMaterial(course, item) {
    return StudyAPI.request(entry(course, item), { method: 'GET' });
  }

  return { adoptGraph, graphFor, keepLocal, refresh, resetAccount, saveCourse, lookupMaterial,
    original: (course, item) => StudyAPI.download(entry(course, item) + '/file') };
})();
globalThis.StudySync = StudySync;
