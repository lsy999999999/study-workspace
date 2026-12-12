/* Shared atlas state for maps, trails, reports, practice and course rankings. */
'use strict';

const Ocean = (() => {
  const ui = { chapter: '', weather: 'all', query: '', zoom: 1 };
  function hash(value) { return [...value].reduce((total, char) => (total * 31 + char.charCodeAt(0)) >>> 0, 0); }
  function points(course) {
    // The atlas decorates the shared knowledge model; it never invents grades or records.
    const list = Demo.allPoints(course).map((point, index) => ({
      ...point,
      chapter: point.chapter || '课程知识',
      difficulty: point.difficulty ?? null,
      color: point.color || 'sage',
      sourceType: point.materialId ? 'material' : 'demo',
    }));
    return KnowledgeAtlas.namePoints(list, course);
  }
  function edges(course) { return Demo.allEdges(course); }
  function groups(list) {
    const map = new Map();
    for (const point of list) {
      if (!map.has(point.chapter)) map.set(point.chapter,{chapter:point.chapter,name:point.archipelago,points:[]});
      map.get(point.chapter).points.push(point);
    }
    return [...map.values()];
  }
  function status(point,course=project(),scope='project') {
    const history = course.attempts.filter(attempt => attempt.pointId===point.id && (scope!=='conversation'||!current()||attempt.conversationId===current().id));
    const recent = history.slice(-5);
    const level = StudyProgress.mastery(point, course.attempts, scope === 'conversation' ? current()?.id : null);
    const storm = recent.length>=3 && recent.filter(item=>!item.correct).length/recent.length>0.5;
    return {level,storm,fog:level==null||level<50,attempts:history.length,recent:recent.length,errorRate:recent.length?Math.round(recent.filter(item=>!item.correct).length/recent.length*100):null};
  }
  function localStats(course=project()) {
    const list=points(course), known=list.filter(point=>(status(point,course).level??0)>=50).length;
    return {total:list.length,known,assessed:list.filter(point=>status(point,course).level!=null).length,exploration:list.length?Math.round(known/list.length*100):0,storms:list.filter(point=>status(point,course).storm).length,groups:groups(list).length};
  }
  function stats(course=project()) {
    const local=localStats(course);
    return globalThis.CourseExploration ? CourseExploration.stats(course,local) : local;
  }
  function boat(course=project()) {
    return course.activePoint || [...(current()?.messages || [])].reverse().find(message=>message.pointId)?.pointId || Demo.course(course)?.defaultPoint || points(course)[0]?.id;
  }
  return {ui,points,edges,groups,status,stats,localStats,boat,hash};
})();
globalThis.Ocean=Ocean;

Object.assign(iconPaths, {
  sailboat:'<path d="M12 3v14M12 4 4 14h8M15 7l5 7h-5M3 18h18l-4 4H7z"/>',
  waves:'<path d="M2 7q3-4 6 0t6 0 6 0M2 12q3-4 6 0t6 0 6 0M2 17q3-4 6 0t6 0 6 0"/>',
  map:'<path d="m3 5 6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16M15 5v16"/>',
  anchor:'<circle cx="12" cy="5" r="2"/><path d="M12 7v14M8 11h8M3 14v3a9 7 0 0 0 18 0v-3M1 16l2-2 2 2M19 16l2-2 2 2"/>',
  cloud:'<path d="M6 18h12a4 4 0 0 0 .2-8A6.5 6.5 0 0 0 6 8a5 5 0 0 0 0 10Z"/>',
});
destinations.splice(0,4,['library-big','航海资料舱','library'],['map','知识海图','graph'],['compass','航海日志','progress'],['scroll-text','补给航线','review']);
mastery=function(point,scope=view.scope,course=project()){ return Ocean.status(point,course,scope).level; };

function seaLevel(point,course=project()) {const s=Ocean.status(point,course);return s.storm?'风暴预警':s.level==null?'等待勘探':s.fog?'迷雾笼罩':'晴朗海域';}
function seaTag(point) {const s=Ocean.status(point);return `<span class="weather-tag ${s.storm?'storm':s.fog?'fog':'clear'}">${s.storm?'风暴':s.fog?'迷雾':'晴朗'}</span>`;}
function courseName(course=project()) {return /海域$/.test(course.name)?course.name:course.name+'海域';}
function currentIsland() {return pointById(view.point || Ocean.boat()) || topics()[0];}
function coastWave(){return '<svg class="coast-wave" viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true"><path d="M0 65Q150 5 300 60T600 55T1000 35V100H0Z" fill="#3b91b5" opacity=".12"/><path d="M0 80Q200 35 380 77T750 65T1000 70V100H0Z" fill="#fff" opacity=".45"/></svg>';}

