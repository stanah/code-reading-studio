// Drives the served page in Chromium through every scene of every lesson, at desktop and phone width, and the
// local helpers (open the whole file, ask about selected lines) at the shared-screen sizes 1280×720 and 1920×1080.
// The server runs with the stand-in claude command (fake-claude.mjs), so the helpers are on and answers are fixed.
import{test,before,after}from'node:test';import assert from'node:assert/strict';import fs from'node:fs';import os from'node:os';import http from'node:http';import vm from'node:vm';import path from'node:path';import{execFileSync}from'node:child_process';import{createRequire}from'node:module';import{fileURLToPath}from'node:url';
import{createServer}from'../server.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..'),require=createRequire(import.meta.url);
const {renderedTextContrast,MINIMUM_RATIO}=require(root+'/scripts/text-contrast.cjs');
const data=(()=>{const c={window:{}};vm.runInNewContext(fs.readFileSync(root+'/dist/path-data.js','utf8'),c);return c.window.PATH_DATA;})();
let chromium;try{({chromium}=require('playwright'));}catch{}
const skip=chromium?false:'playwright is not installed';
const fakeLog=path.join(fs.mkdtempSync(path.join(os.tmpdir(),'crs-ui-')),'claude.jsonl');
process.env.CRS_FAKE_LOG=fakeLog;
const {server,caps}=await createServer({port:0,claude:{command:process.execPath,args:[path.join(root,'local-app/test/fake-claude.mjs')]}});
const base=`http://127.0.0.1:${server.address().port}/`;
const helpers=skip||(caps.source?false:`the local helpers are off here: ${caps.reason}`);
let browser;
before(async()=>{if(!skip)browser=await chromium.launch();});
after(async()=>{await browser?.close();server.close();});

const sceneCount=l=>1+l.paragraphs.length+l.order.trails.reduce((n,t)=>n+t.steps.length,0)+(l.routes||[]).length+(l.check?.length?2:1);
const codeSteps=l=>l.order.trails.flatMap(t=>t.steps);
// Each code scene's address and excerpt, in scene order: intro, points, then each trail's steps followed by its routes.
const codeScenes=l=>{let n=1+l.paragraphs.length;const out=[];for(const t of l.order.trails){for(const s of t.steps)out.push({hash:`#/${l.id}/${++n}`,ctx:data.contexts[s.context]});n+=(l.routes||[]).filter(r=>r.afterTrail===t.id).length;}return out;};
const allCode=data.lessons.flatMap(codeScenes);
// A scene whose excerpt starts well inside its file, so the whole file has lines above and below the excerpt.
const sample=allCode.find(s=>s.ctx.source.start>40&&s.ctx.source.end-s.ctx.source.start>=20);
const pinnedLines=p=>{const t=execFileSync('git',['-C',path.join(root,'targets/reth'),'show',`${data.commit}:${p}`],{encoding:'utf8',maxBuffer:64<<20});return (t.endsWith('\n')?t.slice(0,-1):t).split('\n');};

// Everything a reader can click or tab to, and what kind it declares.
const interactive=()=>[...document.querySelectorAll('a[href],button,input,select,textarea,summary,[tabindex]:not([tabindex="-1"]),[onclick]')]
 .filter(e=>e.getClientRects().length&&!e.disabled).map(e=>({kind:e.dataset.cpKind||null,text:e.textContent.trim().slice(0,30)}));
// Clickable kinds: nav and term, plus source (open/close the whole file) and ask (pick lines, ask Claude) for the
// local helpers. The two helper kinds were added for the shared-screen study group (docs/redesign/txpool-lesson.md).
const KINDS=['nav','term','source','ask'];
// A page that closes when its test ends, failed or not.
const openPage=async(t,viewport={width:1280,height:720})=>{
 const page=await browser.newPage({viewport});t.after(()=>page.close());
 page.errors=[];page.on('pageerror',e=>page.errors.push(e.message));page.on('console',m=>{if(m.type()==='error')page.errors.push(m.text());});
 page.on('dialog',d=>{page.errors.push('dialog: '+d.message());d.dismiss();});
 return page;
};
const noPageScroll=()=>document.documentElement.scrollHeight<=innerHeight&&document.documentElement.scrollWidth<=innerWidth;
const sceneHeading=()=>document.querySelector('.cp-scene .cp-focus').textContent;

