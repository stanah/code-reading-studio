// Drives the served page in Chromium through every scene of every lesson, at desktop and phone width, and the
// local helpers (open the whole file, ask about selected lines) at the shared-screen sizes 1280×720 and 1920×1080.
// The server runs with the stand-in claude command (fake-claude.mjs), so the helpers are on and answers are fixed. The
// browser shows scrollbars, which take room as on the presenter's screen.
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
const asking=helpers||(caps.ask?false:`asking is off here: ${caps.reason}`);
let browser;
before(async()=>{if(!skip)browser=await chromium.launch({ignoreDefaultArgs:['--hide-scrollbars']});});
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
const range=(a,b)=>Array.from({length:b-a+1},(_,i)=>a+i);
const selected=(page,pane)=>page.$$eval(pane+' .is-selected',ls=>ls.map(l=>Number(l.dataset.cpLine)));
// What the stand-in claude command received, one entry per run.
const asked=()=>fs.existsSync(fakeLog)?fs.readFileSync(fakeLog,'utf8').split('\n').filter(Boolean).map(l=>JSON.parse(l)):[];
// Selects lines a..b of a code pane by dragging the mouse across their text, as a reader does. Line a is first scrolled
// to the pane's top unless it is to stay where it is.
async function dragLines(page,pane,a,b,{stay=false}={}){
 if(!stay)await page.locator(`${pane} [data-cp-line="${a}"]`).evaluate(l=>l.scrollIntoView({block:'start'}));
 const box=n=>page.locator(`${pane} [data-cp-line="${n}"] code`).boundingBox(),from=await box(a),to=await box(b);
 await page.mouse.move(from.x+1,from.y+from.height/2);await page.mouse.down();
 await page.mouse.move(to.x+Math.min(40,to.width-2),to.y+to.height/2,{steps:5});await page.mouse.up();
 await page.waitForFunction(([p,a,b])=>{const l=[...document.querySelectorAll(p+' .is-selected')];return l[0]?.dataset.cpLine==a&&l.at(-1).dataset.cpLine==b;},[pane,a,b],{timeout:5000}).catch(()=>{});
}
// Where the drawer sits: beside the code, never over the code, the picked lines or the navigation bar.
const askLayout=()=>{
 const r=e=>e.getBoundingClientRect(),hit=(a,b)=>a.left<b.right&&b.left<a.right&&a.top<b.bottom&&b.top<a.bottom;
 const scope=document.querySelector('.cp-viewer')||document,d=r(document.querySelector('.cp-ask')),code=r(scope.querySelector('.cp-file,.cp-code'));
 return {overCode:hit(d,code),overNav:hit(d,r(document.querySelector('.cp-nav'))),overPicked:[...scope.querySelectorAll('.is-selected')].some(l=>hit(d,r(l))),inWindow:d.top>=0&&d.left>=0&&d.bottom<=innerHeight&&d.right<=innerWidth,pageScroll:document.documentElement.scrollHeight>innerHeight||document.documentElement.scrollWidth>innerWidth};
};
const ASK_LAYOUT={overCode:false,overNav:false,overPicked:false,inWindow:true,pageScroll:false};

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

