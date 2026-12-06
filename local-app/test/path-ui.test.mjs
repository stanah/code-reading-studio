// Drives the served page in Chromium through every scene of every lesson, at desktop and phone width.
import{test,before,after}from'node:test';import assert from'node:assert/strict';import fs from'node:fs';import vm from'node:vm';import path from'node:path';import{createRequire}from'node:module';import{fileURLToPath}from'node:url';
import{createServer}from'../server.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..'),require=createRequire(import.meta.url);
const {renderedTextContrast,MINIMUM_RATIO}=require(root+'/scripts/text-contrast.cjs');
const data=(()=>{const c={window:{}};vm.runInNewContext(fs.readFileSync(root+'/dist/path-data.js','utf8'),c);return c.window.PATH_DATA;})();
let chromium;try{({chromium}=require('playwright'));}catch{}
const skip=chromium?false:'playwright is not installed';
let server,browser,base;
before(async()=>{if(skip)return;({server}=await createServer({port:0}));base=`http://127.0.0.1:${server.address().port}/`;browser=await chromium.launch();});
after(async()=>{await browser?.close();server?.close();});

const sceneCount=l=>1+l.paragraphs.length+l.order.trails.reduce((n,t)=>n+t.steps.length,0)+(l.routes||[]).length+(l.check?.length?2:1);
const codeSteps=l=>l.order.trails.flatMap(t=>t.steps);

// Everything a reader can click or tab to, and what kind it declares.
const interactive=()=>[...document.querySelectorAll('a[href],button,input,select,textarea,summary,[tabindex]:not([tabindex="-1"]),[onclick]')]
 .filter(e=>e.getClientRects().length&&!e.disabled).map(e=>({kind:e.dataset.cpKind||null,text:e.textContent.trim().slice(0,30)}));

for(const viewport of [{width:1440,height:1000},{width:390,height:844}]){
 test(`every scene at ${viewport.width}px: only nav and term controls, marked lines match the order, notes sit under their line, text is readable`,{skip},async()=>{
  const page=await browser.newPage({viewport});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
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
    const controls=await page.evaluate(interactive);
    assert.deepEqual(controls.filter(x=>x.kind!=='nav'&&x.kind!=='term'),[],where);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),where+' no horizontal page scroll');
    const scene=await page.evaluate(()=>document.getElementById('cp-root').className);
    // The previous scene named this one; the name matches its heading (a question scene is named by its kind).
    const heading=await page.evaluate(()=>document.querySelector('.cp-focus').textContent);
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
  assert.deepEqual(errors,[]);
  await page.close();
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
