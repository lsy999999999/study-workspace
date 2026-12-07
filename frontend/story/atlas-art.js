/* Illustration primitives from the approved V8 atlas. No bitmap tracing. */
'use strict';
globalThis.AtlasArt = (() => {
function seeded(seed){let n=seed;return ()=>{n=(n*1664525+1013904223)>>>0;return n/4294967296;};}
function shore(seed,rx=90,ry=43){
 const rnd=seeded(seed+13),n=13,pts=Array.from({length:n},(_,i)=>{const t=i/n*Math.PI*2,r=.72+rnd()*.4;return [Math.cos(t)*rx*r,Math.sin(t)*ry*r];});
 const mids=pts.map((p,i)=>[(p[0]+pts[(i+1)%n][0])/2,(p[1]+pts[(i+1)%n][1])/2]);
 return `M${mids[n-1].join(' ')} `+pts.map((p,i)=>`Q${p.join(' ')} ${mids[i].join(' ')}`).join(' ')+'Z';
}

const defs=`
 <linearGradient id="sea" x1="0" y1="0" x2=".85" y2="1"><stop stop-color="#83afd4"/><stop offset=".43" stop-color="#6a9ac5"/><stop offset="1" stop-color="#547fa8"/></linearGradient>
 <radialGradient id="shelf"><stop stop-color="#dbeaf7" stop-opacity=".62"/><stop offset=".55" stop-color="#cbdff1" stop-opacity=".26"/><stop offset="1" stop-color="#b9d3eb" stop-opacity="0"/></radialGradient>
 <radialGradient id="pearl"><stop stop-color="#f1f5fb" stop-opacity=".23"/><stop offset="1" stop-color="#d6e1f1" stop-opacity="0"/></radialGradient>
 <linearGradient id="cliff" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#7d9fbe"/><stop offset="1" stop-color="#627f9d"/></linearGradient>
 <linearGradient id="land" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#ccdfef"/><stop offset="1" stop-color="#a6c6e3"/></linearGradient>
 <linearGradient id="land-lilac"><stop stop-color="#e4e7f4"/><stop offset="1" stop-color="#acbfd7"/></linearGradient>
 <linearGradient id="sand" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#fff2dc"/><stop offset="1" stop-color="#eadac0"/></linearGradient>
 <linearGradient id="tornado" x1=".12" y1="0" x2=".86" y2="1"><stop stop-color="#fbfcfc"/><stop offset=".5" stop-color="#ced3da"/><stop offset="1" stop-color="#eef1f2"/></linearGradient>
 <linearGradient id="fog" x1="0" y1="0" x2="1" y2=".2"><stop stop-color="#f0f6ff" stop-opacity="0"/><stop offset=".15" stop-color="#f5f9ff" stop-opacity=".62"/><stop offset=".44" stop-color="#ffffff" stop-opacity="1"/><stop offset=".8" stop-color="#f4f9ff" stop-opacity=".92"/><stop offset="1" stop-color="#eff8ff" stop-opacity="0"/></linearGradient>
 <filter id="shadow" x="-45%" y="-55%" width="190%" height="230%"><feGaussianBlur stdDeviation="7"/></filter>
 <filter id="land-shadow" x="-25%" y="-35%" width="150%" height="180%"><feDropShadow dx="0" dy="9" stdDeviation="7" flood-color="#4c6a97" flood-opacity=".15"/></filter>
 <filter id="mist-texture" x="-45%" y="-90%" width="190%" height="280%"><feTurbulence type="fractalNoise" baseFrequency=".011 .026" numOctaves="3" seed="13" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="16" xChannelSelector="R" yChannelSelector="G"/><feGaussianBlur stdDeviation="3.8"/></filter>
 <filter id="mist-feather" x="-30%" y="-80%" width="160%" height="260%"><feGaussianBlur stdDeviation="4"/></filter>
 <filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".7" numOctaves="3" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncA type="linear" slope=".025"/></feComponentTransfer></filter>
 <pattern id="grid" width="235" height="185" patternUnits="userSpaceOnUse"><path d="M35 74q18 9 37 0m-14 9q12 5 23-1M166 159q12-5 27 0" fill="none" stroke="#e2ecfb" stroke-opacity=".11" stroke-width="1.5" stroke-linecap="round"/></pattern>
 <clipPath id="chart-clip"><rect x="64" y="178" width="2432" height="1620" rx="28"/></clipPath>
`;

function terrain(type,i){
 const leaf=(x,y,angle=0,s=1)=>`<g transform="translate(${x} ${y}) rotate(${angle}) scale(${s})"><path d="M0 0C-25-2-28-24-7-42C10-29 20-10 0 0Z" fill="#91a5be"/><path d="M-7-37Q-8-17 0-2" fill="none" stroke="#d3e3f4" stroke-width="2" stroke-linecap="round"/></g>`;
 const tree=(x,y,s=1)=>`<g transform="translate(${x} ${y}) scale(${s})"><path d="M-1 5Q5-27-2-56" fill="none" stroke="#b3a18b" stroke-width="4" stroke-linecap="round"/><path d="M-1-51C-28-64-34-40-17-22-38-25-34-5-10-4-22 13 6 17 15 1 35 3 34-22 19-26 35-45 13-65-1-51Z" fill="#88a0c0" stroke="#6a84a7" stroke-width="1.3"/><path d="M-4-46Q11-37 7-23T2 1M-17-20q9 7 22 1M10-36q9 2 15-2" fill="none" stroke="#d2e0f0" stroke-width="2.2" stroke-linecap="round"/></g>`;
 const palm=`<path d="M29 15C33-5 21-27 38-67L45-64C34-32 43-6 36 15Z" fill="#b8a78f"/><path d="M36-64C13-94-10-87-15-66 5-74 21-58 36-64Z" fill="#8ca3bf"/><path d="M37-65C42-97 66-102 78-86 56-88 52-65 37-65Z" fill="#9fb3cc"/><path d="M39-63C69-74 94-61 89-40 73-55 52-47 39-63Z" fill="#8199b9"/><path d="M36-64C13-64 1-49 8-31 18-45 36-44 36-64Z" fill="#a0b3cb"/><path d="M-8-67Q19-76 36-64M45-68Q59-83 71-85M44-62Q67-59 82-45M31-59Q14-45 11-37" fill="none" stroke="#cddef0" stroke-width="2.1" stroke-linecap="round"/><path d="m30-16 6 1m-7-13 7 1m-6-14 6 2" stroke="#e3dfb7" stroke-width="2.2"/>`;
 if(type===0)return `<path d="M-68 8C-50-4-52-28-33-59-19-84-7-99 4-75S24-20 58 5C33 17-42 20-68 8Z" fill="#889ebc" stroke="#627c9f" stroke-width="1.2"/><path d="M-31-60C-15-96-9-91 3-76 8-62 9-50 18-37 6-32-5-48-9-42-15-38-21-54-31-60Z" fill="#e9f0f8"/><path d="M-8-79C-6-55 19-29 20-10S43 7 53 6C19 20-1 9-9-6S-9-52-8-79Z" fill="#6a84a8"/><path d="M-49-13C-37-17-31-45-23-54M-1-53Q8-22 16-14" fill="none" stroke="#cad8e9" stroke-width="3" stroke-linecap="round"/>${tree(50,12,.6)}${leaf(-45,20,-55,.44)}<path d="M-62 23q25 10 51 2" fill="none" stroke="#ccdff3" stroke-width="2" stroke-linecap="round"/>`;
 if(type===1)return `<ellipse cy="15" rx="31" ry="9" fill="#c0d2e6"/><path d="M-21 11C-14-18-14-60-10-79Q2-85 14-78C16-55 15-17 25 11Q2 20-21 11Z" fill="#fff5db" stroke="#abbacb" stroke-width="1.2"/><path d="M-15-48Q1-42 17-48L18-34Q1-27-16-34ZM-18-16Q4-9 21-15L23-2Q2 7-20-2Z" fill="#9ab8d9"/><path d="M-8-73Q-10-34-12-26" stroke="#fffef2" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M-13-78Q-16-86-5-89H13Q21-85 18-78V-64Q1-57-13-65Z" fill="#f3e7cc" stroke="#9cabbf" stroke-width="1.4"/><path d="M-19-88C-13-94-7-108 1-108S16-95 24-88Q4-81-19-88Z" fill="#96b7d7"/><path d="M-15-91Q-6-94-1-101M-14-63Q3-57 21-64" stroke="#dbe4f1" stroke-width="2.4" fill="none" stroke-linecap="round"/><path d="M2-79v15" stroke="#fff9df" stroke-width="2"/>${tree(-48,15,.53)}<path d="M19-73 102-91v28Z" fill="#fff2c4" opacity=".16"/>`;
 if(type===2)return `${palm}${tree(-36,12,.76)}${tree(-10,24,.51)}${leaf(-64,17,-52,.45)}<path d="M-61 24C-40 9-22 30-7 22" fill="none" stroke="#f2ecc9" stroke-width="4" stroke-linecap="round"/><path d="M55 24q12 2 17-3" stroke="#cbddf1" stroke-width="3" fill="none" stroke-linecap="round"/>`;
 if(type===3)return `<path d="M-52 7Q-47-16-49-36H38Q34-12 41 9C18 18-33 16-52 7Z" fill="#f1eacb" stroke="#b1bac5" stroke-width="1.3"/><path d="M-63-33C-43-40-34-66-13-69 9-66 19-43 50-35 18-21-31-22-63-33Z" fill="#91a8ca"/><path d="M-51-37C-29-40-25-60-13-61M-30-29Q8-25 34-33" fill="none" stroke="#dee8f5" stroke-width="2.7" stroke-linecap="round"/><path d="M-32-21V3M-9-21V6M16-23V5" stroke="#cfceae" stroke-width="7" stroke-linecap="round"/><path d="M-35-20V0M-12-20V2M13-21V1" stroke="#fbf7de" stroke-width="2.3" stroke-linecap="round"/><path d="M-55 13Q-4 26 45 13" fill="none" stroke="#d6e3f2" stroke-width="4" stroke-linecap="round"/>${tree(58,12,.55)}`;
 if(type===4)return `<path d="M-49 14Q-43-13-44-34H33Q34-10 43 14-4 28-49 14Z" fill="#d7dce3" stroke="#9eadc3" stroke-width="1.4"/><path d="M-54-32C-47-63-29-89-9-90 16-91 34-63 43-31 11-15-28-16-54-32Z" fill="#a0b5d4" stroke="#7d97bb" stroke-width="1.2"/><path d="M-48-43Q-10-31 34-45M-51-32Q-6-18 43-31" fill="none" stroke="#e8eff8" stroke-width="3" stroke-linecap="round"/><path d="M-9-89C-25-77-32-52-33-37" stroke="#d6e1f0" stroke-width="2.4" fill="none"/><path d="M-10-93q6-6 7-15" stroke="#f9edbf" stroke-width="3" fill="none" stroke-linecap="round"/><circle cx="-5" cy="-105" r="4" fill="#fff2bd"/><path d="M-18 16V2C-18-13-2-15-1 1V18" fill="#f7e4b7"/><path d="M11-5q5-12 10 0v13H11Z" fill="#acc0dc"/>${leaf(-55,16,-42,.5)}${leaf(41,18,55,.55)}`;
 return `<path d="M-71 5C-51-12-49-40-33-68S-16-73 0-45C13-61 12-89 30-88 46-83 45-36 72 4Q11 27-71 5Z" fill="#96abca" stroke="#728db5" stroke-width="1.3"/><path d="M-32-68C-24-84-20-75-15-62L-2-40C-18-34-21-54-32-49L-43-42Z" fill="#eef3f9"/><path d="M29-86C34-79 34-65 41-54 31-48 21-60 15-52Q16-75 29-86Z" fill="#e9eff7"/><path d="M-3-41C11-28 14-11 0 2S-7 20 8 27" fill="none" stroke="#d8e4f3" stroke-width="18" stroke-linecap="round"/><path d="M-4-42C9-28 10-13-1-1S-8 20 6 23M18-33q6 22-5 31" fill="none" stroke="#f5faff" stroke-width="2.8" stroke-linecap="round"/><path d="M-66 16Q-44-5-23 13" fill="none" stroke="#cadbed" stroke-width="6" stroke-linecap="round"/>${leaf(54,15,43,.5)}`;
}
function island(p){
 const s=.7+p.d*.12;
 const shape=shore(p.i*17+41,95+(p.i%3)*4,44+(p.i%2)*4);
 const sat1=shore(p.i+200,15,7),sat2=shore(p.i+208,9,4);
 return `<g transform="translate(${p.x} ${p.y})"><ellipse cx="3" cy="36" rx="${122*s}" ry="${37*s}" fill="#4c6b98" opacity=".1" filter="url(#shadow)"/><g transform="scale(${s})" filter="url(#land-shadow)"><path d="${shape}" transform="translate(0 22) scale(1.24 1.3)" fill="#abc1e1" opacity=".26"/><path d="${shape}" transform="translate(0 24) scale(1.15 1.18)" fill="none" stroke="#d9e5f4" stroke-width="2" opacity=".6"/><path d="${shape}" transform="translate(0 12)" fill="#7d91ad"/><path d="${shape}" transform="translate(0 7)" fill="#aabbd1"/><path d="${shape}" fill="#eee5ba" stroke="#faf2df" stroke-width="2"/><path d="${shape}" transform="scale(.86 .78) translate(0 -4)" fill="url(#land)"/><path d="M-85-2C-65-22-31-38 7-32M-62 24Q-20 42 35 21M56 16q14-2 24-10" fill="none" stroke="#e1ecf8" stroke-width="3" stroke-linecap="round" opacity=".9"/>${terrain(p.art,p.i)}<g transform="translate(106 37)"><path d="${sat1}" fill="#b8c7db" stroke="#f5ead6" stroke-width="3"/><path d="M-9-1q9-4 17 0" fill="none" stroke="#dae8f6" stroke-width="1.8" stroke-linecap="round"/></g><g transform="translate(-107 30)"><path d="${sat2}" fill="#e7eac2"/></g><circle cx="-55" cy="29" r="2.3" fill="#dbe9f8"/><circle cx="55" cy="24" r="2" fill="#dae7f5"/></g></g>`;
}

function boat(x,y){return `<g transform="translate(${x} ${y}) rotate(-9)"><ellipse cy="27" rx="46" ry="11" fill="#c3d3ea" opacity=".3"/><path d="M-37 9Q0 16 41 7C33 19 29 27 17 32Q0 36-18 31-30 24-37 9Z" fill="#cfab87"/><path d="M-31 15Q1 22 33 13M-23 26Q3 32 23 25" fill="none" stroke="#f2d2a8" stroke-width="2.3" stroke-linecap="round"/><path d="M0-64C-5-35-31-10-43 5Q-21 12-1 8Z" fill="#fbf4d9"/><path d="M6-57C18-41 36-23 44 4Q24 9 7 7Z" fill="#e7bd99"/><path d="M-5-42Q-17-13-32 1M13-45Q28-25 32-2" fill="none" stroke="#fff9e6" stroke-width="2.2" stroke-linecap="round"/><path d="M0-64V12" stroke="#768aa6" stroke-width="3" stroke-linecap="round"/><path d="M-11 41q-26 8-39 1m90-5 21-5" stroke="#e2ecfa" stroke-width="2" stroke-linecap="round" fill="none"/></g>`;}

const tornadoDefs = `<linearGradient id="storm-body-v8" x1="0" y1="0" x2="1" y2="0">
  <stop offset="0" stop-color="#45484c"/><stop offset=".46" stop-color="#777b7e"/><stop offset="1" stop-color="#4e5256"/>
  </linearGradient><linearGradient id="storm-band-v8" x1="0" y1="0" x2=".8" y2="1">
  <stop offset="0" stop-color="#979b9e"/><stop offset=".55" stop-color="#74797d"/><stop offset="1" stop-color="#555a5f"/>
  </linearGradient><mask id="storm-gaps-v8" maskUnits="userSpaceOnUse" x="-75" y="-75" width="150" height="150"><rect x="-75" y="-75" width="150" height="150" fill="white"/><path d="M-42-15C-23-1 15 1 34-12M-27 9C-10 23 13 22 23 10M-15 29C-3 40 9 33 13 28" fill="none" stroke="black" stroke-width="2.2" stroke-linecap="round"/></mask>`;
const tornadoArt = `<g stroke-linecap="round" stroke-linejoin="round">
  <ellipse cx="-5" cy="61" rx="22" ry="5" fill="#535961" opacity=".17"/>
  <path d="M-53-22C-71-29-65-49-41-57M36-54C61-49 71-34 56-23" fill="none" stroke="#565c61" stroke-width="2.2" opacity=".57"/>
  <g mask="url(#storm-gaps-v8)">
  <path d="M-50-41C-43-59 28-66 51-48 66-32 37-20 28-6 20 7 24 12 14 23 6 34 8 45-10 59-2 43-20 35-19 21-34 11-27 0-39-13-48-23-60-30-50-41Z" fill="url(#storm-body-v8)"/>
  <path d="M-51-39C-47-16 25-13 52-38L44-20C22-3-27 0-42-18Z" fill="url(#storm-band-v8)"/>
  <path d="M-36-13C-20 1 23 1 37-16L28 2C13 17-15 16-29 2Z" fill="#878a8e"/>
  <path d="M-24 8C-10 20 18 19 25 5L18 23C8 33-10 30-16 20Z" fill="#74777d"/>
  <path d="M-13 29C-4 38 12 31 15 22L10 37C4 46-3 45-8 38Z" fill="#919498"/>
  <path d="M-5 44C1 48 6 43 8 38 6 49-2 56-10 59-5 53-8 51-5 44Z" fill="#666d72"/>
  </g>
  <ellipse cx="0" cy="-43" rx="52" ry="18" transform="rotate(-9 0 -43)" fill="#787b81"/>
  <path d="M-47-36C-37-22 20-23 43-39 64-54 17-64-15-51-45-39-5-30 23-43 36-49 9-54-5-46" stroke="#484b51" stroke-width="5.5" fill="none"/>
  <path d="M-41-40C-30-29 15-30 34-42M-16-48C-5-53 15-53 24-49" stroke="#adb0b4" stroke-width="2.4" opacity=".76" fill="none"/>
  <path d="M-43-29C-27-18 14-17 35-29M-28-5C-11 5 11 4 25-3M-16 17C-7 24 7 23 14 17" stroke="#b1b5b7" stroke-width="1.8" opacity=".57" fill="none"/>
  <path d="M-59-10C-48 3-4 8 31-3 48-8 58-15 57-21" fill="none" stroke="#555960" stroke-width="2.1" opacity=".76"/>
  <path d="M-30 25C-16 36 12 35 24 24M-15 49C-6 54 2 52 7 49" fill="none" stroke="#777c83" stroke-width="1.8" opacity=".72"/>
  <path d="M-67-3l7 3M48 8l7-4M-33 42l5 1" fill="none" stroke="#696d74" stroke-width="2.2" opacity=".66"/>
</g>`;


let instance = 0;
function preview(index = 0) {
  const prefix = 'atlas-preview-' + (++instance) + '-';
  const content = '<defs>' + defs + tornadoDefs + '</defs>' + island({x:0,y:0,d:0,i:index,art:index%6});
  return content.replace(/id="([^"]+)"/g, (_, id) => 'id="' + prefix + id + '"')
    .replace(/url\(#([^)]+)\)/g, (_, id) => 'url(#' + prefix + id + ')');
}
return {defs: defs + tornadoDefs, island, boat: () => boat(0,0), storm: tornadoArt, preview};
})();
