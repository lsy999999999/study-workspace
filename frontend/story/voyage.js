/* Local ocean atlas prototype. */
renderGraph = function () {
 const base=pointsInScope();
 const extra=project().materials.filter(m=>!m.demo).flatMap(m=>m.chunks.slice(0,12).map(c=>({id:'chart-'+m.id+'-'+c.no,name:c.title||m.name,explanation:c.text,material:m,chunk:c,level:null})));
 const pts=[...base,...extra];
 const selected=pts.find(p=>p.id===view.point)||pts[0];
 const art=(size,fog,storm,active)=>`<svg viewBox="0 0 200 160" aria-hidden="true"><ellipse cx="100" cy="127" rx="83" ry="22" fill="#a5e3df"/><ellipse cx="100" cy="117" rx="${size}" ry="30" fill="#f4dba0" stroke="#fff0c6" stroke-width="7"/><ellipse cx="100" cy="103" rx="${size-8}" ry="28" fill="#91c99a"/><path d="M65 105L95 48L133 105" fill="#7bb397"/><path d="M83 70L95 48L110 72L98 66L92 73" fill="#fff5db"/><path d="M140 102Q130 75 141 55" stroke="#af8660" stroke-width="6" fill="none"/><path d="M141 58Q116 39 117 65Q132 58 141 58Q153 31 165 54Q153 54 141 58Q163 55 165 72" fill="#5d9e7c"/>${fog?'<g fill="#f4fbff" opacity=".83"><ellipse cx="83" cy="98" rx="65" ry="20"/><ellipse cx="115" cy="116" rx="65" ry="18"/><ellipse cx="66" cy="80" rx="39" ry="15"/></g>':''}${storm?'<text x="140" y="57" font-size="43">🌪️</text>':''}${active?'<text x="20" y="145" font-size="40">⛵</text>':''}</svg>`;
 renderSection('学海航行',project().name,`<div class="voyage-intro"><div><span class="voyage-eyebrow">THE LEARNING OCEAN · 航海图鉴</span><h2>学海无涯，向未知的小岛出发。</h2><p>每一次理解，都让眼前的迷雾散去。</p></div><span class="voyage-stamp">🧭<br>探索者航海日志</span></div><div class="ocean-map"><div class="map-top"><span>◈ ${safe(project().name)}海域</span><span>${pts.length} 座岛屿 · ${project().materials.length} 份航海资料</span></div><div class="island-grid">${pts.map((p,i)=>{const level=p.material?null:mastery(p);const recent=project().attempts.filter(a=>a.pointId===p.id).slice(-5);const storm=recent.length>=3&&recent.filter(a=>!a.correct).length/recent.length>.5;return `<button class="island ${p===selected?'selected':''}" data-atlas-id="${safe(p.id)}"><span class="island-region">${p.material?safe(p.material.name):'第 '+(Math.floor(i/2)+1)+' 章 · 探索群岛'}</span>${art(55+(i%3)*10,level===null||level<50,storm,p===selected)}<strong>${safe(p.name)}</strong><small>${level===null?'未探索 · 迷雾笼罩':level+'% 掌握 · '+(storm?'风暴来袭':level<50?'迷雾笼罩':'晴朗海域')}</small></button>`}).join('')}</div>${!pts.length?'<p class="empty-state">上传有文字的课件，发现你的第一座岛屿。</p>':''}<div class="map-bottom">〰 北纬 23° · 求知航线 <span>✧ N<br> W ┼ E<br> S</span></div></div><div class="atlas-legend"><span>⛵ 当前选中岛屿</span><span>☁ 低于 50% 或未测</span><span>🌪️ 最近练习错误率过高</span><span>🏝️ 岛屿大小：难度示意</span></div>${selected?`<article class="point-info"><span class="voyage-eyebrow">已停靠 · ISLAND FIELD NOTES</span><h2>${safe(selected.name)}</h2><p>${safe(selected.explanation)}</p><div class="page-actions">${selected.material?`<button class="primary-button" data-action="source" data-material="${safe(selected.material.id)}" data-chunk="${selected.chunk.no}">查看航海资料</button>`:`<button class="primary-button" data-action="ask-point" data-id="${safe(selected.id)}">⛵ 开始探索</button><button class="outline-button" data-action="practice" data-id="${safe(selected.id)}">挑战练习</button>`}</div></article>`:''}<p class="atlas-note">地图概念预览：上传文字片段自动生成临时岛屿；章节划分与岛屿大小为示意，尚未接入大模型知识提取和难度评定。风暴需最近最多 5 次练习中至少 3 次记录，且错误率超过 50%。</p>`,spanScope());
 document.querySelectorAll('[data-atlas-id]').forEach(el=>el.onclick=()=>{view.point=el.dataset.atlasId;renderGraph();});
};
if(location.hash==='#voyage'){view.page='graph';render();}
// Organic archipelago layout and explicitly simulated class ranking.
const originalAtlas=renderGraph;
renderGraph=function(){
 originalAtlas();
 const map=document.querySelector('.ocean-map');if(!map)return;
 const grid=map.querySelector('.island-grid');
 const islands=[...grid.querySelectorAll('.island')];
 grid.style.height=Math.max(610,Math.ceil(islands.length/6)*470)+'px';
 const positions=[[24,150],[40,235],[64,330],[79,245],[22,425],[41,490]];
 islands.forEach((el,i)=>{const [x,y]=positions[i%6];el.style.left=x+'%';el.style.top=(y+Math.floor(i/6)*470)+'px';el.querySelector('.island-region').textContent=i<2?'基础认知群岛':i<4?'进阶探索群岛':'资料发现群岛';});
 grid.insertAdjacentHTML('afterbegin',`<svg class="sea-routes" viewBox="0 0 1000 650" preserveAspectRatio="none"><path d="M240 160 C310 90 430 160 400 250 S480 420 640 345 S860 400 790 260"/><path d="M400 250 C180 260 100 420 220 450 S400 560 410 510"/></svg><span class="sea-label" style="left:12%;top:40px">Ⅰ · 晨曦浅湾<br><small>从这里启航</small></span><span class="sea-label" style="left:62%;top:440px">Ⅱ · 星潮群岛<br><small>驶向更深的知识</small></span><span class="sea-whale">🐋</span><span class="sea-shell">🐚</span><span class="sea-birds">⌁ ⌁</span><span class="sea-cloud cloud-one"></span><span class="sea-cloud cloud-two"></span>`);
 const intro=document.querySelector('.voyage-intro');intro.insertAdjacentHTML('afterend',`<div class="sea-toolbar"><div>${state.projects.map(p=>`<button class="sea-course ${p.id===project().id?'active':''}" data-sea-course="${safe(p.id)}">${safe(p.name)}海域</button>`).join('')}</div><button class="outline-button" id="class-rank">⚑ 班级探索榜</button></div>`);
 document.querySelectorAll('[data-sea-course]').forEach(b=>b.onclick=()=>{state.projectId=b.dataset.seaCourse;view.point=null;view.scope='project';save();render();});
 document.querySelector('#class-rank').onclick=()=>leaderboard();
};
leaderboard=function(courseId=project().id){
 const course=state.projects.find(p=>p.id===courseId)||project();const known=topics(course);const exploration=known.length?Math.round(known.filter(p=>(mastery(p,'project',course)||0)>=50).length/known.length*100):0;
 const offset=state.projects.indexOf(course)*7;
 const rows=[{name:'鲸落同学',value:Math.max(40,92-offset),avatar:'🐋'},{name:'小岛来信',value:Math.max(30,78-offset),avatar:'🐚'},{name:'追风船长',value:Math.max(20,65-offset),avatar:'⛵'},{name:'你',value:exploration,avatar:'🧭',me:true},{name:'海盐布丁',value:Math.max(10,42-offset),avatar:'🪼'}].sort((a,b)=>b.value-a.value);
 showDialog('班级航海榜',`<p class="rank-caption">演示班级 · 同一课程海域，一起探索</p><select id="rank-course" aria-label="排行榜课程">${state.projects.map(p=>`<option value="${safe(p.id)}" ${p.id===course.id?'selected':''}>${safe(p.name)}</option>`).join('')}</select><div class="class-ranks">${rows.map((r,i)=>`<div class="class-rank ${r.me?'me':''}"><span>${String(i+1).padStart(2,'0')}</span><span class="rank-avatar">${r.avatar}</span><div><strong>${r.name}${r.me?' · 本地记录':''}</strong><progress max="100" value="${r.value}"></progress></div><b>${r.value}%<small>海域探索度</small></b></div>`).join('')}</div><p class="atlas-note">演示数据：其他成员为虚构用户，尚未连接班级账户。你的探索度 = 掌握度达到 50% 的课程知识点数 ÷ 课程知识点总数；目前以示例知识点为统计范围。</p>`);
 document.querySelector('#rank-course').onchange=e=>leaderboard(e.target.value);
};
actions.leaderboard=()=>leaderboard();
if(view.page==='graph')renderGraph();
