// What a group sharing one screen needs to reach while reading a lesson, checked in Chromium at the shared-screen sizes:
// the lesson list opens a lesson at its start, a scene named in the text is a link to that scene and its row, a row the
// lesson sends the reader to is readable to its end, the ask control shows whole under picked lines, and a term opened
// low in the explanation leaves the scene's heading in sight.
import{test,before,after}from'node:test';import assert from'node:assert/strict';import fs from'node:fs';import vm from'node:vm';import path from'node:path';import{createRequire}from'node:module';import{fileURLToPath}from'node:url';
import{createServer}from'../server.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..'),require=createRequire(import.meta.url);
const data=(()=>{const c={window:{}};vm.runInNewContext(fs.readFileSync(root+'/dist/path-data.js','utf8'),c);return c.window.PATH_DATA;})();
let chromium;try{({chromium}=require('playwright'));}catch{}
const skip=chromium?false:'playwright is not installed';
const {server,caps}=await createServer({port:0,claude:{command:process.execPath,args:[path.join(root,'local-app/test/fake-claude.mjs')]}});
const base=`http://127.0.0.1:${server.address().port}/`,asking=skip||(caps.ask?false:`asking is off here: ${caps.reason}`);
let browser;
before(async()=>{if(!skip)browser=await chromium.launch();});
after(async()=>{await browser?.close();server.close();});

const SIZES=[{width:1280,height:720},{width:1920,height:1080}];
const txpool=data.lessons.find(l=>l.id==='txpool');
const sceneCount=l=>1+l.paragraphs.length+l.order.trails.reduce((n,t)=>n+t.steps.length,0)+(l.routes||[]).length+(l.check?.length?2:1);
const codeScenes=l=>{let n=1+l.paragraphs.length;const out=[];for(const t of l.order.trails){for(const s of t.steps)out.push({n:++n,step:s,ctx:data.contexts[s.context]});n+=(l.routes||[]).filter(r=>r.afterTrail===t.id).length;}return out;};
const go=async(page,lesson,n)=>{await page.evaluate(h=>{location.hash=h;},`#/${lesson}/${n}`);await page.waitForFunction(n=>document.querySelector('.cp-progress')?.textContent.startsWith(`場面 ${n} /`),n);await page.waitForTimeout(50);};
const newPage=async(t,viewport)=>{const page=await browser.newPage({viewport});t.after(()=>page.close());page.errors=[];page.on('pageerror',e=>page.errors.push(e.message));return page;};
// Whether a code row (with its notes) shows whole in the visible part of the code pane, top to bottom.
const rowWhole=line=>{const p=document.querySelector('.cp-scene-code .cp-code-body'),r=p.getBoundingClientRect(),top=r.top+p.clientTop,bottom=top+p.clientHeight;
 const whole=e=>{const x=e.getBoundingClientRect();return x.top>=top-0.5&&x.bottom<=bottom+0.5;};
 const row=p.querySelector(`.cp-line[data-cp-line="${line}"]`);return !!row&&whole(row)&&[...p.querySelectorAll(`.cp-note[data-cp-note-for="${line}"]`)].every(whole);};

test('a lesson picked from the home list opens at its first scene; only 続きから読む resumes',{skip},async t=>{
 const page=await newPage(t,SIZES[0]);
 await page.goto(base+'#/txpool/9');await page.waitForFunction(()=>document.querySelector('.cp-progress')?.textContent.startsWith('場面 9 /'));
 await page.getByRole('link',{name:'Code Reading Studio'}).click();await page.waitForSelector('.cp-lessons');
 assert.match(await page.locator('.cp-btn-main').textContent(),new RegExp('続きから読む：'+txpool.title));
 await page.locator('.cp-lessons a',{hasText:txpool.title}).click();
 await page.waitForFunction(()=>document.querySelector('.cp-progress')?.textContent.startsWith('場面 1 /'));
 assert.equal(await page.evaluate(()=>location.hash),'#/txpool/1');
 await page.goBack();await page.waitForSelector('.cp-lessons');
 await page.locator('.cp-btn-main').click();
 await page.waitForFunction(()=>document.querySelector('.cp-progress')?.textContent.startsWith('場面 1 /'));
 assert.deepEqual(page.errors,[]);
});

