// R6 landmark probe: on each lesson page, click every primary-order landmark and verify
// the named pinned row (and its adjacent comments) becomes the visible reading row (R5 geometry).
const {chromium}=require('playwright');const fs=require('fs');const {settle,measure,PROFILES}=require('./r5lib.cjs');
const BASES=JSON.parse(process.env.BASES||'{"static":"http://127.0.0.1:4432/index.html","local":"http://127.0.0.1:4318/"}');
const LESSONS=['blockchain','ethereum','rpc','send','reading','startup','reth'];
const only=process.env.PROFILE?{[process.env.PROFILE]:PROFILES[process.env.PROFILE]}:PROFILES;
(async()=>{const out=[];const b=await chromium.launch();
 for(const [surface,base] of Object.entries(BASES))for(const [pname,pref] of Object.entries(only))for(const lesson of LESSONS){
  const ctx=await b.newContext({viewport:{width:1190,height:1169}});const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.addInitScript(pref=>{try{localStorage.setItem('reading-studio-learning-v1',JSON.stringify({preferences:pref,read:[]}));}catch{}},pref);
  await p.goto(base+'#lesson='+lesson);
  try{await p.waitForSelector(`[data-reading-primary="${lesson}"]`,{timeout:15000});}catch{out.push({surface,profile:pname,lesson,action:'load',verdict:'fail',why:'no primary order'});await ctx.close();continue;}
  await settle(p);
  const scrollBefore=await p.evaluate(()=>scrollY);
  const n=await p.locator(`[data-reading-primary="${lesson}"] [data-landmark-role]`).count();
  out.push({surface,profile:pname,lesson,action:'cold',scrollY:scrollBefore,landmarks:n});
  for(let i=0;i<n;i++){
   const btn=p.locator(`[data-reading-primary="${lesson}"] [data-landmark-role]`).nth(i);
   const id=await btn.getAttribute('data-reading-landmark'),line=Number(await btn.getAttribute('data-reading-target-line')),role=await btn.getAttribute('data-landmark-role');
   await btn.click();await settle(p);
   const m=await measure(p,id);
   const current=await p.evaluate(()=>[...document.querySelectorAll('[data-reading-landmark][aria-current="true"]')].map(e=>e.dataset.readingLandmark+':'+e.dataset.readingTargetLine));
   const lineOk=m.line===line;const v=!lineOk?'fail':m.verdict;
   out.push({surface,profile:pname,lesson,action:'landmark',i,role,target:line,...m,verdict:v,lineOk,current,errors:[...errs]});
  }
  await ctx.close();}
 await b.close();fs.writeFileSync(process.argv[2],JSON.stringify(out,null,1));
 const agg={};for(const r of out){if(r.action==='cold')continue;const k=r.surface+' '+r.profile+' '+r.lesson;agg[k]=agg[k]||{};agg[k][r.verdict]=(agg[k][r.verdict]||0)+1;}
 for(const [k,v] of Object.entries(agg))console.log(k,JSON.stringify(v));
 const bad=out.filter(r=>r.action==='landmark'&&r.verdict!=='pass');console.log('non-pass',bad.length);for(const r of bad.slice(0,15))console.log(JSON.stringify({s:r.surface,p:r.profile,l:r.lesson,id:r.id,t:r.target,line:r.line,v:r.verdict,rowBad:r.rowBad,commentBad:r.commentBad,noRow:r.noRow,missing:r.missing}));
 const errs=[...new Set(out.flatMap(r=>r.errors||[]))];console.log('page errors',errs.length,errs.slice(0,3));
})();