renderSidebar=function(){
 const list=project().conversations.filter(item=>!item.archived).sort((a,b)=>Number(Boolean(b.pinned))-Number(Boolean(a.pinned))||b.date.localeCompare(a.date));
 $('#sidebar-content').innerHTML=`<button type="button" class="nav-item story-new-chat" data-action="new-chat">${icon('square-pen')}<span>新建对话</span>${icon('plus')}</button>
 <button class="nav-item all-courses ${view.page==='home'?'chosen':''}" data-action="home">${icon('waves')}海域总览</button>
 <div class="sidebar-group"><div class="group-heading"><h2>我的课程海域</h2>${iconButton('plus','解锁新海域','projects')}</div><div class="sidebar-courses">${state.projects.map(course=>`<button class="nav-item sidebar-course ${course.id===project().id&&view.page!=='home'?'course-active':''}" data-action="set-project" data-id="${safe(course.id)}"><span class="course-mark">${icon('compass')}</span><span>${safe(course.name)}</span><small>${Ocean.stats(course).exploration}%</small></button>`).join('')}</div></div>
 ${view.page!=='home'?`<div class="sidebar-group course-tools"><div class="group-heading"><h2>海域航行台</h2></div><nav>${destinations.map(([symbol,title,page])=>`<button class="nav-item ${view.page===page?'chosen':''}" data-action="navigate" data-page="${page}" ${view.page===page?'aria-current="page"':''}>${icon(symbol)}${title}</button>`).join('')}<button class="nav-item" data-action="leaderboard">${icon('trophy')}课程探索榜</button></nav></div><div class="sidebar-group history"><div class="group-heading"><h2>航行对话</h2><div>${iconButton('search','检索航行记录','search')}${iconButton('square-pen','开启新航程','new-chat')}</div></div>${list.length?list.slice(0,7).map(item=>`<button class="nav-item history-item ${view.page==='chat'&&current()?.id===item.id?'chosen':''}" data-action="conversation" data-id="${safe(item.id)}">${icon(item.pinned?'pin':'messages-square')}<span>${safe(item.title)}</span></button>`).join(''):'<p class="sidebar-empty">第一段航程，等你开启。</p>'}</div>`:''}
 <div class="sidebar-motto">${icon('sailboat')}<p>学海无涯，<br>每一步探索都有回响。</p></div>`;
};
renderTopbar=function(){
 const name=view.page==='home'?'海域总览':view.page==='chat'?current()?.title||'新航程':view.page==='course'?'海域港口':destinations.find(([, ,key])=>key===view.page)?.[1]||'海域港口';
 $('#topbar').innerHTML=`${iconButton('panel-left','展开海域导航','sidebar','id="sidebar-toggle"')}<div class="breadcrumb"><span class="breadcrumb-home">${icon('compass')}</span>${view.page==='home'?`<strong>${name}</strong>`:`<button data-action="set-project" data-id="${safe(project().id)}">${safe(project().name)}</button>${icon('chevron-right')}<strong>${safe(name)}</strong>`}</div><div class="top-actions"><span class="local-badge"><i></i>${StudyAPI.isRemote?'已配置学习服务':'本地试航'}</span><button class="ghost-button clues-toggle" data-action="inspector" aria-expanded="${view.expanded}">${icon('panel-right')}<span>航行罗盘</span></button></div>`;
};
spanScope=function(){return current()?`<div class="scope-toggle" role="group" aria-label="海图范围">${[['project','整片海域'],['conversation','本次航程']].map(([key,label])=>`<button data-action="scope" data-scope="${key}" aria-pressed="${view.scope===key}">${label}</button>`).join('')}</div>`:'';};

