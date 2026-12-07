import{test}from'node:test';import assert from'node:assert/strict';import fs from'node:fs';import vm from'node:vm';import path from'node:path';import{createRequire}from'node:module';import{fileURLToPath}from'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..'),require=createRequire(import.meta.url);
const {validatePrimaryTrails}=require(root+'/scripts/reading-primary-trails.cjs');
const {loadInputs,buildData}=require(root+'/scripts/build-path.cjs');
const inputs=loadInputs();
const fresh=()=>structuredClone(inputs);
const built=buildData(inputs).data;
const served=(()=>{const c={window:{}};vm.runInNewContext(fs.readFileSync(root+'/dist/path-data.js','utf8'),c);return c.window.PATH_DATA;})();
const row=(id,line)=>{const s=built.contexts[id].source;return s.code.split('\n')[line-s.start];};
const lessonLinks=()=>built.lessons.map(l=>({lesson:l.id,readings:[...new Set(l.order.trails.flatMap(t=>t.steps.map(s=>s.context)))].map(context=>({context}))}));
const sources=()=>({commit:built.commit,lessonLinks:lessonLinks(),contexts:built.contexts});

test('the served data is the current build from the pinned source',()=>{
 assert.deepEqual(JSON.parse(JSON.stringify(served)),JSON.parse(JSON.stringify(built)),'dist/path-data.js is stale: run node scripts/build-path.cjs');
 assert.equal(built.commit,JSON.parse(fs.readFileSync(root+'/reading-target.json','utf8')).commit);
});

test('every lesson has one primary order whose landmarks and typed links quote pinned rows',()=>{
 assert.deepEqual(built.lessons.map(l=>l.id),inputs.course.lessons.map(l=>l.id));
 for(const l of built.lessons){
  assert.ok(l.order.trails.length,l.id);
  for(const t of l.order.trails)t.steps.forEach((s,i)=>{
   assert.ok(s.landmarks.length,l.id+'/'+t.id+':'+s.context);
   for(const m of s.landmarks)assert.ok(row(s.context,m.line).includes(m.match),l.id+'/'+t.id+':'+s.context+':'+m.line);
   if(i&&!['related','continue'].includes(s.via.kind))assert.ok(row(s.via.from??t.steps[i-1].context,s.via.line).includes(s.via.match));
   // A later part of one function is read as its continuation, never as a call or a loose relation.
   if(i){const a=built.contexts[t.steps[i-1].context].source,b=built.contexts[s.context].source,same=a.path===b.path&&a.fn&&b.fn&&a.fn.line===b.fn.line;
    if(s.via.kind==='continue')assert.ok(same&&b.start>a.end&&s.via.fn===b.fn.name,l.id+'/'+t.id+':'+s.context);
    if(s.via.kind==='related')assert.ok(!same,l.id+'/'+t.id+':'+s.context+' continues '+a.fn?.name);}
  });
 }
 // Each explained line quotes its own row.
 for(const [id,c] of Object.entries(inputs.authored.contexts))for(const l of c.lines)assert.ok(row(id,l.line).includes(l.match),id+' L'+l.line);
});

