'use strict';

const Materials = (() => {
  const maxFileSize = 50 * 1024 * 1024;
  const maxUnits = 200;
  const maxPartSize = 4 * 1024 * 1024;
  const accept = new Set(['pptx', 'docx', 'pdf', 'txt', 'md']);
  const decoder = new TextDecoder();
  const drawingNs = 'http://schemas.openxmlformats.org/drawingml/2006/main';
  const wordNs = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

  function xml(bytes) {
    if (!bytes) throw new Error('缺少文档正文');
    const document = new DOMParser().parseFromString(decoder.decode(bytes), 'application/xml');
    if (document.querySelector('parsererror')) throw new Error('文档正文无法读取');
    return document;
  }

  function getElements(node, namespace, tag) {
    return [...node.getElementsByTagNameNS(namespace, tag)];
  }

  function paragraphs(document, namespace) {
    return getElements(document, namespace, 'p')
      .map(node => getElements(node, namespace, 't').map(text => text.textContent).join('').trim())
      .filter(Boolean);
  }

  function slidePaths(contents) {
    const pres = contents['ppt/presentation.xml'];
    const rels = contents['ppt/_rels/presentation.xml.rels'];
    if (!pres || !rels) return [];
    const relationNs = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const presentationNs = 'http://schemas.openxmlformats.org/presentationml/2006/main';
    const targets = new Map([...xml(rels).getElementsByTagNameNS('*', 'Relationship')]
      .map(node => [node.getAttribute('Id'), node.getAttribute('Target') || '']));
    return getElements(xml(pres), presentationNs, 'sldId').map(node => {
      const target = targets.get(node.getAttributeNS(relationNs, 'id')) || '';
      const path = new URL(target, 'https://presentation.invalid/ppt/').pathname.slice(1);
      return /^ppt\/slides\/slide\d+\.xml$/.test(path) ? path : '';
    });
  }

  function textChunks(text) {
    const result = [];
    const lines = text.replace(/\r\n?/g, '\n').split('\n');
    let buffer = '';
    let start = 1;
    const push = () => {
      if (buffer.trim()) result.push({ title: `第 ${start} 行起`, text: buffer.trim() });
      buffer = '';
    };
    for (const [index, line] of lines.entries()) {
      if (buffer && (buffer.length + line.length > 900 || !line.trim())) push();
      if (result.length >= maxUnits) break;
      if (!line.trim()) continue;
      if (!buffer) start = index + 1;
      const parts = line.match(/[\s\S]{1,900}/gu) || [];
      for (const [partIndex, part] of parts.entries()) {
        buffer += (buffer ? '\n' : '') + part;
        if (partIndex < parts.length - 1) push();
        if (result.length >= maxUnits) break;
      }
    }
    if (result.length < maxUnits) push();
    return result;
  }

  async function parse(file, kind) {
    if (kind === 'pdf') return { chunks: [], note: 'PDF 已加入资料库。此演示仅支持打开原件。' };
    if (kind === 'txt' || kind === 'md') {
      return { chunks: textChunks(await file.slice(0, 250000).text()) };
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const allowed = kind === 'pptx'
      ? /^(ppt\/presentation\.xml|ppt\/_rels\/presentation\.xml\.rels|ppt\/slides\/slide\d+\.xml)$/
      : /^word\/document\.xml$/;
    let includedSize = 0;
    const contents = fflate.unzipSync(bytes, { filter(entry) {
      if (!allowed.test(entry.name) || entry.originalSize > maxPartSize) return false;
      includedSize += entry.originalSize;
      if (includedSize > 24 * 1024 * 1024) throw new Error('文档正文过大');
      return true;
    } });
    if (kind === 'docx') {
      const chunks = paragraphs(xml(contents['word/document.xml']), wordNs).slice(0, maxUnits)
        .map((text, index) => ({ title: `第 ${index + 1} 个文本段落`, text: text.slice(0, 2400) }));
      return { chunks };
    }
    let order = slidePaths(contents);
    if (!order.length) {
      order = Object.keys(contents).filter(name => /^ppt\/slides\/slide\d+\.xml$/.test(name))
        .sort((first, second) => first.localeCompare(second, undefined, { numeric: true }));
    }
    const chunks = order.slice(0, maxUnits).flatMap((path, index) => {
      if (!contents[path]) return [];
      const lines = paragraphs(xml(contents[path]), drawingNs);
      if (!lines.length) return [];
      return [{ page: index + 1, title: lines[0].slice(0, 75), text: lines.join('\n').slice(0, 2400) }];
    });
    return { chunks, pageCount: order.length || null };
  }

  function location(material, chunk) {
    if (!chunk) return '原件';
    if (chunk.page && material.kind === 'pptx') return `第 ${chunk.page} 张幻灯片`;
    if (chunk.page) return `第 ${chunk.page} 页`;
    return chunk.title;
  }

  return { accept, maxFileSize, parse, location };
})();