// The pinned notify_canon_state sends on a broadcast channel and drops the send result (crates/chain-state/src/in_memory.rs
// L538-L539): listeners get the event and nobody replies. A scene reached from a row that calls it must say so, and the
// row itself must not read as a request.
test('a link from a broadcast notification reads as a notification, not as a request',{skip},async t=>{
 const notify=pinnedLines('crates/chain-state/src/in_memory.rs');
 assert.match(notify[537],/pub fn notify_canon_state\(/);assert.match(notify[538],/canon_state_notification_sender\.send\(event\)\.ok\(\);/);
 const rowOf=(id,line)=>{const s=data.contexts[id].source;return s.code.split('\n')[line-s.start];},isNotify=(id,line)=>rowOf(id,line).includes('.notify_canon_state(');
 const links=[],rows=[];
 for(const l of data.lessons){
  let n=1+l.paragraphs.length;
  for(const tr of l.order.trails){
   tr.steps.forEach((s,i)=>{
    n++;
    if(s.landmarks.some(m=>isNotify(s.context,m.line)))rows.push({hash:`#/${l.id}/${n}`,lines:s.landmarks.filter(m=>isNotify(s.context,m.line)).map(m=>m.line)});
    if(i&&s.via?.line&&isNotify(s.via.from??tr.steps[i-1].context,s.via.line))links.push({hash:`#/${l.id}/${n}`,line:s.via.line});
   });
   n+=(l.routes||[]).filter(r=>r.afterTrail===tr.id).length;
  }
 }
 assert.ok(links.length&&rows.length,'the lessons read a notification');
 const page=await openPage(t);
 await page.goto(base);await page.waitForSelector('.cp-lessons');
 for(const x of links){
  await page.evaluate(h=>{location.hash=h;},x.hash);await page.waitForSelector('.cp-via');
  const via=await page.locator('.cp-via').textContent();
  assert.ok(via.includes(`L${x.line}`)&&via.includes('から通知が届きます（返事は待ちません）'),`${x.hash}: ${via}`);
  assert.ok(!via.includes('依頼'),`${x.hash} reads as a request: ${via}`);
 }
 for(const x of rows){
  await page.evaluate(h=>{location.hash=h;},x.hash);await page.waitForSelector('.cp-code-body .cp-line');
  for(const line of x.lines)assert.equal(await page.locator(`.cp-code-body .cp-line[data-cp-line="${line}"] .cp-tag`).textContent(),'通知する',`${x.hash} L${line}`);
 }
 assert.deepEqual(page.errors,[]);
});

// A scene that reads a later part of the function the previous scene was in names that function and says it is not
// a call; a related reading shows its reason. Neither names a calling row.
test('a later part of the same function reads as its continuation, and a related reading gives its reason',{skip},async t=>{
 const links=[];
 for(const l of data.lessons){
  let n=1+l.paragraphs.length;
  for(const tr of l.order.trails){
   tr.steps.forEach((s,i)=>{n++;if(i&&['continue','related'].includes(s.via.kind))links.push({hash:`#/${l.id}/${n}`,via:s.via,from:data.contexts[tr.steps[i-1].context].title});});
   n+=(l.routes||[]).filter(r=>r.afterTrail===tr.id).length;
  }
 }
 assert.ok(links.some(x=>x.via.kind==='continue'),'the lessons read a continuation');
 const page=await openPage(t);
 await page.goto(base);await page.waitForSelector('.cp-lessons');
 for(const x of links){
  await page.evaluate(h=>{location.hash=h;},x.hash);await page.waitForSelector('.cp-via');
  const via=await page.locator('.cp-via').textContent();
  assert.ok(via.includes(`「${x.from}」`)&&via.includes('呼び出しではありません')&&!/L\d+ /.test(via.split('）')[0]),`${x.hash}: ${via}`);
  if(x.via.kind==='continue')assert.ok(via.includes(`同じ関数 ${x.via.fn} の、後の部分です`),`${x.hash}: ${via}`);
  // A scene the reason names shows its number: 「流れ2の1段目（場面9）の L2177」.
  else assert.ok(!via.includes('同じ関数')&&(!x.via.why||via.replace(/（場面\d+）/g,'').endsWith(x.via.why)),`${x.hash}: ${via}`);
 }
 assert.deepEqual(page.errors,[]);
});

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
  const a=await page.$eval('.cp-code-body .cp-line.is-marked',l=>Number(l.dataset.cpLine));
  await dragLines(page,'.cp-code-body',a,a+1);
  assert.ok(await page.evaluate(()=>!getSelection().isCollapsed),name+': text selection still works');
  assert.deepEqual((await page.evaluate(interactive)).filter(x=>!['nav','term'].includes(x.kind)),[],name+': only nav and term');
  assert.equal(await page.locator('.cp-open-file, .cp-viewer, .cp-ask-pick, .cp-ask').count(),0,name+': neither helper');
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
 const a=await page.$eval('.cp-code-body .cp-line.is-marked',l=>Number(l.dataset.cpLine)),b=Math.min(a+1,end);
 if(caps.ask)await dragLines(page,'.cp-code-body',a,b);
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
 if(caps.ask){
  // The scene's picked lines show in the file; lines picked there are the file's own and are dropped on return.
  assert.deepEqual(await selected(page,'.cp-file'),range(a,b),'scene selection shown in the file');
  // Picking rows that show whole leaves every row of the file where it was. (A row cut at the pane's edge is scrolled
  // into sight by the browser itself as the drag selects it.)
  await page.locator(`.cp-file [data-cp-line="${start-6}"]`).evaluate(l=>l.scrollIntoView({block:'center'}));
  const rowsAt=()=>page.$$eval('.cp-file-line',ls=>ls.map(l=>Math.round(l.getBoundingClientRect().top)));
  const at=await rowsAt();
  await dragLines(page,'.cp-file',start-6,start-5,{stay:true});
  assert.deepEqual(await selected(page,'.cp-file'),[start-6,start-5],'lines outside the excerpt can be picked');
  assert.deepEqual(await rowsAt(),at,'picking moved the rows of the file');
  assert.ok(await page.locator('.cp-viewer').getByRole('button',{name:'この部分の意味を聞く'}).isVisible(),'the ask control is in sight in the file\'s bar');
 }
 await page.keyboard.press('Escape');
 await page.waitForSelector('.cp-viewer',{state:'detached'});
 assert.equal(await page.evaluate(()=>location.hash),sample.hash);
 assert.equal(await page.evaluate(sceneHeading),heading,'same scene');
 assert.equal(await page.locator('.cp-code-body').evaluate(p=>p.scrollTop),scroll,'same code scroll');
 assert.equal(await page.evaluate(()=>document.activeElement.textContent),'ファイル全体を開く','focus returns to the opener');
 if(caps.ask){
  assert.deepEqual(await selected(page,'.cp-code-body'),range(a,b),'same selected lines');
  await page.getByRole('button',{name:'この部分の意味を聞く'}).click();
  assert.equal(await page.locator('.cp-ask-target').textContent(),`${file} L${a}–L${b}`,'asking after the return asks about the scene\'s lines');
  await page.getByRole('button',{name:'閉じる'}).click();
 }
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
  if(caps.ask){
   // With lines picked and an answer in the drawer, beside the excerpt and beside the whole file.
   await page.evaluate(h=>{location.hash=h;},sample.hash);
   await page.waitForFunction(h=>location.hash===h&&document.querySelector('.cp-open-file'),sample.hash);
   const a=await page.$eval('.cp-code-body .cp-line.is-marked',l=>Number(l.dataset.cpLine)),b=Math.min(a+2,sample.ctx.source.end);
   await dragLines(page,'.cp-code-body',a,b);
   await page.getByRole('button',{name:'この部分の意味を聞く'}).click();
   await page.getByRole('button',{name:'送信'}).click();
   await page.locator('.cp-ask-answer').waitFor();
   assert.deepEqual(await page.evaluate(askLayout),ASK_LAYOUT,'drawer beside the excerpt');
   assert.deepEqual(await page.evaluate(renderedTextContrast,MINIMUM_RATIO),[],'drawer contrast');
   await page.getByRole('button',{name:'ファイル全体を開く'}).click();
   await page.waitForSelector('.cp-file-line');
   assert.deepEqual(await page.evaluate(askLayout),ASK_LAYOUT,'drawer beside the whole file');
   assert.deepEqual(await page.evaluate(renderedTextContrast,MINIMUM_RATIO),[],'file and drawer contrast');
  }
  assert.deepEqual(page.errors,[]);
 });
}