renderHome=function(){
 const count=state.projects.reduce((sum,c)=>sum+topics(c).length,0);
 renderSection('海域总览','每一门课程，都是一片值得探索的新世界。',`<div class="harbor-hero"><span class="voyage-eyebrow">THE LEARNING OCEAN</span><h2>以<span class="voyage-keyword">知识</span>为岛，<br>向<span class="voyage-keyword">学海</span>启航。</h2><p>带上好奇心，在每一次提问与练习中<br>点亮属于你的知识版图。</p><button class="primary-button" data-action="navigate" data-page="graph">${icon('sailboat')}继续探索 ${icon('arrow-up-right')}</button><div class="harbor-art">${islandArt(2,4,false,false,true)}</div>${coastWave()}</div><div class="overview-strip"><span>${icon('waves')}<b>${state.projects.length}</b> 片课程海域</span><span>${icon('map')}<b>${count}</b> 座知识岛屿</span><span>${icon('anchor')}<b>${state.projects.reduce((sum,c)=>sum+c.attempts.length,0)}</b> 次实战航行</span></div><div class="page-subheading"><h2>选择你的下一片海域</h2><button class="text-button" data-action="projects">${icon('plus')}解锁新海域</button></div><div class="sea-course-grid">${state.projects.map((c,i)=>{const s=Ocean.stats(c);return `<button class="sea-course-card" data-action="set-project" data-id="${safe(c.id)}"><div class="course-cover cover-${i%3}"><span>${String(i+1).padStart(2,'0')} / SEA</span><svg viewBox="0 0 260 120" aria-hidden="true"><g transform="translate(135 74) scale(.9)">${islandLand(i,4)}</g></svg><span class="course-cover-compass">${icon('compass')}</span></div><div class="course-card-body"><small>${safe(c.subject)} · ${c.demo?'示例海域':'我的海域'}</small><h3>${safe(c.name)}</h3><p>${s.groups} 个群岛 · ${s.total} 座岛屿 · ${c.materials.length} 份资料</p><div><span>海域探索度</span><b>${s.exploration}%</b></div><progress max="100" value="${s.exploration}"></progress></div></button>`;}).join('')}</div>`, '<button class="outline-button" data-action="leaderboard">'+icon('trophy')+'课程探索榜</button>');
};
renderCourse=function(){view.page='graph';renderTopbar();renderSidebar();renderGraph();};

function islandLand(index,difficulty=3){
 const palettes=[['#8fbfa2','#4f907d'],['#98c7ba','#508a89'],['#b5c8a1','#6f986e'],['#a7c2ce','#6a8e9d'],['#afb7d2','#818cab']];
 const [land,rock]=palettes[index%palettes.length];
 const shape=['M-57 9Q-62-12-31-22L-5-30 27-20Q65-17 56 12L28 31-15 34Z','M-55 8L-37-23-5-22 25-30 57-2 44 26 6 34-31 27Z','M-59 8Q-66-17-27-19L6-31Q56-27 48 2L59 20 17 32-23 27Z'][index%3];
 const mountain=`<path d="M-31 8-5-48 26 8Z" fill="${rock}"/><path d="m-16-24 11-24 14 25-13-7Z" fill="#f7f4e4"/><path d="M13 8 29-27 45 9Z" fill="${rock}" opacity=".8"/>`;
 const lighthouse='<path d="m-10 12 4-51h16l5 51Z" fill="#fff9e5"/><path d="M-7-18h19M-5-2h18" stroke="#d98f75" stroke-width="8"/><path d="m-11-39 13-14 13 14Z" fill="#456f89"/><rect x="-3" y="-36" width="11" height="9" fill="#f1c96f"/>';
 const palm='<path d="M21 15Q10-17 24-40" stroke="#a47a51" stroke-width="6" fill="none"/><path d="M24-38Q1-63-7-33 11-42 24-38Q35-66 49-43 35-46 24-38Q48-44 52-23 37-34 24-38" fill="#559b7d"/><path d="M-34 11-20-23-6 11Z" fill="#73a98b"/>';
 const temple='<path d="M-32 9v-29h60V9Z" fill="#f7e5bb"/><path d="m-38-20 34-26 39 26Z" fill="#698d9e"/><path d="M-22-17V9M-3-17V9M17-17V9" stroke="#b69b75" stroke-width="5"/>';
 return `<ellipse cy="28" rx="78" ry="30" fill="#b6e9e8" opacity=".32"/><ellipse cy="28" rx="69" ry="24" fill="none" stroke="#e6ffff" stroke-width="2" opacity=".65"/><path d="${shape}" transform="translate(0 9)" fill="${rock}" opacity=".75"/><path d="${shape}" fill="#efdca8" stroke="#fcf0c9" stroke-width="4"/><path d="${shape}" transform="scale(.84 .76) translate(0 -6)" fill="${land}"/>${[mountain,lighthouse,palm,temple][index%4]}<path d="m-36 18 7-2m57 2 6-1" stroke="#fff5d8" stroke-width="3"/>`;
}
function boatArt(){return '<g class="boat-art"><ellipse cy="14" rx="28" ry="6" fill="#fff" opacity=".3"/><path d="M-24 2h48L13 16h-26Z" fill="#d49b69"/><path d="M-1-43V1h-25Z" fill="#fff9df"/><path d="M4-37V0h24Z" fill="#eaa47d"/><path d="M-1-45V3" stroke="#426f85" stroke-width="2.5"/></g>';}
function stormArt(){return '<g fill="none" stroke="#506e88" stroke-linecap="round" stroke-width="4"><path d="M-24-6Q0-17 26-6M-20 2Q0-7 21 2M-15 10Q0 3 16 10M-10 18Q0 13 10 18M-5 26l9 3M0 34l-4 5"/><path d="m-31-14-7 12 8-1-7 14" stroke="#fff1ad" stroke-width="3"/></g>';}
function islandArt(index,difficulty,fog,storm,boat){return `<svg viewBox="-110 -95 220 185" aria-hidden="true">${islandLand(index,difficulty)}${fog?'<g fill="#edf7fb" opacity=".86"><ellipse cx="-27" cy="-5" rx="42" ry="15"/><ellipse cx="16" cy="10" rx="49" ry="17"/><ellipse cx="-10" cy="24" rx="51" ry="12"/></g>':''}${storm?`<g transform="translate(69 -53)">${stormArt()}</g>`:''}${boat?`<g transform="translate(-71 40) scale(.85)">${boatArt()}</g>`:''}</svg>`;}

