// R5 geometry probe: reads rendered DOM only; never changes product state except via user-like clicks.
const {chromium}=require('playwright');const fs=require('fs');

const PROFILES={'new/first':{chain:'new',code:'first'},'new/other':{chain:'new',code:'other'},'known/rust':{chain:'known',code:'rust'}};
async function settle(p){let last='';for(let i=0;i<40;i++){const s=await p.evaluate(()=>JSON.stringify([scrollY,[...document.querySelectorAll('.rh-code')].map(e=>e.scrollTop)]));if(s===last)return;last=s;await p.waitForTimeout(80);}}
function measure(p,id){return p.evaluate(id=>{
 const h=[...document.querySelectorAll(`[data-reading-help="${id}"]`)].find(x=>x.querySelector('.rh-code-line.is-reading'))||document.querySelector(`[data-reading-help="${id}"]`);if(!h)return {id,missing:true};
 const box=e=>{const r=e.getBoundingClientRect();return {top:r.top,bottom:r.bottom,left:r.left,right:r.right,height:r.height};};
 const row=h.querySelector('.rh-code-line.is-reading'),line=Number(row?.dataset.codeLine)||null,pre=h.querySelector('.rh-code');
 if(!row||!pre)return {id,line,noRow:!row,noPre:!pre,sourceOpen:h.querySelector('.rh-source')?.open};
 const pr=pre.getBoundingClientRect(),inner={top:pr.top+pre.clientTop,bottom:pr.top+pre.clientTop+pre.clientHeight,left:pr.left+pre.clientLeft,right:pr.left+pre.clientLeft+pre.clientWidth};
 const clip={top:Math.max(0,inner.top),bottom:Math.min(innerHeight,inner.bottom),left:Math.max(0,inner.left),right:Math.min(innerWidth,inner.right)};
 // Topmost check at sample points: an element painted over the row (sticky header, dialog, panel) fails it.
 const ontop=(el)=>{const r=el.getBoundingClientRect();const xs=[Math.max(r.left,clip.left)+6,Math.min(r.right,clip.right,Math.max(r.left,clip.left)+160)];const ys=[r.top+2,r.top+r.height/2,r.bottom-2];const bad=[];for(const x of xs)for(const y of ys){if(y<clip.top||y>clip.bottom||x<clip.left||x>clip.right){bad.push([Math.round(x),Math.round(y),'clipped']);continue;}const t=document.elementFromPoint(x,y);if(!t||!(el.contains(t)||t.contains(el)&&t===el))bad.push([Math.round(x),Math.round(y),t?(t.className||t.tagName)+'':'none']);}return bad;};
 const comments=[...h.querySelectorAll(`[data-comment-for="${line}"]`)].filter(c=>!c.hidden&&c.getClientRects().length);
 const parts=[row,...comments].map(box);const union={top:Math.min(...parts.map(r=>r.top)),bottom:Math.max(...parts.map(r=>r.bottom))};
 const within=el=>{const r=el.getBoundingClientRect();return r.top>=clip.top-1&&r.bottom<=clip.bottom+1;};const rowBad=[...ontop(row),...(within(row)?[]:[['rect','outside-clip']])],commentBad=comments.flatMap(c=>[...ontop(c),...(within(c)?[]:[['rect','outside-clip']])]);
 const occl=[...document.querySelectorAll('*')].filter(n=>['fixed','sticky'].includes(getComputedStyle(n).position)&&!h.contains(n)).map(n=>({cls:String(n.className),r:box(n)})).filter(o=>o.r.bottom>0&&o.r.top<innerHeight&&o.r.height>0);
 const safeTop=Math.max(0,...occl.filter(o=>o.r.top<=4).map(o=>o.r.bottom));
 const avail={top:Math.max(safeTop,clip.top),bottom:clip.bottom};
 const fits=union.bottom-union.top<=avail.bottom-avail.top;
 const verdict=!rowBad.length&&!commentBad.length?'pass':(!rowBad.length&&!fits?'needs-review':'fail');
 return {id,line,verdict,rowBad,commentBad,commentCount:comments.length,unionFits:fits,avail,row:box(row),union,clip,occluders:occl.map(o=>o.cls+':'+Math.round(o.r.top)+'-'+Math.round(o.r.bottom)),viewport:[innerWidth,innerHeight],scrollY,preScrollTop:pre.scrollTop,
  checks:[...h.querySelectorAll('[data-rh-basics],[data-rh-trace]')].map(c=>c.checked),url:location.href,navCount:document.querySelectorAll('[data-reading-layout-controls]:not([hidden])').length};
},id);}


module.exports={settle,measure,PROFILES};
