/* One art source across the home port, course covers, map and welcome scene. */
const homeBeforeArtSync=renderHome;
renderHome=function(){
 homeBeforeArtSync();
 const hero=document.querySelector('.harbor-hero');
 if(hero){hero.querySelector('.harbor-art')?.remove();hero.querySelector('.coast-wave')?.remove();hero.insertAdjacentHTML('beforeend','<div class="unified-harbor-scene" aria-hidden="true"></div><span class="harbor-map-caption">启航港湾 / THE FIRST LIGHT</span>');}
 document.querySelectorAll('.course-cover').forEach((cover,i)=>{cover.querySelector('svg')?.remove();cover.insertAdjacentHTML('beforeend',`<svg class="unified-cover-art" viewBox="-155 -150 310 240" aria-hidden="true">${AtlasArt.preview([0,5,1,2,4,3][i%6])}</svg>`);});
};
const welcome=document.querySelector('.dream-island');if(welcome){welcome.querySelector('svg')?.remove();welcome.insertAdjacentHTML('afterbegin',`<svg viewBox="-160 -155 320 265" aria-hidden="true">${AtlasArt.preview(1)}</svg>`);}
render();