test('lines picked with the mouse can be asked about with an empty question, and the answer is shown as text under 「AI の回答（未検証）」 with the question that was sent',{skip:asking},async t=>{
 const page=await openPage(t);
 const {path:file,end}=sample.ctx.source;
 await page.goto(base+sample.hash);await page.waitForSelector('.cp-open-file');
 const heading=await page.evaluate(sceneHeading);
 const a=await page.$eval('.cp-code-body .cp-line.is-marked',l=>Number(l.dataset.cpLine)),b=Math.min(a+2,end);
 await dragLines(page,'.cp-code-body',a,b);
 assert.deepEqual(await selected(page,'.cp-code-body'),range(a,b),'the dragged lines are picked');
 const before=asked().length;
 await page.getByRole('button',{name:'この部分の意味を聞く'}).click();
 const drawer=page.getByRole('complementary',{name:'Claude に聞く'});
 assert.equal(await drawer.locator('.cp-ask-target').textContent(),`${file} L${a}–L${b}`,'the drawer shows the range');
 assert.ok(await drawer.getByText(heading,{exact:true}).isVisible(),'the drawer names the scene it covers');
 assert.equal(await page.evaluate(()=>document.activeElement.id),'cp-ask-question','ready to type an optional question');
 assert.equal(await page.getByRole('textbox',{name:'質問（空のままでも送れます）'}).inputValue(),'');
 await drawer.getByRole('button',{name:'送信'}).click();
 await drawer.getByText('AI の回答（未検証）').waitFor();
 assert.ok((await drawer.locator('.cp-ask-answer-text').textContent()).startsWith(`テストの回答：${file} L${a}–L${b}\n`),'the answer for those lines');
 // Beside the answer, the question that was sent: here none was typed.
 const sent=()=>page.evaluate(()=>{const q=[...document.querySelectorAll('.cp-ask-answer *')].find(e=>e.children.length===0&&e.textContent.startsWith('送った質問：')),t=document.querySelector('.cp-ask-answer-text');
  return q&&{text:q.textContent,beside:q.getBoundingClientRect().bottom<=t.getBoundingClientRect().top+0.5&&t.getBoundingClientRect().top-q.getBoundingClientRect().bottom<=24};});
 assert.deepEqual(await sent(),{text:'送った質問：（入力なし）',beside:true});
 // Claude was asked once, about those lines read from the pinned file, with the scene's heading.
 const runs=asked().slice(before);
 assert.equal(runs.length,1);
 const lines=pinnedLines(file);
 assert.ok(runs[0].prompt.includes(`画面の場面：${heading}\n`),'scene heading sent');
 assert.ok(runs[0].prompt.includes(range(a,b).map(n=>`L${n}  ${lines[n-1]}`).join('\n')),'the pinned lines');
 assert.deepEqual(await page.evaluate(askLayout),ASK_LAYOUT);
 assert.deepEqual(await page.evaluate(renderedTextContrast,MINIMUM_RATIO),[],'drawer contrast');
 // A question that looks like markup is shown as text and creates no element.
 const markup='<img src=x onerror=alert(1)>';
 await page.getByRole('textbox',{name:'質問（空のままでも送れます）'}).fill(markup);
 await drawer.getByRole('button',{name:'送信'}).click();
 await page.waitForFunction(m=>document.querySelector('.cp-ask-answer-text').textContent.endsWith(m),markup);
 assert.equal(await page.locator('.cp-ask img, main img').count(),0,'no element made from the answer');
 assert.deepEqual(await sent(),{text:'送った質問：'+markup,beside:true},'the question sent is shown as text beside its answer');
 // A long answer arrives scrolled to its start, so the reader does not hunt for it below the form. The drawer's head (its
 // title, 閉じる and the lines asked about) stays above the answer, so the way back to the explanation stays in sight.
 await page.getByRole('textbox',{name:'質問（空のままでも送れます）'}).fill('長い質問。'.repeat(150));
 await drawer.getByRole('button',{name:'送信'}).click();
 await page.waitForFunction(()=>document.querySelector('.cp-ask-answer-text').textContent.endsWith('長い質問。'));
 const answerOnTop=()=>{const d=document.querySelector('.cp-ask'),a=document.querySelector('.cp-ask-answer').getBoundingClientRect(),r=d.getBoundingClientRect(),h=document.querySelector('.cp-ask-head').getBoundingClientRect(),c=document.querySelector('.cp-ask-close').getBoundingClientRect();
  return d.scrollHeight>d.clientHeight&&h.top>=r.top-0.5&&c.top>=r.top&&c.bottom<=r.bottom&&a.top>=h.bottom-0.5&&a.top-h.bottom<=24;};
 assert.ok(await page.evaluate(answerOnTop),'the answer starts at the top of the drawer');
 await page.getByRole('button',{name:'ファイル全体を開く'}).click();await page.waitForSelector('.cp-file-line');
 assert.ok(await page.evaluate(answerOnTop),'and stays there beside the file');
 await page.keyboard.press('Escape');await page.waitForSelector('.cp-viewer',{state:'detached'});
 assert.ok(await page.evaluate(answerOnTop),'and back in the scene');
 assert.deepEqual(page.errors,[],'no script ran');
});