function atlasChart(groups,active){
 return KnowledgeAtlas.render(groups,active,{course:project(),zoom:Ocean.ui.zoom,allGroups:Ocean.groups(pointsInScope()),edges:Ocean.edges(project())});
}

renderGraph=function(){
 const all=pointsInScope(), stats=Ocean.stats();
 const chosen=all.find(p=>p.id===view.point)||all.find(p=>p.id===Ocean.boat())||all[0];
 if(chosen&&view.point!==chosen.id)view.point=chosen.id;
 const filtered=all.filter(p=>(!Ocean.ui.chapter||p.chapter===Ocean.ui.chapter)&&(!Ocean.ui.query||p.name.toLowerCase().includes(Ocean.ui.query.toLowerCase()))&&(Ocean.ui.weather==='all'||(Ocean.ui.weather==='fog'&&Ocean.status(p).fog)||(Ocean.ui.weather==='storm'&&Ocean.status(p).storm)));
 const groups=Ocean.groups(filtered);
 $('#workspace-content').innerHTML=`<div class="page-scroll"><div class="page-inner ocean-page"><section class="atlas-hero"><div><span class="voyage-eyebrow">THE LEARNING OCEAN / 知识海图</span><h1>学海无涯，向未知出发。</h1><p>每一次理解，都让眼前的迷雾散去。</p></div><div class="hero-coordinate">${icon('compass')}<span>你的知识版图<br><b>${stats.exploration}% 已探索</b></span></div></section><div class="atlas-coursebar"><div class="course-tabs">${state.projects.map(c=>`<button class="sea-course ${c.id===project().id?'active':''}" data-action="sea-course" data-id="${safe(c.id)}">${icon('waves')}${safe(c.name)}</button>`).join('')}</div><button class="outline-button rank-trigger" data-action="leaderboard">${icon('trophy')}课程探索榜</button></div><div class="atlas-metrics"><span><b>${stats.groups}</b> 个章节群岛</span><span><b>${stats.total}</b> 座知识岛屿</span><span><b>${stats.known}</b> 座已探索</span><span class="${stats.storms?'storm-count':''}"><b>${stats.storms}</b> 处风暴预警</span><button class="text-button" data-action="upload" data-drop>${icon('upload')}上传航海资料</button></div>
 <section class="atlas-panel"><div class="atlas-map-heading"><div><span class="chart-number">CHART ${String(state.projects.indexOf(project())+1).padStart(2,'0')}</span><h2>${safe(courseName())}</h2></div><span class="map-update"><i></i>随学习记录更新</span></div><div class="atlas-filters"><label class="map-search">${icon('search')}<input id="island-search" placeholder="寻找知识岛屿" value="${safe(Ocean.ui.query)}" aria-label="寻找知识岛屿"></label><select id="chapter-filter" aria-label="章节群岛"><option value="">全部群岛</option>${Ocean.groups(all).map(g=>`<option value="${safe(g.chapter)}" ${g.chapter===Ocean.ui.chapter?'selected':''}>${safe(g.name)} · ${safe(g.chapter)}</option>`).join('')}</select><div class="weather-filters" aria-label="筛选海况">${[['all','全部'],['fog','迷雾'],['storm','风暴']].map(([value,label])=>`<button data-action="weather" data-value="${value}" aria-pressed="${Ocean.ui.weather===value}">${label}</button>`).join('')}</div>${spanScope()}</div><div class="atlas-viewport">${groups.length?atlasChart(groups,chosen?.id):`<div class="ocean-empty">${icon('map')}<h3>${all.length?'这片区域暂未发现匹配岛屿':'上传第一份资料，发现新的岛屿'}</h3><p>${all.length?'试试其他关键词、群岛或海况。':'课件、讲义与习题，将成为你的探索起点。'}</p><button class="outline-button" data-action="${all.length?'reset-map':'upload'}">${all.length?'重置筛选':'上传航海资料'}</button></div>`}</div><div class="map-controls"><span>${icon('sailboat')}<b>${safe(chosen?.name||'等待启航')}</b><small>当前停靠</small></span><div>${iconButton('plus','放大海图','zoom-in')}<button data-action="zoom-reset" class="zoom-value">${Math.round(Ocean.ui.zoom*100)}%</button><button class="icon-button" aria-label="缩小海图" data-action="zoom-out">−</button><button class="locate-button" data-action="locate">${icon('target')}定位小船</button></div></div></section>
 <div class="atlas-legend">${KnowledgeAtlas.legend()}</div><p class="atlas-timeline">${icon('compass')}<span>一日航序 · <strong>${Ocean.groups(all).map(group=>safe(group.name)).join(' → ')}</strong></span></p><p class="prototype-footnote">试航版 · 示例知识点带有初始掌握度；练习与上传记录保存在本机。新增资料先以文本片段成岛，模型提取与难度评定待连接服务；待评估岛屿采用统一大小。</p></div></div>`;
 $('#island-search')?.addEventListener('input',e=>{const pos=e.target.selectionStart;Ocean.ui.query=e.target.value;renderGraph();const input=$('#island-search');input.focus();input.setSelectionRange(pos,pos);});
 $('#chapter-filter')?.addEventListener('change',e=>{Ocean.ui.chapter=e.target.value;renderGraph();});
 const graphNote = $('#workspace-content .prototype-footnote');
 if (graphNote && StudyAPI.isRemote) graphNote.textContent = globalThis.StudySync?.graphFor(project())
   ? '当前海图来自数据库知识图谱，依赖关系按模型分析结果显示。'
   : '此范围还没有已生成的数据库图谱。资料线索会独立显示。';
 renderInspector();
};

