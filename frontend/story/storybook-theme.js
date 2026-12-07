/* Shared page theme. The splash, StudyPet and the actual atlas SVG stay untouched. */
'use strict';
(() => {
 const root=document.querySelector('#shell');
 const assets='assets/storybook/';
 const pages={
  home:{kicker:'LET CURIOSITY SET SAIL',note:'收集一点好奇，出发去自己的海。',art:'whale'},
  course:{kicker:'YOUR COURSE, YOUR COAST',note:'从这里开始，慢慢点亮整片海域。',art:'lighthouse'},
  library:{kicker:'THE SEA OF LITTLE DISCOVERIES',note:'把课件、讲义与灵感，好好收进资料舱。',art:'shell'},
  progress:{kicker:'EVERY SMALL STEP COUNTS',note:'每一次理解，都是航海手札里的一枚印记。',art:'bottle'},
  review:{kicker:'A LITTLE REST, A NEW DEPARTURE',note:'循着补给航线，把还没懂的地方慢慢照亮。',art:'star'},
  chat:{kicker:'A LETTER TO YOUR CURIOSITY',note:'把疑问交给海风，让理解慢慢靠岸。',art:'seal'},
  graph:{kicker:'YOUR LEARNING, AN OCEAN OF POSSIBILITIES',note:'',art:'lighthouse'},
 };
 function illustration(name,className='') {
  const image=document.createElement('img');image.src=assets+name+'.svg';image.alt='';image.setAttribute('aria-hidden','true');image.className=className;return image;
 }
 function decorateHeading(container,page){
  const heading=container.querySelector('.page-heading,.chat-heading');
  if(!heading||heading.dataset.storybookHeading)return;
  heading.dataset.storybookHeading='true';
  const text=heading.querySelector('div')||heading;
  const kicker=document.createElement('span');kicker.className='sb-kicker';kicker.textContent=pages[page].kicker;
  text.prepend(kicker);
  const subtitle=heading.querySelector('p');
  if(subtitle&&!subtitle.dataset.storybookCopy){
   subtitle.dataset.storybookCopy='true';
   const line=document.createElement('span');line.className='sb-heading-note';line.textContent=pages[page].note;subtitle.append(line);
  }
  heading.append(illustration('stamp-'+pages[page].art,'sb-heading-stamp'));
 }
 let coverSequence=0;
 function currentDock(course){
  const list=Ocean.points(course);
  const pointId=course.activePoint||(course.id===project().id?Ocean.boat(course):Demo.course(course)?.defaultPoint);
  return list.find(point=>point.id===pointId)||list.find(point=>point.id===Demo.course(course)?.defaultPoint)||list[0];
 }
 function dockPreview(course,point){
  // Reuse the map renderer's exact active-island artwork, fog, boat and weather.
  // This creates a separate, inert thumbnail and never changes the map renderer.
  const all=Ocean.groups(Ocean.points(course));
  const group=all.find(group=>group.chapter===point.chapter);
  const markup=KnowledgeAtlas.render([{...group,points:[point]}],point.id,{course,allGroups:all,edges:[]});
  const parsed=new DOMParser().parseFromString(markup,'image/svg+xml');
  const node=parsed.querySelector('.atlas-island.is-active');
  if(!node)return null;
  node.setAttribute('transform','translate(0 0)');
  node.setAttribute('class','sb-preview-node');
  node.querySelector('.atlas-node-label')?.remove();
  node.querySelector('.atlas-focus-ring')?.remove();
  [node,...node.querySelectorAll('*')].forEach(element=>{
   for(const attribute of ['data-action','data-id','data-chapter','data-for','tabindex','role','aria-pressed'])element.removeAttribute(attribute);
  });
  const shell=document.createElementNS('http://www.w3.org/2000/svg','svg');
  shell.setAttribute('class','sb-course-island');shell.setAttribute('viewBox','-225 -177 450 320');
  shell.setAttribute('role','img');shell.setAttribute('aria-label',course.name+'，当前停靠：'+point.name);
  shell.append(document.importNode(parsed.querySelector('defs'),true),document.importNode(node,true));
  const prefix='sb-dock-'+(++coverSequence)+'-';
  const scoped=new XMLSerializer().serializeToString(shell)
   .replace(/id="([^"]+)"/g,(_,id)=>'id="'+prefix+id+'"')
   .replace(/url\(#([^)]+)\)/g,(_,id)=>'url(#'+prefix+id+')');
  return new DOMParser().parseFromString(scoped,'image/svg+xml').documentElement;
 }
 function decorateHome(container){
  const hero=container.querySelector('.harbor-hero');
  if(hero&&!hero.querySelector('.sb-postcards')){
   const art=document.createElement('div');art.className='sb-postcards';art.setAttribute('aria-hidden','true');
   art.append(illustration('stamp-whale','sb-postcard-main'),illustration('stamp-lighthouse','sb-postcard-small'));
   const label=document.createElement('span');label.className='sb-postmark';label.textContent='寄往 · 下一片知识海域';art.append(label);hero.append(art);
   const note=document.createElement('span');note.className='sb-hero-caption';note.textContent='A LITTLE WONDER, EVERY DAY';hero.append(note);
  }
  container.querySelectorAll('.course-cover').forEach((cover,i)=>{
   const course=state.projects.find(course=>course.id===cover.closest('[data-action="set-project"]')?.dataset.id);
   if(!course)return;
   const point=currentDock(course),weather=point&&Ocean.status(point,course);
   const key=JSON.stringify([point?.id,point?.name,point?.difficulty,weather?.level,weather?.storm]);
   if(cover.dataset.storybookDock===key)return;
   cover.dataset.storybookCover='true';cover.dataset.storybookDock=key;
   if(point)cover.dataset.pointId=point.id;else delete cover.dataset.pointId;
   const serial=document.createElement('span');serial.className='sb-course-index';serial.textContent=String(i+1).padStart(2,'0')+' / COURSE SEA';
   const caption=document.createElement('span');caption.className='sb-cover-caption';caption.textContent=point?'当前停靠 · '+point.name:'上传资料，发现第一座岛屿';
   const preview=point&&dockPreview(course,point);
   cover.replaceChildren(serial,...(preview?[document.importNode(preview,true)]:[]),caption);
  });
 }
 function apply(){
  const page=view.page;
  const active=Boolean(pages[page]);
  const flag=String(active);
  if(root.dataset.storybook!==flag)root.dataset.storybook=flag;
  if(root.dataset.storybookPage!==page)root.dataset.storybookPage=page;
  if(!active)return;
  const container=document.querySelector('#workspace-content');
  decorateHeading(container,page);
  if(page==='home')decorateHome(container);
  if(page==='graph'){
   const hero=container.querySelector('.atlas-hero');
   if(hero&&!hero.querySelector('.sb-graph-stamp'))hero.append(illustration('stamp-lighthouse','sb-graph-stamp'));
  }
  if(page==='chat'){
   const fresh=container.querySelector('.fresh-inner');
   if(fresh&&!fresh.querySelector('.sb-chat-postcard'))fresh.prepend(illustration('stamp-seal','sb-chat-postcard'));
  }
  container.querySelectorAll('.empty-state').forEach(element=>{
   if(!element.querySelector('.sb-empty-art'))element.prepend(illustration('shell','sb-empty-art'));
  });
 }
 const previousRender=render;
 render=function(...args){const result=previousRender(...args);apply();return result;};
 const previousDialog=showDialog;
 showDialog=function(title,content){
  const result=previousDialog(title,content),dialog=document.querySelector('#dialog');
  // Companion settings use the original companion design too.
  dialog.dataset.storybook=String(!/船长|领航员|桌宠/.test(title));
  return result;
 };
 let queued=false;
 new MutationObserver(()=>{
  if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;apply();});
 }).observe(root,{childList:true,subtree:true});
 apply();
})();
