// Drives the lessons that have figures in Chromium at the two shared-screen sizes. Every scene fits above the
// navigation bar, and a code scene's explanation shows whole without scrolling its own column; each link in a full
// figure lands on the code scene that marks its row, with that row in view; a code scene's small figure highlights
// what the scene reads and holds no links. The local helpers are on, as in use: they add to the code header and hint.
import{test,before,after}from'node:test';import assert from'node:assert/strict';import fs from'node:fs';import vm from'node:vm';import path from'node:path';import{createRequire}from'node:module';import{fileURLToPath}from'node:url';
import{createServer}from'../server.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..'),require=createRequire(import.meta.url);
const data=(()=>{const c={window:{}};vm.runInNewContext(fs.readFileSync(root+'/dist/path-data.js','utf8'),c);return c.window.PATH_DATA;})();
let chromium;try{({chromium}=require('playwright'));}catch{}
const skip=chromium?false:'playwright is not installed';
let server,browser,base;
before(async()=>{if(skip)return;({server}=await createServer({port:0,claude:{command:process.execPath,args:[path.join(root,'local-app/test/fake-claude.mjs')]}}));base=`http://127.0.0.1:${server.address().port}/`;browser=await chromium.launch();});
after(async()=>{await browser?.close();server?.close();});

const sceneCount=l=>1+l.paragraphs.length+l.order.trails.reduce((n,t)=>n+t.steps.length,0)+(l.routes||[]).length+(l.check?.length?2:1);
const withFigures=data.lessons.filter(l=>l.paragraphs.some(p=>p[2])||l.order.trails.some(t=>t.steps.some(s=>s.map)));
const go=async(page,lesson,n)=>{await page.evaluate(h=>{location.hash=h;},`#/${lesson}/${n}`);await page.waitForFunction(n=>document.querySelector('.cp-progress')?.textContent.startsWith(`場面 ${n} /`),n);};
// The lowest point of the scene's own content (rows inside the scrolling code pane excluded) against the fixed bar.
const fit=()=>{
 const nav=document.querySelector('.cp-nav').getBoundingClientRect().top;let bottom=0;
 for(const e of document.querySelectorAll('.cp-scene *')){if(e.closest('.cp-code-body')||getComputedStyle(e).position==='absolute')continue;const b=e.getBoundingClientRect();if(b.height)bottom=Math.max(bottom,b.bottom);}
 const ex=document.querySelector('.cp-scene-code .cp-explain');
 return {nav:Math.round(nav),bottom:Math.round(bottom),wide:document.documentElement.scrollWidth>innerWidth,explainScrolls:!!ex&&ex.scrollHeight>ex.clientHeight};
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
    for(const [i,l] of links.entries()){
     assert.equal(l.kind,'nav');
     await page.locator('.cp-fig:not(.cp-fig-mini) a[data-cp-fig-line]').nth(i).click();
     await page.waitForFunction(h=>location.hash===h&&document.querySelector('.cp-code-body'),l.href);
     const row=await page.evaluate(line=>{const r=document.querySelector(`.cp-line[data-cp-line="${line}"]`),p=document.querySelector('.cp-code-body');if(!r)return null;const a=r.getBoundingClientRect(),b=p.getBoundingClientRect();return {marked:r.classList.contains('is-marked'),target:r.classList.contains('cp-fig-target'),inView:a.top>=b.top&&a.bottom<=b.bottom};},l.line);
     assert.ok(row,`${where}: link ${l.href} L${l.line} lands on a scene without that row`);
     assert.ok(row.marked&&row.target&&row.inView,`${where}: link ${l.href} L${l.line} ${JSON.stringify(row)}`);
     await go(page,lesson.id,n);
    }
   }
  }
  assert.deepEqual(errors,[]);
  await page.close();
 });
}