// The rows a scene sends the reader to: its marked rows and the rows its notes explain. A row that a scene reference
// names is checked where the reference lands (the next test).
const sentTo=step=>[...new Set([...step.landmarks.map(m=>m.line),...data.contexts[step.context].lines.map(l=>l.line)])];
// For each row of the code pane: whether its text runs past the pane's right edge, and whether the cut is marked with ….
const rowsCut=()=>{const p=document.querySelector('.cp-scene-code .cp-code-body'),right=p.getBoundingClientRect().left+p.clientLeft+p.clientWidth;
 return [...p.querySelectorAll('.cp-line')].map(l=>{const c=l.querySelector('code'),s=c.querySelector('.cp-src')||c,st=getComputedStyle(s),r=document.createRange();r.selectNodeContents(s);
  const end=Math.max(...[...r.getClientRects()].map(x=>x.right));
  return {line:Number(l.dataset.cpLine),past:end>right+0.5||s.scrollWidth>s.clientWidth+0.5,marked:st.textOverflow==='ellipsis'&&st.overflowX==='hidden',rows:Math.round(l.getBoundingClientRect().height/parseFloat(getComputedStyle(l).lineHeight))};});};
for(const viewport of SIZES){
 test(`at ${viewport.width}×${viewport.height} a row a scene sends the reader to reads to its end, and any other long row shows where it is cut`,{skip},async t=>{
  const page=await newPage(t,viewport);await page.goto(base);await page.waitForSelector('.cp-lessons');
  for(const lesson of viewport.width===1280?data.lessons:[txpool])for(const {n,step} of codeScenes(lesson)){
   await go(page,lesson.id,n);
   const rows=await page.evaluate(rowsCut),sent=new Set(sentTo(step));
   assert.deepEqual(rows.filter(r=>sent.has(r.line)&&r.past).map(r=>r.line),[],`${lesson.id}/${n}: rows sent to run past the pane`);
   assert.deepEqual(rows.filter(r=>r.past&&!r.marked).map(r=>r.line),[],`${lesson.id}/${n}: rows cut without …`);
   assert.ok(await page.evaluate(()=>{const p=document.querySelector('.cp-scene-code .cp-code-body');return p.scrollWidth<=p.clientWidth;}),`${lesson.id}/${n}: the pane scrolls sideways`);
  }
  // update_tx_fees compares the fee cap with the base fee on one long row: it wraps, and its second row shows ↪.
  const fees=codeScenes(txpool).find(s=>s.step.context==='txpool:tx-fees');
  await go(page,'txpool',fees.n);
  const row=(await page.evaluate(rowsCut)).find(r=>r.line===1796);
  assert.ok(row&&!row.past&&row.rows>=2,`L1796 ${JSON.stringify(row)}`);
  assert.equal(await page.evaluate(()=>getComputedStyle(document.querySelector('.cp-line[data-cp-line="1796"] .cp-ln'),'::after').content.startsWith('"↪')),true,'L1796 marks its second row with ↪');
  assert.deepEqual(page.errors,[]);
 });
}

// Every 「流れNのM段目」「前の場面」「次の場面」 in the txpool lesson's text is a link that names the scene's number and opens
// that scene with the row it cites whole and readable to its end. Each point scene links to the code that backs it.
for(const viewport of SIZES){
 test(`at ${viewport.width}×${viewport.height} a scene named in the text is a link to that scene and lands on the row it cites`,{skip},async t=>{
  const page=await newPage(t,viewport);await page.goto(base);await page.waitForSelector('.cp-lessons');
  const total=sceneCount(txpool);let refs=0;
  for(let n=1;n<=total;n++){
   await go(page,'txpool',n);
   const kind=await page.evaluate(()=>document.getElementById('cp-root').className);
   const links=await page.$$eval('a.cp-ref',as=>as.map(a=>({href:a.getAttribute('href'),text:a.textContent,line:a.dataset.cpRefLine?Number(a.dataset.cpRefLine):null})));
   if(kind.includes('cp-scene-point'))assert.ok(links.length+await page.locator('.cp-fig a[data-cp-fig-line]').count()>0,`txpool/${n}: a point with no link to its code`);
   for(const [i,x] of links.entries()){
    const to=Number(/（場面(\d+)）/.exec(x.text)?.[1]);
    assert.equal(x.href,`#/txpool/${to}`,`txpool/${n}: ${x.text}`);
    await go(page,'txpool',n);
    await page.locator('a.cp-ref').nth(i).click();
    await page.waitForFunction(to=>document.querySelector('.cp-progress')?.textContent.startsWith(`場面 ${to} /`),to);
    await page.waitForTimeout(50);
    if(x.line!=null){
     assert.ok(await page.evaluate(rowWhole,x.line),`txpool/${n} → ${to}: L${x.line} is not whole`);
     const row=(await page.evaluate(rowsCut)).find(r=>r.line===x.line);
     assert.ok(row&&!row.past,`txpool/${n} → ${to}: L${x.line} runs past the pane`);
     assert.equal(await page.locator(`.cp-line.cp-fig-target[data-cp-line="${x.line}"]`).count(),1,`txpool/${n} → ${to}: L${x.line} is not shown as the cited row`);
    }
    refs++;
   }
  }
  assert.ok(refs>=20,`${refs} scene references`);
  assert.deepEqual(page.errors,[]);
 });
}