renderInspector=function(){
 if(view.page==='home'){
  $('#inspector').innerHTML=`${inspectorHeading('航行罗盘')}<div class="inspector-body"><section class="captain-card"><span class="captain-avatar">${icon('sailboat')}</span><small>你好，探索者</small><h3>今天，驶向哪片海？</h3><p>把每一次好奇，<br>变成抵达新岛的航线。</p></section><section><div class="section-heading"><h3>最近的航程</h3></div>${recentConversations(state.projects,5)}</section><div class="compass-note">${icon('compass')}海域是课程，群岛是章节。<br>而每个知识点，都是一座等待探索的小岛。</div>${petControls()}</div>`;return;
 }
 const p=currentIsland(), s=p&&Ocean.status(p),stats=Ocean.stats();
 const nearby=p?topics().filter(item=>item.chapter===p.chapter):topics();
 const sample=project().materials.find(material=>material.demo),sampleChunk=sample?.chunks.find(chunk=>chunk.page===p?.page);
 const source=p?.materialId?{materialId:p.materialId,chunkNo:p.chunkNo,order:1}:sampleChunk?{materialId:sample.id,chunkNo:sampleChunk.no,order:1}:null;
 $('#inspector').innerHTML=`${inspectorHeading('航行罗盘')}<div class="inspector-body"><section class="dock-card"><div class="section-heading"><h3>${icon('sailboat')}当前停靠</h3>${p?seaTag(p):''}</div>${p?`<span class="dock-chapter">${safe(p.archipelago)} / ${safe(p.chapter)}</span><h2>${safe(p.name)}</h2><div class="dock-mastery"><strong>${s.level==null?'—':s.level+'<small>%</small>'}</strong><span>知识掌握度</span></div><progress max="100" value="${s.level??0}"></progress><p class="dock-description">${safe(p.explanation.slice(0,130))}${p.explanation.length>130?'…':''}</p><div class="dock-facts"><span>岛屿难度 <b>${p.difficulty?'●'.repeat(p.difficulty)+'○'.repeat(5-p.difficulty):'待评估'}</b></span><span>实战记录 <b>${s.attempts} 次</b></span></div>${s.storm?`<div class="storm-advice">${icon('cloud')}近期 ${s.recent} 次练习错误率 ${s.errorRate}%，建议先补给，再次启航。</div>`:''}<button class="primary-button full-width" data-action="practice" data-id="${safe(p.id)}">${icon('anchor')}登岛挑战</button><button class="text-button dock-ask" data-action="ask-point" data-id="${safe(p.id)}">向领航员请教 ${icon('arrow-up-right')}</button>${source?`<div class="side-source"><span>航海依据</span>${citationButton(source)}</div>`:''}`:'<p class="subtle">上传资料，开启第一段探索。</p>'}</section><section class="trail"><div class="section-heading"><h3>群岛探索航线</h3><span class="small-label">${nearby.length} 座岛</span></div><ol class="voyage-trail">${nearby.map((item,i)=>{const value=Ocean.status(item).level;return `<li><button data-action="dock" data-id="${safe(item.id)}" class="${item.id===p?.id?'active':''}"><span class="trail-stop">${String(i+1).padStart(2,'0')}</span><span><strong>${safe(item.name)}</strong><small>${item.id===p?.id?'小船正在此处':seaLevel(item)}</small></span><b>${value==null?'—':value+'%'}</b></button></li>`;}).join('')}</ol><button class="text-button" data-action="navigate" data-page="graph">展开知识海图 ${icon('arrow-up-right')}</button></section><section class="side-progress"><div class="section-heading"><h3>${icon('trophy')}海域探索度</h3><button class="text-button" data-action="leaderboard">课程榜 ${icon('chevron-right')}</button></div><div class="progress-caption"><span>${stats.known} / ${stats.total} 座岛已探索</span><strong>${stats.exploration}<span>%</span></strong></div><progress max="100" value="${stats.exploration}"></progress></section>${petControls()}</div>`;
};
petControls=function(){return `<div class="pet ocean-pilot"><span class="pilot-icon">${icon('compass')}</span><span><strong>${safe(state.petName||'小屿领航员')}</strong><small>${parseCount?'正在绘制新海图…':pending.has(current()?.id)?'正在寻找航海依据…':'陪你驶向下一座岛'}</small></span><div class="pet-actions">${iconButton('square-pen','领航员设置','pet-settings')}</div></div>`;};