test('primary order validation rejects drift, untyped links, fake call lines and foreign sources',()=>{
 const config=()=>structuredClone(inputs.orders),running=c=>c.lessons.find(l=>l.lesson==='startup').trails.find(t=>t.id==='running');
 const cases=[
  [c=>{c.commit='0'.repeat(40);},/pinned commit/],
  [c=>{c.lessons.pop();},/Every lesson/],
  [c=>{c.lessons[0].trails[0].steps[0].landmarks[0].line+=1;},/landmark differs/],
  [c=>{c.lessons[0].trails[0].steps[0].landmarks[0].role='because';},/landmark differs/],
  [c=>{const s=c.lessons.find(l=>l.lesson==='rpc').trails[0].steps[1];s.via.match='not in the caller row';},/link evidence/],
  [c=>{const s=c.lessons.find(l=>l.lesson==='rpc').trails[0].steps[1];delete s.via;},/typed link/],
  [c=>{const s=c.lessons.find(l=>l.lesson==='rpc').trails[0].steps[1];s.via.kind='notice';},/typed link/],
  // A notification names the row that sends it, as a call or a request does.
  [c=>{const s=c.lessons.find(l=>l.lesson==='txpool').trails.find(t=>t.id==='block').steps.find(s=>s.via?.kind==='notify');s.via.line+=1;},/link evidence/],
  [c=>{const s=c.lessons.find(l=>l.lesson==='blockchain').trails[0].steps[1];s.via.line=290;s.via.match='validate';},/related reading cannot cite/],
  [c=>{c.lessons[0].trails[0].steps[0].via={kind:'related'};},/First primary step/],
  // startup/running reads launch_node in four later parts; reth/payload-validation reads execute_transactions, then
  // validate_block_with_state again.
  [c=>{running(c).steps[1].via={kind:'related'};},/continues the same function/],
  [c=>{running(c).steps[1].via.fn='launch';},/later part of the function/],
  [c=>{running(c).steps[1].via.why='同じ関数です';},/Only a related reading takes a reason/],
  [c=>{const s=c.lessons.find(l=>l.lesson==='reth').trails.find(t=>t.id==='payload-validation').steps.find(s=>s.context==='area:journey-block-after-execute');s.via={kind:'continue',fn:'validate_block_with_state'};},/later part of the function/],
  [c=>{const s=running(c).steps;[s[1],s[2]]=[s[2],s[1]];s[1].via={kind:'continue',fn:'launch_node'};s[2].via={kind:'continue',fn:'launch_node'};},/later part of the function/],
  [c=>{c.lessons.find(l=>l.lesson==='blockchain').trails[0].steps[1].via.why=' ';},/Only a related reading takes a reason/],
  [c=>{c.lessons.find(l=>l.lesson==='rpc').trails[0].steps[0].context='startup:entry';},/existing lesson source/],
 ];
 for(const [mutate,error]of cases){const c=config();mutate(c);assert.throws(()=>validatePrimaryTrails(c,sources()),error);}
});

test('the build refuses excerpts, notes and terms that no longer match the pinned source',()=>{
 const first=Object.keys(inputs.authored.contexts)[0];
 const withLine=Object.keys(inputs.authored.contexts).find(id=>inputs.authored.contexts[id].lines.length);
 const cases=[
  [x=>{x.authored.commit='0'.repeat(40);},/Pinned commit differs/],
  [x=>{x.authored.contexts[first].source.hash='0'.repeat(64);},/Pinned source differs/],
  [x=>{x.authored.contexts[first].source.end+=1;},/Pinned source differs/],
  [x=>{x.authored.contexts[withLine].lines[0].match='text that is not on this row';},/Explained line no longer matches/],
  [x=>{const s=x.authored.contexts[withLine].source;x.authored.contexts[withLine].lines[0].line=s.end+1;},/Explained line no longer matches/],
  [x=>{x.authored.contexts[first].terms.push('no-such-term');},/Unknown term/],
  [x=>{x.authored.contexts[first].title=' ';},/Missing title/],
  [x=>{x.authored.contexts[first].terms.push('lesson:send:99');},/Unknown term/],
  [x=>{x.authored.terms.extra={name:'ハッシュ',meaning:'別の言い方の定義'};},/Term defined twice: ハッシュ/],
  // txpool:pending-basefee repeats with while let only; txpool:subpool-from and txpool:pool-forward both implement a trait.
  [x=>{x.authored.contexts['txpool:pending-basefee'].terms.push('for-loop');},/Term for-loop names code that txpool:pending-basefee does not show/],
  [x=>{x.authored.terms['for-implementation'].example='ここではNetworkManagerがpollを実装します。';},/Term for-implementation says ここでは but is shown on/],
  [x=>{x.authored.terms.block.example='この読解では、その中のトランザクションを順に実行する箇所も確認します。';},/Term block says この読解では but is shown on .*txpool:tree-notify/],
  // A bare line number is a row of the excerpt on screen; one that names another scene is a row of that scene.
  [x=>{x.authored.contexts['txpool:tx-fees'].intro+='（L1700）';},/Line numbers not on screen:\ntxpool txpool:tx-fees intro: L1700 is outside txpool.rs L1794–L1803/],
  [x=>{x.authored.contexts['txpool:update-basefee'].lines[0].explanation+='（次の場面の L300）';},/txpool txpool:update-basefee L335: 次の場面の L300 is outside pending.rs L228–L261/],
  [x=>{x.authored.contexts['txpool:tx-fees'].intro+='（流れ1の2段目の L194・L210）';},/流れ1の2段目の L194・L210 is outside state.rs L192–L205/],
  // The page links every scene name, so a name must name a scene of the lesson, with or without a number.
  [x=>{x.authored.contexts['txpool:tx-fees'].intro+='（流れ9の1段目）';},/txpool txpool:tx-fees intro: 流れ9の1段目 names no scene/],
  [x=>{x.authored.contexts['txpool:canonical-fees'].intro+='（次の場面）';},/txpool txpool:canonical-fees intro: 次の場面 names no scene/],
  // A lesson's points and answer sit in no scene: a number there names the scene it is in.
  [x=>{x.course.lessons.find(l=>l.id==='txpool').paragraphs[1][1]+='（L2252）';},/txpool point 2: L2252 names no scene/],
  [x=>{x.course.lessons.find(l=>l.id==='txpool').paragraphs[1][1]+='（state.rs L199）';},/txpool point 2: state.rs L199 names no scene/],
  [x=>{x.course.lessons.find(l=>l.id==='txpool').paragraphs[2][1]+='（前の場面）';},/txpool point 3: 前の場面 names no scene/],
  [x=>{const l=x.course.lessons.find(l=>l.id==='txpool');l.check[1]+='（流れ1の2段目の L300）';},/txpool answer: 流れ1の2段目の L300 is outside state.rs L192–L205/],
  [x=>{x.authored.contexts['extra:unused']=structuredClone(x.authored.contexts[first]);},/not used by any lesson/],
  [x=>{x.orders.lessons=x.orders.lessons.filter(l=>l.lesson!=='send');},/No primary order for send/],
  [x=>{x.routes.commit='0'.repeat(40);},/Pinned commit differs/],
  [x=>{x.routes.routes[0].rows[0].match='self.validate_everything(';},/Route row no longer matches/],
  [x=>{x.routes.routes[0].rows[0].line+=1;},/Route row no longer matches/],
  [x=>{x.routes.routes[0].rows[0].context='startup:entry';},/Route row outside the lesson reading order/],
  [x=>{x.routes.routes[0].afterTrail='no-such-trail';},/Route placed after unknown trail/],
  [x=>{x.routes.routes[0].rows[0].note=' ';},/Route row needs a role and a note/],
 ];
 for(const [mutate,error]of cases){const x=fresh();mutate(x);assert.throws(()=>buildData(x),error,String(error));}
 // A number that says it is elsewhere in the file, or in another file, sends the reader to the whole file.
 {const x=fresh();x.authored.contexts['txpool:tx-fees'].intro+='（このファイルの L1、maintain.rs L1）';assert.doesNotThrow(()=>buildData(x));}
 // A one-character change in the pinned file is caught by the content hash.
 const ctx=inputs.authored.contexts[first];
 const drifted=p=>{const text=require('node:child_process').execFileSync('git',['-C',root+'/targets/reth','show',inputs.target.commit+':'+p],{encoding:'utf8',maxBuffer:64<<20});if(p!==ctx.source.path)return text;const lines=text.split('\n');lines[ctx.source.start-1]+=' ';return lines.join('\n');};
 assert.throws(()=>buildData(fresh(),drifted),/Pinned source differs/);
});