test('a failed answer shows its error and can be asked again; a slow answer is sent once while the page stays usable',{skip:asking},async t=>{
 const page=await openPage(t);
 await page.goto(base+sample.hash);await page.waitForSelector('.cp-open-file');
 const a=await page.$eval('.cp-code-body .cp-line.is-marked',l=>Number(l.dataset.cpLine));
 await dragLines(page,'.cp-code-body',a,a);
 await page.getByRole('button',{name:'この部分の意味を聞く'}).click();
 const drawer=page.getByRole('complementary',{name:'Claude に聞く'}),question=page.getByRole('textbox',{name:'質問（空のままでも送れます）'});
 await question.fill('FAKE_FAIL');
 await drawer.getByRole('button',{name:'送信'}).click();
 await drawer.getByRole('alert').filter({hasText:'error_during_execution'}).waitFor();
 assert.equal(await drawer.getByText('AI の回答（未検証）').isVisible(),false,'no answer on failure');
 assert.deepEqual(await page.evaluate(renderedTextContrast,MINIMUM_RATIO),[],'error contrast');
 await question.fill('');
 await drawer.getByRole('button',{name:'送信'}).click();
 await drawer.getByText('AI の回答（未検証）').waitFor();
 assert.equal(await drawer.getByRole('alert').isVisible(),false,'the error is gone after a good answer');
 // A slow answer: sending twice from the keyboard reaches Claude once, and the file can be opened meanwhile.
 const before=asked().length;
 await question.fill('FAKE_SLOW');
 await question.press('Control+Enter');await question.press('Control+Enter');
 await drawer.getByRole('status').filter({hasText:'Claude が答えています'}).waitFor();
 assert.equal(await drawer.getByRole('button',{name:'送信'}).isDisabled(),true,'send is off while waiting');
 await page.getByRole('button',{name:'ファイル全体を開く'}).click();
 await page.waitForSelector('.cp-file-line');
 assert.equal(await page.locator('.cp-viewer .cp-ask').count(),1,'the waiting drawer sits beside the file');
 await drawer.getByText('AI の回答（未検証）').waitFor();
 assert.equal(asked().slice(before).length,1,'sent once');
 await page.keyboard.press('Escape');
 await page.waitForSelector('.cp-viewer',{state:'detached'});
 assert.ok((await drawer.locator('.cp-ask-answer-text').textContent()).endsWith('FAKE_SLOW'),'the answer stays after returning');
 assert.deepEqual(page.errors.filter(e=>!/502/.test(e)),[]);
});

