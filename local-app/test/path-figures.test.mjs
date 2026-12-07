// Drives the lessons that have figures in Chromium at the two shared-screen sizes. Every scene fits above the
// navigation bar, and a code scene's explanation shows whole without scrolling its own column; each link in a full
// figure lands on the code scene that marks its row, with that row and its notes whole in the code pane; a code scene's
// small figure highlights what the scene reads and holds no links. The questions of docs/redesign/txpool-lesson.md are
// answered from the lesson's first scene within its operation limit, each evidence row whole on arrival. The local
// helpers are on, as in use: they add to the code header and hint. The browser shows scrollbars, which take room as on
// the presenter's screen.
import{test,before,after}from'node:test';import assert from'node:assert/strict';import fs from'node:fs';import vm from'node:vm';import path from'node:path';import{createRequire}from'node:module';import{fileURLToPath}from'node:url';
import{createServer}from'../server.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..'),require=createRequire(import.meta.url);
const data=(()=>{const c={window:{}};vm.runInNewContext(fs.readFileSync(root+'/dist/path-data.js','utf8'),c);return c.window.PATH_DATA;})();
let chromium;try{({chromium}=require('playwright'));}catch{}
const skip=chromium?false:'playwright is not installed';
let server,browser,base;
before(async()=>{if(skip)return;({server}=await createServer({port:0,claude:{command:process.execPath,args:[path.join(root,'local-app/test/fake-claude.mjs')]}}));base=`http://127.0.0.1:${server.address().port}/`;browser=await chromium.launch({ignoreDefaultArgs:['--hide-scrollbars']});});
after(async()=>{await browser?.close();server?.close();});

const sceneCount=l=>1+l.paragraphs.length+l.order.trails.reduce((n,t)=>n+t.steps.length,0)+(l.routes||[]).length+(l.check?.length?2:1);
// Each code scene's number in a lesson, with the file its excerpt comes from.
const sceneFiles=l=>{let n=1+l.paragraphs.length;const out=new Map();for(const t of l.order.trails){for(const s of t.steps)out.set(++n,data.contexts[s.context].source.path);n+=(l.routes||[]).filter(r=>r.afterTrail===t.id).length;}return out;};
const withFigures=data.lessons.filter(l=>l.paragraphs.some(p=>p[2])||l.order.trails.some(t=>t.steps.some(s=>s.map)));
const go=async(page,lesson,n)=>{await page.evaluate(h=>{location.hash=h;},`#/${lesson}/${n}`);await page.waitForFunction(n=>document.querySelector('.cp-progress')?.textContent.startsWith(`場面 ${n} /`),n);};
// The lowest point of the scene's own content (rows inside the scrolling code pane excluded) against the fixed bar.
const fit=()=>{
 const nav=document.querySelector('.cp-nav').getBoundingClientRect().top;let bottom=0;
 for(const e of document.querySelectorAll('.cp-scene *')){if(e.closest('.cp-code-body')||getComputedStyle(e).position==='absolute')continue;const b=e.getBoundingClientRect();if(b.height)bottom=Math.max(bottom,b.bottom);}
 const ex=document.querySelector('.cp-scene-code .cp-explain');
 const page=document.scrollingElement;
 return {nav:Math.round(nav),bottom:Math.round(bottom),wide:page.scrollWidth>innerWidth,scrolls:page.scrollHeight>page.clientHeight,explainScrolls:!!ex&&ex.scrollHeight>ex.clientHeight};
};

// Which of rows a..b of the code pane on screen are not whole inside its visible area, together with the notes under them.
const hiddenRows=([a,b])=>{
 const p=document.querySelector('.cp-scene-code .cp-code-body'),r=p.getBoundingClientRect(),top=r.top+p.clientTop,bottom=top+p.clientHeight;
 const whole=e=>{const x=e.getBoundingClientRect();return x.top>=top-0.5&&x.bottom<=bottom+0.5;};
 const out=[];
 for(let l=a;l<=b;l++){const row=p.querySelector(`.cp-line[data-cp-line="${l}"]`);if(!row||!whole(row)||[...p.querySelectorAll(`.cp-note[data-cp-note-for="${l}"]`)].some(n=>!whole(n)))out.push(l);}
 return out;
};

