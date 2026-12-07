const mathArchipelagos=[
 ['第一章 · 极限与连续','晨雾群岛',['数列极限','函数极限','无穷小','极限运算法则','夹逼准则','两个重要极限','连续性']],
 ['第二章 · 导数与微分','风铃群岛',['导数定义','求导法则','复合函数求导','隐函数求导','高阶导数','微分']],
 ['第三章 · 微分应用','星芒群岛',['罗尔定理','拉格朗日中值定理','洛必达法则','单调性','函数极值','凹凸与拐点']],
 ['第四章 · 积分','珊瑚群岛',['原函数','不定积分','换元积分','分部积分','定积分','牛顿莱布尼茨公式','面积与体积']],
 ['第五章 · 级数','月湾群岛',['数项级数','正项级数','交错级数','绝对收敛','幂级数','泰勒展开']]
];
function mathIsland(i, fog, storm, active){
 const terrains=['M-44 12Q-61-5-30-17L-7-24 19-17Q56-19 49 8L30 24-8 29Z','M-49 9Q-50-23-19-18L7-29Q48-29 44 0L55 17 20 28-16 22Z','M-48 4L-29-21 3-16 24-28 48-5 38 23 9 30-30 22Z'];
 const palettes=[['#a7d0aa','#568e81'],['#b9ced7','#718da4'],['#dfc1cf','#a882ae'],['#95d6c8','#4dafa6'],['#c7c1df','#8d89b5']];const [land,rock]=palettes[Math.floor(i/7)%5];
 const decor=[`<path d="M-23 1L-4-47 23 0" fill="${rock}"/><path d="M-13-25L-4-47 7-25-3-30Z" fill="#fff8ed"/><path d="M8 11L11-12 20-12 23 11" fill="#fdf1d0"/><path d="M7-12L16-23 25-12" fill="#d78d8a"/>`,
 '<path d="M-12 8L-8-43 8-43 13 8" fill="#fff3d9"/><path d="M-10-22H10M-10-9H11" stroke="#df8d87" stroke-width="8"/><path d="M-12-43L0-53 12-43" fill="#476d91"/><rect x="-5" y="-39" width="10" height="8" fill="#ffd58f"/>',
 '<path d="M-28 8V-15H24V8" fill="#f7e3c8"/><path d="M-33-14L-4-35 30-14" fill="#7794ae"/><path d="M-18-12V8M0-12V8M17-12V8" stroke="#c4aa91" stroke-width="5"/>',
 '<path d="M-23 9L-12-35 0 9M1 8L16-44 32 8" fill="#4f9c92"/><path d="M-12-6V18M16-12V18" stroke="#797a67" stroke-width="4"/><circle cx="-28" cy="13" r="5" fill="#efc3b1"/>',
 '<path d="M-22 6V-24H18V6" fill="#c2b4d5"/><path d="M-26-24Q-2-58 24-24" fill="#8997bf"/><path d="M-3-49V-57M-7-53H1" stroke="#ffe5b2" stroke-width="2"/><circle cx="-2" cy="-10" r="6" fill="#f9db9a"/>',
 '<path d="M-31 5L-19-27-2-11 14-36 34 6" fill="#8aa5bb"/><path d="M-10-10Q2 2 5 22" stroke="#c9f0fa" stroke-width="8" fill="none"/><path d="M-29 13Q-19 1-10 14" stroke="#f8e4bc" stroke-width="5" fill="none"/>'
 ];
 return `<ellipse cy="25" rx="62" ry="26" fill="#d6f7f4" opacity=".3"/><ellipse cy="24" rx="52" ry="20" fill="none" stroke="#e2fbff" opacity=".6"/><path d="${terrains[i%3]}" transform="translate(0 9)" fill="${rock}"/><path d="${terrains[i%3]}" fill="#f0ddb3" stroke="#f6ecd0" stroke-width="4"/><path d="${terrains[i%3]}" transform="scale(.84 .78) translate(0 -5)" fill="${land}"/>${decor[i%6]}<circle cx="-33" cy="16" r="3" fill="#fbf2cf"/><circle cx="30" cy="14" r="2" fill="#fbf2cf"/>${fog?'<g fill="#edf6ff" opacity=".68"><ellipse cx="-16" cy="2" rx="36" ry="12"/><ellipse cx="20" cy="17" rx="37" ry="11"/></g>':''}${storm?'<g transform="translate(43 -44)" fill="none" stroke="#667d9c" stroke-linecap="round"><path d="M-22 0Q0-10 24 0M-19 7Q0-2 19 7M-14 14Q0 7 14 14M-9 21Q0 17 9 21M-5 28L4 31M1 36L-4 40" stroke-width="5"/><path d="M-30-9L-36 1-29 0-34 12" stroke="#fff0ad" stroke-width="3"/></g>':''}${active?'<g transform="translate(-45 30)"><path d="M-16 0H17L8 10H-7Z" fill="#a96f52"/><path d="M0-30V0H-17Z" fill="#fff7df"/><path d="M3-26V-2H17Z" fill="#efaa92"/></g>':''}`;
}
const regularOcean=renderGraph;
let mathSelection=0;
renderGraph=function(){
 regularOcean();if(project().id!=='calculus')return;
 const map=document.querySelector('.ocean-map');const points=[];
 const centers=[[270,210],[700,405],[285,690],[710,920],[300,1190]];
 const offsets=[[-100,-16],[35,-62],[138,32],[-29,52],[-122,123],[51,154],[164,151]];
 mathArchipelagos.forEach((chapter,g)=>chapter[2].forEach((name,k)=>{const n=points.length;points.push({name,chapter:chapter[0],group:chapter[1],x:centers[g][0]+offsets[k][0],y:centers[g][1]+offsets[k][1],level:[88,72,36,94,21,64,43][(k+g)%7],storm:[4,11,17,24,29].includes(n)});}));
 map.classList.add('math-ocean');
 map.innerHTML=`<div class="map-top"><span>高等数学 · 五大群岛</span><span>${points.length} 座知识岛屿 · 演示航海图</span></div><div class="math-scroll"><svg class="math-chart" viewBox="0 0 1000 1500" role="group" aria-label="高等数学章节群岛地图"><defs><radialGradient id="shoal"><stop stop-color="#c4f4ed" stop-opacity=".27"/><stop offset="1" stop-color="#c4f4ed" stop-opacity="0"/></radialGradient></defs><path d="M270 220C560 130 480 450 700 400S530 740 285 690S470 1020 710 920S650 1260 300 1190" fill="none" stroke="#f4faff66" stroke-width="2" stroke-dasharray="5 12"/>${centers.map(([x,y],g)=>`<ellipse cx="${x}" cy="${y+60}" rx="250" ry="220" fill="url(#shoal)"/><text x="${x-130}" y="${y-125}" class="chapter-name">${mathArchipelagos[g][1]}</text><text x="${x-130}" y="${y-103}" class="chapter-sub">${mathArchipelagos[g][0]}</text>`).join('')}<g fill="#dff4ff" opacity=".6" font-size="18"><text x="590" y="190">⌁  ⌁</text><text x="100" y="970">～</text><text x="830" y="640">～ ～</text><text x="580" y="1330">⌁</text></g><text x="780" y="1200" font-size="60" opacity=".65">🐋</text><text x="130" y="490" font-size="34" opacity=".6">🪼</text>${points.map((p,i)=>`<g class="math-isle" role="button" tabindex="0" aria-label="${p.name}，演示掌握度${p.level}%${p.storm?'，演示风暴':''}" data-math-point="${i}" transform="translate(${p.x} ${p.y})">${mathIsland(i,p.level<50,p.storm,i===mathSelection)}<text y="58" text-anchor="middle" class="math-name">${p.name}</text><text y="77" text-anchor="middle" class="math-level">${p.level}% · ${p.storm?'风暴海域':p.level<50?'薄雾未散':'晴朗'}</text></g>`).join('')}<text x="690" y="1430" class="chapter-sub">N ↑　学海无涯 · 探索不止</text></svg></div>`;
 const p=points[mathSelection];document.querySelector('.point-info').innerHTML=`<span class="voyage-eyebrow">${p.chapter} / ${p.group}</span><h2>⛵ ${p.name}</h2><p>当前停靠在「${p.name}」岛。演示掌握度 ${p.level}%。${p.storm?'这座岛正在遭遇龙卷风，代表需要重新巩固的知识点。':'沿着航线探索同一章节的相邻知识岛屿。'}</p><p class="atlas-note">本次新增知识点、掌握度及风暴均为视觉演示，不写入真实练习记录。</p>`;
 document.querySelectorAll('[data-math-point]').forEach(el=>{const select=()=>{mathSelection=Number(el.dataset.mathPoint);renderGraph();};el.onclick=select;el.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();select();}};});
 document.querySelector('.atlas-note').textContent='';
 const notes=document.querySelectorAll('.atlas-note');notes[notes.length-1].textContent='高等数学概念地图：32 个示例知识点按 5 个章节聚集；不同岛屿造型与大小为美术示意，掌握度和龙卷风为虚拟场景。点击岛屿可移动小船。';
};
if(location.hash==='#math-ocean'){state.projectId='calculus';view.page='graph';view.scope='project';view.point=null;render();}else if(view.page==='graph')renderGraph();
