import{test}from'node:test';import assert from'node:assert/strict';import fs from'node:fs';import vm from'node:vm';import path from'node:path';import{createRequire}from'node:module';import{fileURLToPath}from'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..'),require=createRequire(import.meta.url);
const {validatePrimaryTrails}=require(root+'/scripts/reading-primary-trails.cjs');
const config=()=>JSON.parse(fs.readFileSync(root+'/ui/lesson-primary-trails.json','utf8'));
const load=dir=>{const c={window:{}};vm.runInNewContext(fs.readFileSync(root+'/'+dir+'/reading-help-data.js','utf8'),c);return c.window.READING_HELP_DATA;};
const data=load('dist');
const sources=()=>({commit:data.commit,lessonLinks:data.lessonLinks,contexts:data.contexts});
const help=(()=>{const ctx={URLSearchParams,READING_HELP_DATA:data,LearningStudio:{preferences:()=>({chain:'new',code:'first'}),codeExperience:()=>'first'}};ctx.globalThis=ctx;vm.runInNewContext(fs.readFileSync(root+'/ui/reading-help.js','utf8'),ctx);return ctx.ReadingHelp;})();
const row=(id,line)=>{const s=data.contexts[id].source;return s.code.split('\n')[line-s.start];};

test('every lesson has one primary order whose landmarks and typed links quote pinned rows',()=>{
 const checked=validatePrimaryTrails(config(),sources());
 assert.deepEqual(Array.from(checked,p=>p.lesson).sort(),Array.from(data.lessonLinks,l=>l.lesson).sort());
 assert.deepEqual(JSON.parse(JSON.stringify(data.primaryTrails)),JSON.parse(JSON.stringify(checked)));
 assert.deepEqual(JSON.parse(JSON.stringify(load('local-app/public').primaryTrails)),JSON.parse(JSON.stringify(checked)));
 for(const p of checked)for(const t of p.trails)t.steps.forEach((s,i)=>{
  for(const m of s.landmarks)assert.ok(row(s.context,m.line).includes(m.match),p.lesson+'/'+t.id+':'+s.context+':'+m.line);
  if(i&&s.via.kind!=='related')assert.ok(row(s.via.from??t.steps[i-1].context,s.via.line).includes(s.via.match));
 });
});

test('primary order validation rejects drift, untyped links, fake call lines and foreign sources',()=>{
 const cases=[
  [c=>{c.commit='0'.repeat(40);},/pinned commit/],
  [c=>{c.lessons.pop();},/Every lesson/],
  [c=>{c.lessons[0].trails[0].steps[0].landmarks[0].line+=1;},/landmark differs/],
  [c=>{c.lessons[0].trails[0].steps[0].landmarks[0].role='because';},/landmark differs/],
  [c=>{const s=c.lessons.find(l=>l.lesson==='rpc').trails[0].steps[1];s.via.match='not in the caller row';},/link evidence/],
  [c=>{const s=c.lessons.find(l=>l.lesson==='rpc').trails[0].steps[1];s.via.from='area:rpc-balance-read';},/link evidence/],
  [c=>{const s=c.lessons.find(l=>l.lesson==='rpc').trails[0].steps[1];delete s.via;},/typed link/],
  [c=>{const s=c.lessons.find(l=>l.lesson==='blockchain').trails[0].steps[1];s.via.line=290;s.via.match='validate';},/related reading cannot cite/],
  [c=>{c.lessons[0].trails[0].steps[0].via={kind:'related'};},/First primary step/],
  [c=>{c.lessons.find(l=>l.lesson==='rpc').trails[0].steps[0].context='startup:entry';},/existing lesson source/],
 ];
 for(const [mutate,error]of cases){const c=config();mutate(c);assert.throws(()=>validatePrimaryTrails(c,sources()),error);}
});

test('lesson pages show the primary order with every landmark targeting a source rendered on the same page',()=>{
 for(const p of data.primaryTrails){
  const html=help.lessonBridge(p.lesson,true);
  assert.equal(html.split('data-reading-primary="'+p.lesson+'"').length,2,p.lesson);
  const hosts=new Set([...html.matchAll(/data-reading-help="([^"]+)"/g)].map(m=>m[1]));
  const buttons=[...html.matchAll(/data-reading-landmark="([^"]+)" data-reading-target-line="(\d+)" data-landmark-role=/g)].map(m=>[m[1],Number(m[2])]);
  const expected=p.trails.flatMap(t=>t.steps.flatMap(s=>s.landmarks.map(m=>[s.context,m.line])));
  assert.deepEqual(buttons,JSON.parse(JSON.stringify(expected)),p.lesson);
  for(const [id]of buttons)assert.ok(hosts.has(id),p.lesson+':'+id);
  const vias=p.trails.flatMap(t=>t.steps.filter(s=>s.via));
  assert.equal((html.match(/data-reading-via="/g)||[]).length,vias.length,p.lesson);
  assert.equal((html.match(/data-reading-via="related"/g)||[]).length,vias.filter(v=>v.via.kind==='related').length,p.lesson);
 }
});

test('journey and generic source pages do not borrow a lesson primary order',()=>{
 for(const j of data.journeyLinks)assert.doesNotMatch(help.journeyBridge?help.journeyBridge(j.id,true):'',/data-reading-primary/,j.id);
 for(const id of Object.keys(data.contexts))assert.doesNotMatch(help.contextBridge(id,true),/data-reading-primary/,id);
});