test('the figure data covers a lesson',()=>{assert.ok(withFigures.length);});

for(const viewport of [{width:1920,height:1080},{width:1280,height:720}]){
 test(`figures at ${viewport.width}×${viewport.height}: scenes fit above the bar, figure links land on their marked row, small figures only highlight`,{skip},async()=>{
  const page=await browser.newPage({viewport});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await page.goto(base);await page.waitForSelector('.cp-lessons');
  for(const lesson of withFigures){
   const steps=lesson.order.trails.flatMap(t=>t.steps);
   for(let n=1;n<=sceneCount(lesson);n++){
    await go(page,lesson.id,n);
    const where=`${lesson.id} scene ${n}`,f=await page.evaluate(fit);
    assert.ok(f.bottom<=f.nav,`${where}: content ends at ${f.bottom}, under the navigation bar at ${f.nav}`);
    assert.ok(!f.wide,`${where}: horizontal scroll`);
    assert.ok(!f.scrolls,`${where}: the page scrolls`);
    assert.ok(!f.explainScrolls,`${where}: the explanation scrolls inside its column`);
    const mini=await page.evaluate(()=>{const m=document.querySelector('.cp-fig-mini');return m&&{on:m.querySelectorAll('.cp-fig-on').length,links:m.querySelectorAll('a,button').length};});
    const step=await page.evaluate(()=>document.querySelector('.cp-code')?.getAttribute('aria-label')||null);
    if(step){
     const ctx=steps.find(s=>`原文 ${data.contexts[s.context].source.path} L${data.contexts[s.context].source.start}–${data.contexts[s.context].source.end}`===step);
     if(ctx?.map){assert.ok(mini,`${where}: no small figure`);assert.ok(mini.on>0,`${where}: small figure highlights nothing`);assert.equal(mini.links,0,`${where}: small figure has controls`);}
    }
    const links=await page.$$eval('.cp-fig:not(.cp-fig-mini) a[data-cp-fig-line]',as=>as.map(a=>({href:a.getAttribute('href'),line:Number(a.dataset.cpFigLine),kind:a.dataset.cpKind})));
    if(!links.length)continue;
    const ref=lesson.paragraphs[n-2]?.[2],fig=data.figures[ref.replace(/^figure:/,'')];
    assert.equal(links.length,[...fig[fig.kind],...fig.edges].filter(x=>x.at).length,`${where}: one link per part with a source row`);
    // A part names the file of its row; two different files never go by the same name in one figure.
    const files=sceneFiles(lesson),named=new Map();
    for(const x of await page.$$eval('.cp-fig:not(.cp-fig-mini) a[data-cp-fig-line]',as=>as.map(a=>({href:a.getAttribute('href'),name:a.querySelector('.cp-fig-at')?.textContent.replace(/\s*L\d+$/,'')})))){
     const file=files.get(Number(x.href.split('/').pop()));
     assert.ok(x.name&&file.endsWith(x.name),`${where}: ${x.href} is labelled ${x.name}, its row is in ${file}`);
     assert.equal(named.get(x.name)??file,file,`${where}: 「${x.name}」 names both ${named.get(x.name)} and ${file}`);named.set(x.name,file);
    }
    for(const [i,l] of links.entries()){
     assert.equal(l.kind,'nav');
     await page.locator('.cp-fig:not(.cp-fig-mini) a[data-cp-fig-line]').nth(i).click();
     await page.waitForFunction(h=>location.hash===h&&document.querySelector('.cp-code-body'),l.href);
     const row=await page.evaluate(line=>{const r=document.querySelector(`.cp-line[data-cp-line="${line}"]`);return r&&{marked:r.classList.contains('is-marked'),target:r.classList.contains('cp-fig-target')};},l.line);
     assert.ok(row,`${where}: link ${l.href} L${l.line} lands on a scene without that row`);
     assert.ok(row.marked&&row.target,`${where}: link ${l.href} L${l.line} ${JSON.stringify(row)}`);
     assert.deepEqual(await page.evaluate(hiddenRows,[l.line,l.line]),[],`${where}: link ${l.href} L${l.line} lands with the row or its notes out of view`);
     await go(page,lesson.id,n);
    }
   }
  }
  assert.deepEqual(errors,[]);
  await page.close();
 });
}

