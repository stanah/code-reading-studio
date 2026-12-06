// R5 geometry probe: reads rendered DOM only; never changes product state except via user-like clicks.
const {chromium}=require('playwright');const fs=require('fs');
const BASES={static:'http://127.0.0.1:4430/index.html',local:'http://127.0.0.1:4317/'};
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

const E=encodeURIComponent;
const files=["crates/rpc/rpc-eth-api/src/helpers/transaction.rs","crates/rpc/rpc-eth-api/src/core.rs","crates/transaction-pool/src/batcher.rs","crates/transaction-pool/src/lib.rs","crates/rpc/rpc/src/eth/helpers/transaction.rs","crates/rpc/rpc/src/eth/core.rs","bin/reth/src/main.rs","crates/ethereum/cli/src/app.rs","crates/cli/runner/src/lib.rs","crates/cli/commands/src/node.rs","crates/node/builder/src/launch/engine.rs","crates/node/builder/src/components/builder.rs","crates/engine/tree/src/tree/mod.rs","crates/net/network/src/manager.rs","crates/engine/tree/src/backfill.rs","crates/engine/tree/src/launch.rs","crates/engine/tree/src/chain.rs","crates/engine/tree/src/engine.rs","crates/node/builder/src/handle.rs"];
const areas=['node','rpc','pool','network','sync','engine','execution','payload','storage','extension','foundation'];
const steps=['rpc','recover','submit','queue','batch','pool'],legacy=['rpc-contract','recovery-hook','forward','batch-runner','pool-test'];
const rust={borrow:['recover','submit'],future:['rpc','recover','queue','batch'],result:['rpc','recover','queue','pool'],trait:['rpc','recover','submit','pool'],channel:['queue','batch']};
const U=[];const S='http://127.0.0.1:4430/',L='http://127.0.0.1:4317/';
for(const a of areas){U.push(['area','static',S+'zoom.html?area='+a]);U.push(['area','local',L+'reader#area='+a]);}
for(const j of ['block','sync']){U.push(['journey','static',S+'zoom.html?area='+(j==='block'?'engine':'sync')+'&journey='+j]);U.push(['journey','local',L+'reader#journey='+j]);}
for(const s of steps){U.push(['operation','static',S+'reader.html?step='+s]);U.push(['operation','local',L+'reader#lens=flow&step='+s]);}
for(const s of legacy)U.push(['legacy','static',S+'reader.html?step='+s]);
for(const f of files){U.push(['file-role','static',S+'explore.html?file='+E(f)]);U.push(['file-role','local',L+'reader#path='+E(f)]);}
for(const c of ['interface','helpers','implementation','integration'])U.push(['component','static',S+'zoom.html?area=rpc&c='+c]);
for(const [t,ss] of Object.entries(rust))for(const s of [null,...ss]){U.push(['rust','static',S+'lenses.html#lens=rust&topic='+t+(s?'&step='+s:'')]);U.push(['rust','local',L+'reader#lens=rust&topic='+t+(s?'&step='+s:'')]);}
U.push(['guide','static',S+'startup.html']);U.push(['guide','local',L+'guide']);U.push(['startup','local',L+'startup']);
for(const st of ['entry','tree','network','backfill'])U.push(['startup','local',L+'startup?step='+st]);
U.push(['files','local',L+'files?path='+E('crates/rpc/rpc-eth-api/src/helpers/transaction.rs')+'&line=65&end=79']);
U.push(['generic-reader','local',L+'reader#path='+E('crates/rpc/rpc-eth-api/src/helpers/transaction.rs')+'&code=1&start=65&end=79']);
U.push(['static-zoom-function','static',S+'zoom.html?area=rpc&c=implementation&f='+E('crates/rpc/rpc/src/eth/helpers/transaction.rs')]);
U.push(['explore-line','static',S+'explore.html?file='+E('crates/rpc/rpc-eth-api/src/helpers/transaction.rs')+'&line=750']);
(async()=>{
 const out=[];const b=await chromium.launch();const only=process.argv[3];
 for(const [producer,surface,url] of U){if(only&&!producer.startsWith(only))continue;
  const pname=process.env.PROFILE||'new/first',pref=PROFILES[pname];
  const ctx=await b.newContext({viewport:{width:1190,height:1169}});const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.addInitScript(pref=>{try{localStorage.setItem('reading-studio-learning-v1',JSON.stringify({preferences:pref,read:[]}));}catch{}},pref);
  try{await p.goto(url,{waitUntil:'load'});}catch(e){out.push({producer,surface,url,action:'load',fail:e.message});await ctx.close();continue;}
  await p.waitForTimeout(1800);await settle(p);
  const R=(action,id,extra={})=>measure(p,id).then(m=>{const r={producer,surface,url,action,...m,...extra,errors:[...errs]};out.push(r);return r;});
  const hostsAll=await p.evaluate(()=>[...document.querySelectorAll('[data-reading-help]')].map(h=>({id:h.dataset.readingHelp,code:!!h.querySelector('.rh-code'),vis:!!h.getClientRects().length})));
  out.push({producer,surface,url,action:'cold-entry',scrollY:await p.evaluate(()=>scrollY),hosts:hostsAll.length,hostsWithCode:hostsAll.filter(h=>h.code).length,visibleHosts:hostsAll.filter(h=>h.vis).length,errors:[...errs]});
  const firstVisible=hostsAll.find(h=>h.code&&h.vis);
  if(!firstVisible){await ctx.close();continue;}
  const fid=firstVisible.id,fh=p.locator(`[data-reading-help="${fid}"]`).first();
  try{
   if(!(await fh.locator('.rh-source').first().evaluate(e=>e.open)))await fh.locator('.rh-source > summary').first().click();
   const hint=await fh.evaluate(h=>Number(h.querySelector('[data-comment-for]')?.dataset.commentFor)||Number(h.querySelector('[data-rh-source-line]')?.dataset.rhSourceLine));
   await fh.locator(`[data-rh-source-line="${hint}"]`).first().click();await settle(p);await R('explicit-entry',fid);
   let guard=0,visited=[fid];
   while(guard++<30){const next=p.locator('[data-reading-next]:visible').first();if(!(await next.count())||!(await next.isEnabled()))break;const dest=await next.getAttribute('data-reading-destination-context');await next.click();await settle(p);await R('next',dest);visited.push(dest);}
   guard=0;while(guard++<30){const prev=p.locator('[data-reading-previous]:visible').first();if(!(await prev.count())||!(await prev.isEnabled()))break;const dest=await prev.getAttribute('data-reading-destination-context');await prev.click();await settle(p);await R('previous',dest);}
   let calls=0;for(const id of visited.slice(0,4)){const call=p.locator(`[data-reading-help="${id}"] .rh-call:visible`).first();if(!(await call.count()))continue;
    const from=await call.evaluate(e=>Number(e.closest('[data-code-line]')?.dataset.codeLine)||null);const to=await call.getAttribute('data-reading-jump');await call.click();await settle(p);await R('call',to,{from:id,fromLine:from});
    const back=p.locator('[data-reading-back]:visible').first();if(await back.count()){await back.click();await settle(p);const r=await R('back',id,{expectLine:from});r.backLineOk=r.line===from;}else out.push({producer,surface,url,action:'back',missingControl:true,from:id});
    if(++calls>=2)break;}
  }catch(e){out.push({producer,surface,url,action:'probe-error',fail:e.message.slice(0,300)});}
  await ctx.close();
 }
 await b.close();fs.writeFileSync(process.argv[2],JSON.stringify(out,null,1));
 const agg={};for(const r of out){const k=r.producer+' '+r.surface;agg[k]=agg[k]||{};const v=r.verdict||(r.missingControl?'missing':r.noRow?'norow':r.fail?'FAIL:'+r.action:r.action==='cold-entry'?(r.visibleHosts?'cold-src':'cold-nosrc'):'other');agg[k][v]=(agg[k][v]||0)+1;if(r.backLineOk===false)agg[k].backLineWrong=(agg[k].backLineWrong||0)+1;if((r.errors||[]).length)agg[k].err=1;}
 for(const [k,v] of Object.entries(agg))console.log(k,JSON.stringify(v));
})();