test('the keyboard picks lines and asks: ↓ picks the top line in view, Shift+↓ extends, Enter opens the drawer, Esc closes it and then lets go',{skip:asking},async t=>{
 const page=await openPage(t);
 const {path:file}=sample.ctx.source;
 await page.goto(base+sample.hash);await page.waitForSelector('.cp-open-file');
 for(let i=0;i<30&&!await page.evaluate(()=>document.activeElement.classList.contains('cp-code-body'));i++)await page.keyboard.press('Tab');
 assert.ok(await page.evaluate(()=>document.activeElement.classList.contains('cp-code-body')),'Tab reaches the code');
 const top=await page.evaluate(()=>{const p=document.querySelector('.cp-code-body'),t=p.getBoundingClientRect().top;return Number([...p.querySelectorAll('[data-cp-line]')].find(l=>l.getBoundingClientRect().top>=t).dataset.cpLine);});
 await page.keyboard.press('ArrowDown');
 assert.deepEqual(await selected(page,'.cp-code-body'),[top]);
 await page.keyboard.press('Shift+ArrowDown');
 assert.deepEqual(await selected(page,'.cp-code-body'),[top,top+1]);
 await page.keyboard.press('Enter');
 const drawer=page.getByRole('complementary',{name:'Claude に聞く'});
 assert.equal(await drawer.locator('.cp-ask-target').textContent(),`${file} L${top}–L${top+1}`);
 await page.keyboard.type('この2行は何をしますか');
 await page.keyboard.press('Control+Enter');
 await drawer.getByText('AI の回答（未検証）').waitFor();
 assert.ok((await drawer.locator('.cp-ask-answer-text').textContent()).endsWith('この2行は何をしますか'));
 assert.ok(await drawer.getByText('送った質問：この2行は何をしますか',{exact:true}).isVisible(),'the question sent beside the answer');
 await page.keyboard.press('Escape');
 assert.equal(await drawer.isVisible(),false,'Esc closes the drawer');
 assert.equal(await page.locator('.cp-explain').isVisible(),true,'the explanation is back');
 assert.ok(await page.evaluate(()=>document.activeElement.classList.contains('cp-code-body')),'focus back on the code');
 assert.deepEqual(await selected(page,'.cp-code-body'),[top,top+1],'lines still picked');
 await page.keyboard.press('Escape');
 assert.deepEqual(await selected(page,'.cp-code-body'),[],'a second Esc lets go of the lines');
 assert.deepEqual(page.errors,[]);
});