leaderboard=function(){globalThis.CourseExploration?.open();};
actions.leaderboard=()=>leaderboard();

const oceanOriginalAsk=ask;
ask=function(value){const p=currentIsland();if(p){project().activePoint=p.id;save();}oceanOriginalAsk(value);};
const oceanGetAnswer=StudyAPI.getAnswer;
StudyAPI.getAnswer=async function(course,conversation,message,materialId){
 const matched=topics(course).find(point=>message.body.includes(point.name));
 let result;
 if(!StudyAPI.isRemote&&matched&&!Demo.point(course,matched.id)){
  const source=course.materials.find(item=>item.id===matched.materialId);
  result={body:matched.explanation+(source?'\n\n可在下方航海依据中查看原资料。':'\n\n试着用自己的话解释这个概念，再通过登岛挑战检查理解。'),pointId:matched.id,citations:source?[{materialId:source.id,chunkNo:matched.chunkNo,order:1}]:[]};
 }else result=await oceanGetAnswer(course,conversation,message,materialId);
 if(result.pointId){course.activePoint=result.pointId;view.point=result.pointId;}
 return result;
};
practice=function(id){
 const point=pointById(id)||currentIsland();if(!point)return notify('先选择一座知识岛屿。');
 project().activePoint=point.id;view.point=point.id;save();
 if(!point.options||!point.question){
  showDialog('登岛自测 · '+point.name,`<p class="quiz-context">先回想定义、条件和一个例子，再展开航海笔记核对。</p><details class="recall-note"><summary>展开知识笔记，核对理解</summary><p>${safe(point.explanation)}</p></details><form id="ocean-recall" data-id="${safe(point.id)}"><fieldset><legend>这次能独立回忆并解释吗？</legend><label class="quiz-option"><input type="radio" name="result" value="correct" required><span>可以独立解释，也能举例</span></label><label class="quiz-option"><input type="radio" name="result" value="incorrect" required><span>仍有疑惑，需要返回资料补给</span></label></fieldset><p class="prototype-footnote">本题为自评练习；后续由模型根据教学资料生成客观训练题。</p><button class="primary-button" type="submit">记录本次自测</button></form>`);return;
 }
 showDialog('登岛挑战 · '+point.name,`<p class="quiz-context">${safe(point.archipelago)} · 一次练习，一次靠近</p><form id="practice-form" data-id="${safe(point.id)}"><fieldset><legend>${safe(point.question)}</legend>${point.options.map((option,i)=>`<label class="quiz-option"><input type="radio" name="answer" value="${i}" required><span><b>${String.fromCharCode(65+i)}</b>${safe(option)}</span></label>`).join('')}</fieldset><button class="primary-button" type="submit">提交航行答卷 ${icon('arrow-up-right')}</button></form>`);
};
function recordVoyage(point,correct,selfRated=false){
 const before=Ocean.status(point);project().attempts.push({id:Demo.id(),pointId:point.id,conversationId:current()?.id||null,correct,selfRated,date:new Date().toISOString(),syncStatus:'local'});project().activePoint=point.id;view.point=point.id;save();render();const after=Ocean.status(point);
 showDialog(correct?'顺利靠岸，再进一步':'暂遇风浪，补给后再出发',`<div class="voyage-feedback ${correct?'success':'retry'}">${icon(correct?'check':'compass')}<h3>${correct?'这一次探索已记录':'这一次练习，也在为航线指路'}</h3><p>${safe(point.feedback||point.explanation)}</p><div class="mastery-change"><span>掌握度 ${before.level??'未测'}%</span><b>→</b><strong>${after.level}%</strong></div>${after.storm?'<p class="storm-advice">近期错误率较高，岛屿已出现风暴标记。</p>':after.fog?'<p>再巩固一下，让这座岛的迷雾散去。</p>':'<p>迷雾已散，这片海域更加清晰。</p>'}</div><div class="page-actions"><button class="primary-button" data-action="navigate" data-page="graph">返回知识海图</button><button class="outline-button" data-action="practice" data-id="${safe(point.id)}">再练一次</button></div>`);
}
submitAttempt=function(form){const p=pointById(form.dataset.id),answer=new FormData(form).get('answer');if(p&&answer!==null)recordVoyage(p,Number(answer)===p.correct);};
document.addEventListener('submit',event=>{if(event.target.id==='ocean-recall'){event.preventDefault();const point=pointById(event.target.dataset.id),value=new FormData(event.target).get('result');if(point&&value)recordVoyage(point,value==='correct',true);}});