// Picks one row by dragging across its text where it is on screen, without scrolling first, as a reader does.
async function dragRow(page,line){
 const box=await page.locator(`.cp-code-body [data-cp-line="${line}"] code`).boundingBox();
 await page.mouse.move(box.x+1,box.y+Math.min(box.height/2,8));await page.mouse.down();
 await page.mouse.move(box.x+Math.min(80,box.width-2),box.y+Math.min(box.height/2,8),{steps:4});await page.mouse.up();
 await page.waitForSelector('.cp-ask-row',{timeout:3000});
}
for(const viewport of SIZES){
 test(`at ${viewport.width}×${viewport.height} picking the lowest row in view shows the ask control whole in the code pane`,{skip:asking},async t=>{
  const page=await newPage(t,viewport);await page.goto(base);await page.waitForSelector('.cp-lessons');
  for(const {n} of codeScenes(txpool)){
   await go(page,'txpool',n);await page.waitForSelector('[data-cp-kind="source"]');
   const line=await page.evaluate(()=>{const p=document.querySelector('.cp-code-body'),r=p.getBoundingClientRect(),bottom=r.top+p.clientTop+p.clientHeight;
    return Number([...p.querySelectorAll('.cp-line')].filter(l=>{const b=l.getBoundingClientRect();return b.top>=r.top&&b.bottom<=bottom&&l.querySelector('.cp-src')?.textContent.trim();}).at(-1).dataset.cpLine);});
   await dragRow(page,line);
   const shown=await page.evaluate(()=>{const p=document.querySelector('.cp-code-body'),r=p.getBoundingClientRect(),top=r.top+p.clientTop,bottom=top+p.clientHeight,b=document.querySelector('.cp-ask-open').getBoundingClientRect();return b.top>=top-0.5&&b.bottom<=bottom+0.5;});
   assert.ok(shown,`txpool/${n}: the ask control under L${line} is cut by the pane`);
   await page.keyboard.press('Escape');
  }
  assert.deepEqual(page.errors,[]);
 });
}

for(const viewport of SIZES){
 test(`at ${viewport.width}×${viewport.height} opening any term of a code scene keeps the scene's heading and the definition in view`,{skip},async t=>{
  const page=await newPage(t,viewport);await page.goto(base);await page.waitForSelector('.cp-lessons');
  for(const {n,ctx} of codeScenes(txpool)){
   await go(page,'txpool',n);
   const count=await page.locator('.cp-explain [data-cp-kind="term"]').count();
   for(let i=0;i<count;i++){
    await page.locator('.cp-explain [data-cp-kind="term"]').nth(i).click();
    await page.waitForSelector('.cp-term-def:not([hidden])');
    const seen=await page.evaluate(()=>{const ex=document.querySelector('.cp-explain'),r=ex.getBoundingClientRect(),top=r.top+ex.clientTop,bottom=top+ex.clientHeight,inside=e=>{const b=e.getBoundingClientRect();return b.top>=top-0.5&&b.bottom<=bottom+0.5;};
     return {heading:inside(document.querySelector('.cp-explain h2')),definition:inside(document.querySelector('.cp-term-def:not([hidden])'))};});
    assert.deepEqual(seen,{heading:true,definition:true},`txpool/${n} 「${ctx.title}」 term ${i+1}`);
   }
  }
  assert.deepEqual(page.errors,[]);
 });
}