for(const viewport of [{width:1440,height:1000},{width:390,height:844}]){
 test(`every scene at ${viewport.width}px: only nav, term, source and ask controls, marked lines match the order, notes sit under their line, text is readable`,{skip},async t=>{
  const page=await openPage(t,viewport);
  await page.goto(base);
  await page.waitForSelector('.cp-lessons');
  assert.equal(await page.locator('.cp-lessons li').count(),data.lessons.length);
  const home=await page.evaluate(interactive);
  assert.deepEqual(home.filter(x=>x.kind!=='nav'),[],'home');
  assert.deepEqual(await page.evaluate(renderedTextContrast,MINIMUM_RATIO),[],'home contrast');
  for(const lesson of data.lessons){
   const total=sceneCount(lesson),steps=codeSteps(lesson);let code=0,routes=0,announced=null;
   for(let n=1;n<=total;n++){
    await page.evaluate(h=>{location.hash=h;},`#/${lesson.id}/${n}`);
    await page.waitForFunction(t=>document.querySelector('.cp-progress')?.textContent===t,`場面 ${n} / ${total}`);
    const where=`${lesson.id}/${n}`;
    const scene=await page.evaluate(()=>document.getElementById('cp-root').className);
    if(caps.source&&scene.includes('cp-scene-code'))await page.waitForSelector('[data-cp-kind="source"]');
    const controls=await page.evaluate(interactive);
    assert.deepEqual(controls.filter(x=>!KINDS.includes(x.kind)),[],where);
    // The helpers belong to code scenes only.
    if(!scene.includes('cp-scene-code'))assert.deepEqual(controls.filter(x=>x.kind==='source'||x.kind==='ask'),[],where+' helpers only on code scenes');
    else if(caps.source)assert.equal(controls.filter(x=>x.kind==='source').length,1,where+' one way to open the file');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),where+' no horizontal page scroll');
    // The previous scene named this one; the name matches its heading (a question scene is named by its kind).
    const heading=await page.evaluate(sceneHeading);
    if(announced!==null)assert.equal(announced,'次の場面：'+(scene.includes('cp-scene-check')?'自分の言葉で確かめる':heading),where+' named by the previous scene');
    announced=await page.evaluate(()=>document.querySelector('.cp-next')?.textContent??null);
    assert.equal(announced===null,n===total,where+' names the next scene unless it is the last');
    // The navigation buttons keep their label on one line.
    assert.deepEqual(await page.$$eval('.cp-nav .cp-btn',bs=>bs.filter(b=>{const r=document.createRange();r.selectNodeContents(b);return new Set([...r.getClientRects()].map(x=>Math.round(x.top))).size>1;}).map(b=>b.textContent)),[],where+' nav labels on one line');
    // The navigation bar does not cover the code pane when the scene opens.
    if(viewport.width>=900&&scene.includes('cp-scene-code'))assert.ok(await page.evaluate(()=>document.querySelector('.cp-code').getBoundingClientRect().bottom<=document.querySelector('.cp-nav').getBoundingClientRect().top),where+' code pane above the navigation bar');
    if(scene.includes('cp-scene-route')){
     const route=lesson.routes[routes++];
     const shown=await page.$$eval('.cp-route-step',ls=>ls.map(l=>[Number(l.querySelector('.cp-line').dataset.cpLine),l.querySelector('code').textContent,l.querySelector('.cp-note').textContent]));
     assert.deepEqual(shown,JSON.parse(JSON.stringify(route.rows.map(r=>[r.line,r.code.trim(),r.note]))),where+' route rows');
     // The route follows the trail it is placed after.
     const before=lesson.order.trails.findIndex(t=>t.id===route.afterTrail);
     assert.equal(code,lesson.order.trails.slice(0,before+1).reduce((n,t)=>n+t.steps.length,0),where+' route position');
    }
    if(scene.includes('cp-scene-code')){
     const step=steps[code++],ctx=data.contexts[step.context];
     const marked=await page.$$eval('.cp-line.is-marked',ls=>ls.map(l=>Number(l.dataset.cpLine)));
     assert.deepEqual(marked,[...new Set(step.landmarks.map(m=>m.line))].sort((a,b)=>a-b),where+' marked lines');
     // Each note follows its own line, possibly after other notes for the same line.
     const misplaced=await page.$$eval('.cp-note',ns=>ns.filter(n=>{let p=n.previousElementSibling;while(p?.classList.contains('cp-note'))p=p.previousElementSibling;return p?.dataset.cpLine!==n.dataset.cpNoteFor;}).length);
     assert.equal(misplaced,0,where+' notes');
     assert.equal(await page.locator('.cp-note').count(),ctx.lines.length,where+' note count');
     const lines=await page.locator('.cp-line').count();assert.equal(lines,ctx.source.end-ctx.source.start+1,where);
     // The first marked line is scrolled into the code pane.
     const visible=await page.evaluate(()=>{const p=document.querySelector('.cp-code-body'),m=p.querySelector('.cp-line.is-marked');const a=p.getBoundingClientRect(),b=m.getBoundingClientRect();return b.top>=a.top-1&&b.bottom<=a.bottom+1;});
     assert.ok(visible,where+' first marked line visible');
     // When the first marked line already fits, the excerpt is not scrolled past its first lines.
     const start=await page.evaluate(()=>{const p=document.querySelector('.cp-code-body'),m=p.querySelector('.cp-line.is-marked');return {scrolled:p.scrollTop,fits:m.offsetTop-p.offsetTop+m.offsetHeight<=p.clientHeight-24};});
     if(start.fits)assert.equal(start.scrolled,0,where+' excerpt start kept in view');
     // A role tag never covers code.
     const covered=await page.$$eval('.cp-line.is-marked',ls=>ls.filter(l=>{const t=l.querySelector('.cp-tag').getBoundingClientRect(),c=l.querySelector('code').getBoundingClientRect();return t.right>c.left+0.5;}).length);
     assert.equal(covered,0,where+' tags beside the code');
    }
    const terms=page.locator('[data-cp-kind="term"]');
    if(await terms.count()){await terms.first().click();assert.equal(await page.locator('.cp-term-def:not([hidden])').count(),1,where+' term opens');}
    assert.deepEqual(await page.evaluate(renderedTextContrast,MINIMUM_RATIO),[],where+' contrast');
   }
   assert.equal(code,steps.length,lesson.id+' code scenes');
   assert.equal(routes,(lesson.routes||[]).length,lesson.id+' route scenes');
  }
  assert.deepEqual(page.errors,[]);
 });
}