actions.dock=({id})=>{view.point=id;project().activePoint=id;save();closeDialog();if(view.page==='graph')renderGraph();else navigate('graph',{point:id,scope:'project'});};
actions['sea-course']=({id})=>{Ocean.ui.chapter='';Ocean.ui.query='';Ocean.ui.weather='all';switchProject(id);};
actions.weather=({value})=>{Ocean.ui.weather=value;renderGraph();};
actions['reset-map']=()=>{Object.assign(Ocean.ui,{chapter:'',query:'',weather:'all',zoom:1});renderGraph();};
actions['zoom-in']=()=>{Ocean.ui.zoom=Math.min(1.8,+(Ocean.ui.zoom+.2).toFixed(1));renderGraph();};
actions['zoom-out']=()=>{Ocean.ui.zoom=Math.max(.7,+(Ocean.ui.zoom-.2).toFixed(1));renderGraph();};
actions['zoom-reset']=()=>{Ocean.ui.zoom=1;renderGraph();};
actions.locate=()=>{if(!topics().length)return notify('上传资料后即可定位知识岛屿。');Ocean.ui.chapter='';Ocean.ui.query='';Ocean.ui.weather='all';view.point=Ocean.boat();renderGraph();document.querySelector('.atlas-island.is-active')?.scrollIntoView({block:'center',inline:'center'});};
actions['ask-point']=({id})=>{const p=pointById(id);if(!p)return;project().activePoint=id;view.point=id;view.context=p.materialId||null;ask('请帮我理解「'+p.name+'」，并结合资料举一个例子。');};
actions['set-project']=({id})=>{Ocean.ui.chapter='';Ocean.ui.query='';Ocean.ui.weather='all';switchProject(id);};
const oceanConversation=actions.conversation;
actions.conversation=dataset=>{
 const course=state.projects.find(item=>item.id===dataset.project)||project();
 const chat=course.conversations.find(item=>item.id===dataset.id);
 const pointId=[...(chat?.messages||[])].reverse().find(message=>message.pointId)?.pointId;
 if(pointId)course.activePoint=pointId;
 oceanConversation(dataset);
};