test('the build refuses figures whose rows, ends, focus or links do not match the lesson',()=>{
 const lesson=x=>x.course.lessons.find(l=>l.id==='txpool'),trail=(x,id)=>x.orders.lessons.find(l=>l.lesson==='txpool').trails.find(t=>t.id===id);
 const edge=(x,f,id)=>x.figures.figures[f].edges.find(e=>e.id===id);
 const cases=[
  [x=>{x.figures.commit='0'.repeat(40);},/Pinned commit differs/],
  [x=>{edge(x,'subpool','e-fee-up').at.match='not on this row';},/Figure row no longer matches/],
  [x=>{edge(x,'subpool','e-fee-up').at.line=99999;},/Figure row no longer matches/],
  [x=>{edge(x,'subpool','e-fee-up').at={context:'txpool:tx-fees',line:1797,match:'Ordering::Greater | Ordering::Equal'};},/not a marked line of txpool/],
  [x=>{edge(x,'subpool','e-fee-up').to='nowhere';},/known ends/],
  [x=>{delete edge(x,'block','e-notify').kind;},/a kind/],
  [x=>{edge(x,'subpool','e-fee-up').kind='call';},/a kind/],
  [x=>{x.figures.figures.subpool.states[1].id='queued';},/unique/],
  [x=>{delete x.figures.figures.subpool.states[0].at;},/source row/],
  [x=>{lesson(x).paragraphs[0][2]='figure:nope';},/Unknown figure in txpool/],
  [x=>{trail(x,'nonce').steps[0].map.focus=['nope'];},/Unknown figure or focus/],
  [x=>{x.figures.figures.extra=structuredClone(x.figures.figures.block);},/Figures not used by any lesson: extra/],
 ];
 for(const [mutate,error]of cases){const x=fresh();mutate(x);assert.throws(()=>buildData(x),error,String(error));}
});