test('次へ and 前へ move one scene, the last scene leads to the next lesson, and the home page offers to continue',{skip},async()=>{
 const page=await browser.newPage({viewport:{width:1440,height:1000}});
 await page.goto(base+'#/'+data.lessons[0].id+'/1');
 await page.getByRole('link',{name:'次へ →'}).click();
 await page.waitForFunction(()=>location.hash.endsWith('/2'));
 await page.getByRole('link',{name:'← 前へ'}).click();
 await page.waitForFunction(()=>document.querySelector('.cp-progress')?.textContent.startsWith('場面 1 / '));
 assert.equal(await page.locator('button:disabled',{hasText:'← 前へ'}).count(),1);
 const first=data.lessons[0];
 await page.evaluate(h=>{location.hash=h;},`#/${first.id}/${sceneCount(first)}`);
 await page.getByRole('link',{name:'次のレッスンへ →'}).click();
 await page.waitForFunction(id=>location.hash===`#/${id}/1`,data.lessons[1].id);
 await page.getByRole('link',{name:'Code Reading Studio'}).click();
 await page.waitForSelector('.cp-lessons');
 assert.match(await page.locator('.cp-btn-main').textContent(),new RegExp('続きから読む：'+data.lessons[1].title));
 await page.close();
});

// dist/ alone, as static hosting serves it: /api/* does not exist.
const TYPES={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.txt':'text/plain; charset=utf-8'};
function staticDist(t){
 const s=http.createServer((req,res)=>{
  const rel=decodeURIComponent(new URL(req.url,'http://x').pathname).replace(/^\/$/,'/index.html'),file=path.join(root,'dist',path.normalize(rel));
  if(!file.startsWith(path.join(root,'dist')+path.sep)||!fs.existsSync(file)){res.writeHead(404,{'Content-Type':'text/html'});return res.end('<h1>404</h1>');}
  res.writeHead(200,{'Content-Type':TYPES[path.extname(file)]||'application/octet-stream'});res.end(fs.readFileSync(file));
 });
 t.after(()=>{s.closeAllConnections();s.close();});
 return new Promise(ok=>s.listen(0,'127.0.0.1',()=>ok(s)));
}

test('without the local server (static hosting, a non-JSON or failed answer, another commit) neither helper is shown',{skip},async t=>{
 const st=await staticDist(t);
 const variants=[
  ['static hosting',`http://127.0.0.1:${st.address().port}/`,null],
  ['non-JSON answer',base,r=>r.fulfill({status:200,contentType:'text/html',body:'<!doctype html><p>not json'})],
  ['another commit',base,r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({source:true,ask:true,commit:'0'.repeat(40),reason:''})})],
  ['request fails',base,r=>r.abort()],
 ];
 for(const [name,url,route] of variants){
  const page=await openPage(t);
  if(route)await page.route('**/api/capabilities',route);
  const settled=page.waitForEvent(route?'requestfinished':'response',r=>r.url().endsWith('/api/capabilities')).catch(()=>{});
  const failed=page.waitForEvent('requestfailed',r=>r.url().endsWith('/api/capabilities')).catch(()=>{});
  await page.goto(url+sample.hash);
  await page.waitForSelector('.cp-code-body .cp-line');
  await Promise.race([settled,failed]);
  await page.evaluate(()=>new Promise(r=>setTimeout(r,200)));
  assert.deepEqual((await page.evaluate(interactive)).filter(x=>!['nav','term'].includes(x.kind)),[],name+': only nav and term');
  assert.equal(await page.locator('.cp-open-file, .cp-viewer').count(),0,name+': no file viewer');
  // The static failure is the 404 above and nothing else.
  assert.deepEqual(page.errors.filter(e=>!/404|Failed to load resource|ERR_FAILED/.test(e)),[],name);
 }
});