/* Apply vocabulary to application-owned UI text only; user messages and source content remain intact. */
const oceanWords=new Map([
 ['资料库','航海资料舱'],['知识图谱','知识海图'],['学习档案','航海日志'],['复习计划','补给航线'],['我的课程','海域总览'],['新建课程','解锁新海域'],['创建课程','创建海域'],['课程名称','课程海域名称'],['新对话','开启新航程'],['新建对话','开启新航程'],['添加资料','上传航海资料'],['选择资料','选择航海资料'],['资料引用','航海依据'],['答复','领航员回复'],['练一道题','登岛挑战'],['搜索历史对话','检索航行记录'],['对话选项','航程设置'],['置顶对话','置顶航程'],['归档对话','归档航程'],['学习榜单','课程探索榜'],['查看复习计划','规划补给航线'],['开始练习','登岛挑战'],['建议练习','优先补给的岛屿'],['知识点掌握情况','已探索的知识版图'],['提问次数','发出的探索信号'],['完成练习','完成登岛挑战'],['桌宠设置','领航员设置'],['查看本对话的学习档案','本次航程日志'],['查看本对话的知识图谱','本次航程海图'],['本地资料检索','领航员将结合本机航海资料为你答疑'],['已配置后端','已配置学习服务'],['本地工作区','本地航行记录'],['暂无对话','等待第一段航程'],['暂无知识点可排名。','还没有可探索的知识岛屿。'],['资料库还是空的。','资料舱等待装载，上传第一份航海资料吧。']
]);
function themeCopy(){
 const root=document.querySelector('#shell');const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);const changes=[];
 while(walker.nextNode()){const node=walker.currentNode,parent=node.parentElement;if(!parent||parent.closest('script,style,textarea,.story-new-chat,.answer-text,.bubble,.excerpt,.activity-list,.history-item,.voyage-trail,.dock-description'))continue;const original=node.textContent.trim();if(oceanWords.has(original))changes.push([node,node.textContent.replace(original,oceanWords.get(original))]);}
 for(const [node,value]of changes)node.textContent=value;
 $('#question')?.setAttribute('placeholder',view.context?'围绕这份航海资料，提出你的问题…':'这片知识海域，有什么想问的？');
 const mode=StudyAPI.isRemote?'已配置学习服务':'本地航行记录';
 if($('#workspace-mode').textContent!==mode)$('#workspace-mode').textContent=mode;
 if($('#brand-icon')&&!$('#brand-icon').querySelector('.ocean-brand-mark'))$('#brand-icon').innerHTML=`<span class="ocean-brand-mark">${icon('sailboat')}</span>`;
}
const copyObserver=new MutationObserver(()=>themeCopy());copyObserver.observe(document.body,{subtree:true,childList:true});
document.querySelector('.user-avatar').textContent='航';
if(['#voyage','#math-ocean','#ocean'].includes(location.hash)){view.page='graph';if(location.hash==='#math-ocean')state.projectId='calculus';}
else view.page='home';
render();themeCopy();
window.addEventListener('hashchange',()=>{if(['#voyage','#math-ocean','#ocean'].includes(location.hash)){if(location.hash==='#math-ocean')state.projectId='calculus';Object.assign(view,{page:'graph',scope:'project',point:null,conversation:null});Object.assign(Ocean.ui,{chapter:'',query:'',weather:'all'});render();}});
document.addEventListener('keydown',event=>{const island=event.target.closest?.('.atlas-island');if(island&&(event.key==='Enter'||event.key===' ')){event.preventDefault();actions.dock(island.dataset);}});