// A shared 1920×1080 screen is read from across a room, so the page grows with the window: text, code and figures are
// at least 1.25 times their size at 1280×720, which keeps the size it was designed at (a 16px root).
test('text, code and figures at 1920×1080 are at least 1.25 times their size at 1280×720',{skip},async()=>{
 const parts={'本文':'.cp-point','図の枠':'.cp-fig:not(.cp-fig-mini) .cp-fig-name','図の矢印':'.cp-fig:not(.cp-fig-mini) .cp-fig-when','コード':'.cp-code-body .cp-line code','行の説明':'.cp-note-text','小さい図':'.cp-fig-mini .cp-fig-name','次へ':'.cp-nav .cp-btn-main'};
 const lesson=withFigures[0],point=2+lesson.paragraphs.findIndex(p=>p[2]),code=2+lesson.paragraphs.length;
 const sizes={};
 for(const viewport of [{width:1280,height:720},{width:1920,height:1080}]){
  const page=await browser.newPage({viewport});await page.goto(base);await page.waitForSelector('.cp-lessons');
  const at={root:await page.evaluate(()=>parseFloat(getComputedStyle(document.documentElement).fontSize))};
  for(const n of [point,code]){
   await go(page,lesson.id,n);
   Object.assign(at,await page.evaluate(parts=>Object.fromEntries(Object.entries(parts).map(([k,q])=>[k,document.querySelector(q)]).filter(([,e])=>e).map(([k,e])=>[k,parseFloat(getComputedStyle(e).fontSize)])),parts));
  }
  sizes[viewport.width]=at;await page.close();
 }
 assert.equal(sizes[1280].root,16,'1280×720 keeps the 16px root');
 for(const k of Object.keys(parts)){
  assert.ok(sizes[1280][k]&&sizes[1920][k],`${k}: not on screen`);
  assert.ok(sizes[1920][k]>=1.25*sizes[1280][k],`${k}: ${sizes[1920][k]}px at 1920×1080 against ${sizes[1280][k]}px at 1280×720`);
 }
});

