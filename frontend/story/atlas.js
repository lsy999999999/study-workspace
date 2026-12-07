/* Responsive, data-driven atlas using the approved ocean illustration. */
'use strict';
globalThis.KnowledgeAtlas = (() => {
  const phases = ['晨露','破晓','曦光','朝霞','初阳','朝晖','清晨','晴昼','向午','正午','午晴','午后','斜阳','晚照','落日','夕霞','薄暮','暮色','初夜','星芒','星河','星辉','月湾','月华','夜深','夜阑','静夜','子夜'];
  const presets = {1:[0],2:[0,22],3:[0,19,22],4:[0,15,19,22],5:[0,7,15,19,22],6:[0,5,7,15,19,22],7:[0,5,7,13,15,19,22],8:[0,3,5,7,13,15,19,22]};
  let saveQueued = false;
  function phaseName(index) {
    const day = Math.floor(index/phases.length);
    return phases[index%phases.length]+'群岛'+(day ? ` · 第${day+1}航日` : '');
  }
  function initialPhases(count) {
    if (presets[count]) return presets[count];
    return Array.from({length:count},(_,i)=>count<=phases.length ? Math.round(i*(phases.length-1)/(count-1)) : i);
  }
  function namePoints(points, course) {
    const chapters = [...new Set(points.map(p=>p.chapter))];
    if (!chapters.length) return points;
    if (!Array.isArray(course.atlasChapterNames)) course.atlasChapterNames = [];
    const registry = course.atlasChapterNames;
    const existing = new Map(registry.map(entry=>[entry.chapter,entry]));
    const initial = registry.length===0 ? initialPhases(chapters.length) : null;
    let next = registry.reduce((max,entry)=>Math.max(max,entry.phase+1),0), changed = false;
    chapters.forEach((chapter,i)=>{
      if (existing.has(chapter)) return;
      const entry = {chapter,phase:initial?initial[i]:next++,order:registry.length};
      registry.push(entry); existing.set(chapter,entry); changed = true;
    });
    // Persist naming once; uploading later never renames chapters already visited.
    if (changed && !saveQueued) {
      saveQueued = true;
      queueMicrotask(()=>{saveQueued=false;if(typeof save==='function')save();});
    }
    return points.map(point=>({...point,archipelago:phaseName(existing.get(point.chapter).phase),chapterOrder:existing.get(point.chapter).order}));
  }

  const templates = {
    1:[[0,0]],
    2:[[-225,-20],[195,110]],
    3:[[-285,-20],[55,-125],[240,215]],
    4:[[-290,-25],[15,-155],[280,150],[-120,340]],
    5:[[-290,-30],[0,-150],[285,0],[-165,235],[205,300]],
    6:[[-290,-30],[0,-150],[285,0],[-205,245],[190,260],[-35,515]],
    7:[[-300,-40],[-20,-160],[290,-15],[-390,220],[-60,205],[295,285],[-160,455]],
  };
  function layout(groups) {
    const chunks = groups.flatMap(group=>Array.from({length:Math.ceil(group.points.length/7)},(_,segment)=>({
      ...group,segment,segments:Math.ceil(group.points.length/7),points:group.points.slice(segment*7,(segment+1)*7),
    })));
    const all = [], coordinates = new Map();
    let rowTop = 110;
    for (let row=0;row<Math.ceil(chunks.length/2);row++) {
      const rowGroups = chunks.slice(row*2,row*2+2);
      let rowHeight = 0;
      rowGroups.forEach((group,col)=>{
        const centerX = rowGroups.length===1 ? 1220 : col===0 ? 575 : 1865;
        const pattern = templates[group.points.length];
        const minY = Math.min(...pattern.map(([,y])=>y));
        const maxY = Math.max(...pattern.map(([,y])=>y));
        const originY = rowTop+230-minY;
        const nodes = group.points.map((point,i)=>{
          const [dx,dy] = pattern[i];
          const item = {point,x:centerX+dx,y:originY+dy,index:i,art:Ocean.hash(point.id)%6};
          coordinates.set(point.id,item);return item;
        });
        const height = 230+maxY-minY+160;
        all.push({...group,nodes,x:centerX-510,y:rowTop,width:1020,height,labelX:centerX-470,labelY:rowTop+60});
        rowHeight = Math.max(rowHeight,height);
      });
      rowTop += rowHeight+130;
    }
    return {groups:all,coordinates,width:2440,height:Math.max(950,rowTop+30)};
  }
  function difficultyScale(point) {return .7+(point.difficulty??3)*.12;}
  function artworkIndex(point) {
    if (/数列极限|洛必达|幂级数/.test(point.name)) return 0;
    if (/两个重要极限|数项级数/.test(point.name)) return 5;
    if (/定义|函数极限|罗尔|^定积分$/.test(point.name)) return 1;
    if (/夹逼|隐函数|级数|泰勒|分部/.test(point.name)) return 4;
    if (/中值|复合|换元/.test(point.name)) return 5;
    if (/运算|微分$|不定积分|单调/.test(point.name)) return 2;
    if (/无穷小/.test(point.name)) return 3;
    return Ocean.hash(point.id)%6;
  }
  function fog(point,index) {
    const scale = difficultyScale(point);
    return `<image class="atlas-local-fog" x="${-150*scale}" y="${-155*scale}" width="${300*scale}" height="${260*scale}" href="assets/atlas/island-fog-${index%3}.png" pointer-events="none"/>`;
  }
  function nodeArt(item,active,course) {
    const {point,x,y} = item, selected=point.id===active, status=Ocean.status(point,course), scale=difficultyScale(point);
    const labelY = 79+(point.difficulty>=4?6:0);
    const title = point.name.length>16 ? point.name.slice(0,15)+'…' : point.name;
    const weather = status.storm?'风暴预警':status.level==null?'未知海域':status.fog?'薄雾未散':'海域晴朗';
    return `<g class="atlas-island ${selected?'is-active':''} ${status.storm?'is-storm':''}" transform="translate(${x} ${y})" role="button" tabindex="0" data-action="dock" data-id="${safe(point.id)}" data-chapter="${safe(point.chapter)}" aria-label="${safe(point.name)}，${status.level==null?'未评估':status.level+'%掌握度'}，${weather}" aria-pressed="${selected}">
      <title>${safe(point.name)} · ${safe(point.archipelago)} · ${safe(point.chapter)}</title>
      <ellipse class="atlas-focus-ring" cy="${30*scale}" rx="${126*scale}" ry="${45*scale}"/>
      <g class="atlas-island-art">${AtlasArt.island({x:0,y:0,d:point.difficulty??3,i:Ocean.hash(point.id)%211,art:artworkIndex(point)})}</g>
      ${status.fog?fog(point,Ocean.hash(point.id)):''}
      ${selected?`<ellipse class="selected-water" cx="0" cy="${30*scale}" rx="${128*scale}" ry="${46*scale}"/><g class="atlas-boat" transform="translate(-122 52)">${AtlasArt.boat()}</g>`:''}
      ${status.storm?`<g class="atlas-tornado" data-for="${safe(point.id)}" transform="translate(122 52) scale(.75)">${AtlasArt.storm}</g>`:''}
      <g class="atlas-node-label" transform="translate(0 ${labelY})"><text class="island-name" text-anchor="middle">${safe(title)}</text><text class="island-level" text-anchor="middle" y="29">${status.level==null?'尚未探索':status.level+'% 掌握'} · ${weather}</text>
      ${selected?'<g class="atlas-dock-label" transform="translate(-63 43)"><rect width="126" height="28" rx="14"/><circle cx="17" cy="14" r="3"/><text x="70" y="19" text-anchor="middle">当前停靠</text></g>':''}</g>
    </g>`;
  }
  function route(a,b,primary=false) {
    const dx=b.x-a.x,dy=b.y-a.y;
    const bend = Math.abs(dx)>700 ? Math.min(a.y,b.y)-210 : Math.min(a.y,b.y)-90;
    const d = primary && Math.abs(dx)>700 ? `M${a.x} ${a.y+12}C${a.x+dx*.32} ${bend} ${b.x-dx*.32} ${bend} ${b.x} ${b.y+12}`
      : `M${a.x} ${a.y+12}C${a.x+dx*.2-dy*.16} ${a.y+dy*.35-65} ${a.x+dx*.8+dy*.12} ${a.y+dy*.65-65} ${b.x} ${b.y+12}`;
    return `<path d="${d}" class="${primary?'atlas-primary-route':'atlas-secondary-route'}"/>`;
  }
  function render(visibleGroups,active,{course,zoom=1,allGroups,edges=[]}) {
    const chart=layout(allGroups), visible=new Set(visibleGroups.flatMap(group=>group.points.map(p=>p.id)));
    const shown=chart.groups.filter(group=>group.nodes.some(node=>visible.has(node.point.id)));
    const isFiltered=visible.size<allGroups.reduce((n,g)=>n+g.points.length,0);
    const bounds=isFiltered ? {
      x:Math.max(0,Math.min(...shown.map(g=>g.x))-70),y:Math.max(0,Math.min(...shown.map(g=>g.y))-40),
      right:Math.min(chart.width,Math.max(...shown.map(g=>g.x+g.width))+70),bottom:Math.max(...shown.map(g=>g.y+g.height))+60,
    } : {x:0,y:0,right:chart.width,bottom:chart.height};
    const width=bounds.right-bounds.x,height=bounds.bottom-bounds.y;
    const paths=[];
    const seen=new Set();
    for(const edge of edges) {
      const a=chart.coordinates.get(edge.from),b=chart.coordinates.get(edge.to),key=[edge.from,edge.to].sort().join('|');
      if(!a||!b||!visible.has(edge.from)||!visible.has(edge.to)||seen.has(key))continue;
      seen.add(key);paths.push(route(a,b));
    }
    const mainRoute=shown.slice(1).map((group,i)=>route(shown[i].nodes[0],group.nodes[0],true)).join('');
    const groupsMarkup=shown.map(group=>{
      const centerX=group.x+group.width/2,centerY=group.y+group.height/2;
      const ordinal=(group.points[0]?.chapterOrder??0)+1;
      return `<g class="atlas-archipelago" data-chapter="${safe(group.chapter)}"><ellipse cx="${centerX}" cy="${centerY}" rx="510" ry="${group.height*.56}" fill="url(#shelf)"/>
        <path d="M${centerX-490} ${centerY-50}C${centerX-480} ${group.y-20} ${centerX+470} ${group.y+5} ${centerX+495} ${centerY+50}S${centerX+200} ${group.y+group.height+100} ${centerX-400} ${group.y+group.height-10}" class="atlas-depth-contour"/>
        <text x="${group.labelX}" y="${group.labelY}" class="atlas-group-name">${safe(group.name)}</text><path d="M${group.labelX} ${group.labelY+18}h29" stroke="#e9f9f8" stroke-opacity=".6" stroke-width="2"/>
        <text x="${group.labelX}" y="${group.labelY+48}" class="atlas-group-sub">第${ordinal}章 · ${safe(group.chapter)}${group.segments>1?` · 分图 ${group.segment+1}/${group.segments}`:''}</text></g>`;
    }).join('');
    const nodes=shown.flatMap(g=>g.nodes).filter(n=>visible.has(n.point.id)).map(n=>nodeArt(n,active,course)).join('');
    const cx=bounds.right-160,cy=bounds.bottom-135;
    return `<svg xmlns="http://www.w3.org/2000/svg" class="atlas-chart atlas-chart-v8" style="width:${zoom*100}%;--atlas-zoom:${zoom}" viewBox="${bounds.x} ${bounds.y} ${width} ${height}" role="group" aria-label="${safe(course.name)}知识海图，按章节从清晨到夜晚探索"><defs>${AtlasArt.defs}</defs>
      <rect x="${bounds.x}" y="${bounds.y}" width="${width}" height="${height}" fill="url(#sea)"/><rect x="${bounds.x}" y="${bounds.y}" width="${width}" height="${height}" fill="url(#grid)"/>
      <text x="${bounds.x+72}" y="${bounds.y+53}" class="atlas-ocean-caption">◇ ${safe(course.name)} · 知识海域</text><text x="${bounds.right-345}" y="${bounds.y+53}" class="atlas-edition">OCEAN ATLAS / V8</text>
      ${groupsMarkup}${paths.join('')}${mainRoute}${nodes}
      <g class="atlas-sea-birds" transform="translate(${bounds.x+width*.48} ${bounds.y+110})"><path d="M-20 0q10-12 20 0 10-12 20 0"/><path d="M50 35q6-8 12 0 6-8 12 0"/></g>
      <g class="atlas-rose" transform="translate(${cx} ${cy})"><circle r="62"/><circle r="50" stroke-dasharray="2 8"/><path d="M0-44 10 0 0 44-10 0Z" fill="#e5f5f5"/><path d="M0-44 0 0-10 0Z" fill="#77a9bb"/><path d="M-44 0H44"/><text y="-77" text-anchor="middle">N</text><text x="77" y="6">E</text><text y="87" text-anchor="middle">S</text><text x="-90" y="6">W</text></g>
      <text x="${bounds.x+72}" y="${bounds.bottom-45}" class="atlas-chart-signature">EXPLORE · CONNECT · UNDERSTAND</text>
    </svg>`;
  }
  function legend() {
    return `<span><svg viewBox="0 0 45 12" aria-hidden="true"><path d="M2 6H43" class="atlas-primary-route"/></svg>主探索航线</span><span><svg viewBox="0 0 45 12" aria-hidden="true"><path d="M2 6H43" stroke="#8db4c4" stroke-width="2" stroke-dasharray="2 7"/></svg>关联知识脉络</span><span><i class="legend-clear"></i>晴朗 ≥ 50%</span><span><i class="legend-fog"></i>迷雾 &lt; 50% 或未测</span><span class="legend-storm"><svg viewBox="-72 -70 144 142" aria-hidden="true"><defs>${AtlasArt.defs}</defs>${AtlasArt.storm}</svg>近期高错误率 · 风暴预警</span><span>岛屿大小对应难度</span>`;
  }
  return {namePoints,phaseName,phases,initialPhases,layout,render,legend,fog};
})();