test('the whole pinned file opens over a code scene with the excerpt highlighted, and Esc returns to the same scene and code scroll',{skip:helpers},async t=>{
 const page=await openPage(t);
 const {start,end,path:file}=sample.ctx.source,all=pinnedLines(file);
 await page.goto(base+sample.hash);
 const opener=page.getByRole('button',{name:'ファイル全体を開く'});
 await opener.waitFor();
 const heading=await page.evaluate(sceneHeading);
 const scroll=await page.locator('.cp-code-body').evaluate(p=>{p.scrollTop=Math.min(30,p.scrollHeight-p.clientHeight);return p.scrollTop;});
 await opener.click();
 await page.waitForSelector('.cp-file-line');
 assert.equal(await page.evaluate(()=>location.hash),sample.hash,'the address stays the scene');
 assert.deepEqual(await page.$$eval('.cp-file-line',ls=>ls.map(l=>l.querySelector('code').textContent)),all.map(t=>t||' '),'the whole file at the pinned commit');
 assert.deepEqual(await page.$$eval('.cp-file-line.is-scene',ls=>ls.map(l=>l.querySelector('.cp-file-ln').textContent)),Array.from({length:end-start+1},(_,i)=>`L${start+i}`),'the excerpt range is highlighted, numbered L<n>');
 assert.ok(await page.evaluate(s=>{const b=document.querySelector('.cp-file').getBoundingClientRect(),l=document.querySelector(`.cp-file-line[data-cp-line="${s}"]`).getBoundingClientRect();return l.top>=b.top&&l.bottom<=b.bottom;},start),'scrolled to the excerpt');
 assert.ok(await page.evaluate(noPageScroll),'no page scroll');
 assert.deepEqual((await page.evaluate(interactive)).filter(x=>!KINDS.includes(x.kind)),[]);
 assert.deepEqual(await page.evaluate(renderedTextContrast,MINIMUM_RATIO),[],'viewer contrast');
 await page.keyboard.press('Escape');
 await page.waitForSelector('.cp-viewer',{state:'detached'});
 assert.equal(await page.evaluate(()=>location.hash),sample.hash);
 assert.equal(await page.evaluate(sceneHeading),heading,'same scene');
 assert.equal(await page.locator('.cp-code-body').evaluate(p=>p.scrollTop),scroll,'same code scroll');
 assert.equal(await page.evaluate(()=>document.activeElement.textContent),'ファイル全体を開く','focus returns to the opener');
 // The button closes it too.
 await opener.click();await page.getByRole('button',{name:'← 場面に戻る'}).click();
 await page.waitForSelector('.cp-viewer',{state:'detached'});
 assert.deepEqual(page.errors,[]);
});

for(const viewport of [{width:1280,height:720},{width:1920,height:1080}]){
 test(`at ${viewport.width}×${viewport.height} every code scene fits the window with the helpers present`,{skip:helpers},async t=>{
  const page=await openPage(t,viewport);
  await page.goto(base);await page.waitForSelector('.cp-lessons');
  for(const {hash} of allCode){
   await page.evaluate(h=>{location.hash=h;},hash);
   await page.waitForFunction(h=>location.hash===h&&document.querySelector('.cp-open-file'),hash);
   const m=await page.evaluate(()=>{const nav=document.querySelector('.cp-nav').getBoundingClientRect(),code=document.querySelector('.cp-code').getBoundingClientRect(),open=document.querySelector('.cp-open-file').getBoundingClientRect();
    return {fits:document.documentElement.scrollHeight<=innerHeight&&document.documentElement.scrollWidth<=innerWidth,codeAboveNav:code.bottom<=nav.top,openVisible:open.top>=code.top&&open.bottom<=nav.top};});
   assert.deepEqual(m,{fits:true,codeAboveNav:true,openVisible:true},hash);
  }
  assert.deepEqual(page.errors,[]);
 });
}