// docs/redesign/txpool-lesson.md fixes four questions, the rows that answer each (P3's rows as amended on 2026-12-06),
// and at most 15 operations from the lesson's first scene. The facilitator moves with 次へ, a part of a full figure, or the
// browser's back; each listed row must show whole, with its notes, as the scene opens: the pane is not scrolled.
const TXPOOL='crates/transaction-pool/src/pool/txpool.rs',STATE='crates/transaction-pool/src/pool/state.rs',TREE='crates/engine/tree/src/tree/mod.rs',MAINT='crates/transaction-pool/src/maintain.rs';
const QUESTIONS={
 P1:[['next'],['part','subpool','queued'],['see',STATE,192,204]],
 P2:[['next'],['part','subpool','e-gap-arrive'],['see',TXPOOL,2252,2252],['next'],['see',TXPOOL,1687,1688],['next'],['see',TXPOOL,1733,1735]],
 P3:[['next'],['part','subpool','e-fee-up'],['see',TXPOOL,1800,1801],['next'],['next'],['see',TXPOOL,332,341]],
 P4:[['next'],['next'],['next'],['next'],['part','block','e-notify'],['see',TREE,2907,2907],['back'],
  ['part','block','e-call-pool'],['see',MAINT,508,508],['back'],
  ['part','block','prune'],['see',TXPOOL,724,726],['back'],['part','block','fees'],['see',TXPOOL,741,741],['see',TXPOOL,745,745]],
};
// The same rows must also show whole when their scene is reached by 次へ from the scene before it, the way a group reads
// the lesson in order.
const EVIDENCE=Object.values(QUESTIONS).flat().filter(([k])=>k==='see').map(([,file,a,b])=>({file,a,b}));
const LIMIT=15;
for(const viewport of [{width:1920,height:1080},{width:1280,height:720}]){
 test(`txpool P1–P4 at ${viewport.width}×${viewport.height}: each evidence row shows whole with its notes on arrival, within ${LIMIT} operations`,{skip},async()=>{
  const page=await browser.newPage({viewport});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const scene=()=>page.evaluate(()=>document.querySelector('.cp-progress').textContent);
  for(const [id,plan] of Object.entries(QUESTIONS)){
   await page.goto(base);await page.locator('.cp-lessons a[href="#/txpool/1"]').click();
   await page.waitForFunction(()=>document.querySelector('.cp-progress')?.textContent.startsWith('場面 1 /'));
   let ops=0;
   for(const [kind,a,b,c] of plan){
    const where=`${id} at ${viewport.width}×${viewport.height}, after ${ops} operations`,before=await scene();
    if(kind==='see'){
     assert.equal(await page.evaluate(()=>document.querySelector('.cp-code').getAttribute('aria-label').split(' ')[1]),a,`${where}: the code on screen is not ${a}`);
     assert.deepEqual(await page.evaluate(hiddenRows,[b,c]),[],`${where}: rows of L${b}–L${c} out of view`);
     continue;
    }
    ops++;
    if(kind==='next')await page.getByRole('link',{name:'次へ →'}).click();
    if(kind==='back')await page.goBack();
    if(kind==='part'){const at=[...data.figures[a][data.figures[a].kind],...data.figures[a].edges].find(x=>x.id===b).at,link=page.locator(`.cp-fig:not(.cp-fig-mini) a[data-cp-fig-line="${at.line}"]`);assert.equal(await link.count(),1,`${where}: no single link for ${a}/${b}`);await link.click();}
    await page.waitForFunction(t=>document.querySelector('.cp-progress')?.textContent!==t,before);
   }
   assert.ok(ops<=LIMIT,`${id}: ${ops} operations`);
  }
  assert.deepEqual(errors,[]);
  await page.close();
 });

 // P4's rows start at the block trail's first scene. The lesson's first scene names that scene as a link, so a
 // facilitator who has not found the figure reaches it in one operation and reads the trail with 次へ.
 test(`txpool P4 at ${viewport.width}×${viewport.height}: the first scene links to 流れ4の1段目, and 次へ from there shows P4's rows within ${LIMIT} operations`,{skip},async()=>{
  const page=await browser.newPage({viewport});
  const scene=()=>page.evaluate(()=>document.querySelector('.cp-progress').textContent);
  await page.goto(base);await page.locator('.cp-lessons a[href="#/txpool/1"]').click();
  await page.waitForFunction(()=>document.querySelector('.cp-progress')?.textContent.startsWith('場面 1 /'));
  const link=page.locator('.cp-scene a.cp-ref',{hasText:'流れ4の1段目'});
  assert.equal(await link.count(),1,'the first scene has one link named 流れ4の1段目');
  let ops=0;
  const press=async loc=>{const before=await scene();ops++;await loc.click();await page.waitForFunction(t=>document.querySelector('.cp-progress')?.textContent!==t,before);};
  await press(link);
  assert.equal(await page.evaluate(()=>document.querySelector('.cp-code').getAttribute('aria-label').split(' ')[1]),TREE,'the link lands on the block trail\'s first scene');
  const rows=QUESTIONS.P4.filter(([k])=>k==='see');
  for(const [,file,a,b] of rows){
   while(!await page.evaluate(([file,a,b])=>{const [,p,r]=document.querySelector('.cp-code').getAttribute('aria-label').split(' '),[s,e]=r.slice(1).split('–').map(Number);return p===file&&s<=a&&b<=e;},[file,a,b])){
    assert.ok(ops<LIMIT,`P4 by the first scene's link: L${a} of ${file.split('/').pop()} not reached within ${LIMIT} operations`);
    await press(page.getByRole('link',{name:'次へ →'}));
   }
   assert.deepEqual(await page.evaluate(hiddenRows,[a,b]),[],`P4 by the first scene's link: rows of L${a}–L${b} out of view after ${ops} operations`);
  }
  assert.ok(ops<=LIMIT,`P4 by the first scene's link: ${ops} operations`);
  await page.close();
 });

 test(`txpool P1–P4 at ${viewport.width}×${viewport.height}: each evidence row shows whole with its notes when its scene is reached by 次へ`,{skip},async()=>{
  const lesson=data.lessons.find(l=>l.id==='txpool'),page=await browser.newPage({viewport});
  await page.goto(base);await page.waitForSelector('.cp-lessons');
  let n=1+lesson.paragraphs.length;const scenes=[];
  for(const t of lesson.order.trails){for(const s of t.steps){n++;scenes.push({n,source:data.contexts[s.context].source});}n+=(lesson.routes||[]).filter(r=>r.afterTrail===t.id).length;}
  for(const {file,a,b} of EVIDENCE){
   const at=scenes.filter(x=>x.source.path===file&&x.source.start<=a&&b<=x.source.end);
   assert.ok(at.length,`no scene shows ${file} L${a}–L${b}`);
   for(const {n} of at){
    await go(page,'txpool',n-1);await page.getByRole('link',{name:'次へ →'}).click();
    await page.waitForFunction(n=>document.querySelector('.cp-progress')?.textContent.startsWith(`場面 ${n} /`)&&document.querySelector('.cp-open-file'),n);
    assert.deepEqual(await page.evaluate(hiddenRows,[a,b]),[],`scene ${n}: rows of ${file.split('/').pop()} L${a}–L${b} out of view on arrival by 次へ`);
   }
  }
  await page.close();
 });

 // A scene opened by its address draws before the local helpers answer; their button then changes the code header.
 // The pane must open as it does when the helpers are already known: the same marked rows whole, with their notes.
 test(`code scenes opened by their address at ${viewport.width}×${viewport.height} open as they do when reached by 次へ`,{skip},async()=>{
  const page=await browser.newPage({viewport});
  const whole=()=>{const p=document.querySelector('.cp-scene-code .cp-code-body'),r=p.getBoundingClientRect(),top=r.top+p.clientTop,bottom=top+p.clientHeight,ok=e=>{const x=e.getBoundingClientRect();return x.top>=top-0.5&&x.bottom<=bottom+0.5;};
   return [...p.querySelectorAll('.cp-line.is-marked')].filter(l=>{let e=l;const all=[l];while(e.nextElementSibling?.classList.contains('cp-note'))all.push(e=e.nextElementSibling);return all.every(ok);}).map(l=>Number(l.dataset.cpLine));};
  for(const lesson of withFigures){
   let n=1+lesson.paragraphs.length;
   for(const t of lesson.order.trails){
    for(const s of t.steps){
     n++;
     await page.goto('about:blank');await page.goto(`${base}#/${lesson.id}/${n}`);await page.waitForSelector('.cp-open-file');
     const late=await page.evaluate(whole);
     await go(page,lesson.id,n-1);await page.getByRole('link',{name:'次へ →'}).click();await page.waitForSelector(`.cp-code[aria-label$="L${data.contexts[s.context].source.start}–${data.contexts[s.context].source.end}"] .cp-open-file`);
     assert.deepEqual(late,await page.evaluate(whole),`${lesson.id} scene ${n}: marked rows whole when the helpers arrive late`);
    }
    n+=(lesson.routes||[]).filter(r=>r.afterTrail===t.id).length;
   }
  }
  await page.close();
 });
}
