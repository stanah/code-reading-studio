import{test,after}from'node:test';import assert from'node:assert/strict';import http from'node:http';
import{execFileSync}from'node:child_process';import{mkdtempSync,readFileSync,rmSync}from'node:fs';import{tmpdir}from'node:os';
import{dirname,join}from'node:path';import{fileURLToPath}from'node:url';
import{createServer,builtCommit}from'../server.mjs';
const here=dirname(fileURLToPath(import.meta.url)),reth=join(here,'..','..','targets','reth');
const {server,commit}=await createServer({port:0});
const logDir=mkdtempSync(join(tmpdir(),'crs-fake-claude-')),log=join(logDir,'runs.jsonl');
process.env.CRS_FAKE_LOG=log;
const claude={command:process.execPath,args:[join(here,'fake-claude.mjs')]};
const asking=(await createServer({port:0,claude})).server,noAsk=(await createServer({port:0,claude,ask:false})).server;
after(()=>{for(const s of [server,asking,noAsk])s.close();rmSync(logDir,{recursive:true,force:true});});
const port=server.address().port;
const send=(s,p,{method='GET',headers={},body}={})=>new Promise((ok,no)=>{const port=s.address().port;const r=http.request({host:'127.0.0.1',port,path:p,method,headers:{host:`127.0.0.1:${port}`,...headers}},res=>{let b='';res.on('data',c=>b+=c);res.on('end',()=>ok({status:res.statusCode,headers:res.headers,body:b}));});r.on('error',no);r.end(body);});
const get=(p,{method='GET',host=`127.0.0.1:${port}`}={})=>send(server,p,{method,headers:{host}});
const pinned=path=>execFileSync('git',['-C',reth,'show',`${commit}:${path}`],{encoding:'utf8'});
const runs=()=>{try{return readFileSync(log,'utf8').split('\n').filter(Boolean).map(l=>JSON.parse(l));}catch{return [];}};
const page=s=>({origin:`http://127.0.0.1:${s.address().port}`,'content-type':'application/json'});
const ask=(body,{s=asking,headers=page(s),method='POST'}={})=>send(s,'/api/ask',{method,headers,body:typeof body==='string'?body:JSON.stringify(body)});
const STATE='crates/transaction-pool/src/pool/state.rs',STATE_LINES=pinned(STATE).split('\n').length-1;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

test('serves the built page with a strict content policy',async()=>{
 assert.equal(commit,await builtCommit());
 const r=await get('/');
 assert.equal(r.status,200);assert.match(r.headers['content-type'],/text\/html/);
 assert.match(r.headers['content-security-policy'],/script-src 'self'/);
 assert.match(r.body,/path-data\.js\?v=[0-9a-f]{12}/);
 assert.equal((await get('/path-data.js')).status,200);
 assert.equal((await get('/reth-LICENSE-MIT.txt')).status,200);
});

test('rejects other hosts, methods, paths outside dist and unknown types',async()=>{
 assert.equal((await get('/',{host:'evil.example'})).status,403);
 assert.equal((await get('/',{method:'POST'})).status,405);
 assert.equal((await get('/../reading-target.json')).status,404);
 assert.equal((await get('/%2e%2e/local-app/server.mjs')).status,404);
 assert.equal((await get('/missing.html')).status,404);
 assert.equal((await get('/api/index')).status,404);
});

test('capabilities say which helpers work and at which commit',async()=>{
 const on=await send(asking,'/api/capabilities');
 assert.equal(on.status,200);assert.match(on.headers['content-type'],/application\/json/);
 assert.deepEqual(JSON.parse(on.body),{source:true,ask:true,commit,reason:''});
 const off=JSON.parse((await send(noAsk,'/api/capabilities')).body);
 assert.equal(off.source,true);assert.equal(off.ask,false);assert.equal(off.commit,commit);
 assert.ok(off.reason.length>0);
});

test('source returns a tracked file at the pinned commit and nothing else',async()=>{
 const r=await send(asking,`/api/source?path=${encodeURIComponent(STATE)}`);
 assert.equal(r.status,200);assert.match(r.headers['content-type'],/text\/plain/);
 assert.equal(r.body,pinned(STATE));
 for(const q of ['?path=crates/missing.rs','?path=../local-app/server.mjs','?path=crates/../Cargo.toml','?path=./Cargo.toml',
  `?path=${encodeURIComponent(join(reth,'Cargo.toml'))}`,'?path=/etc/passwd','?path=crates','?path=assets/reth-2.png','?path=','']){
  assert.equal((await send(asking,`/api/source${q}`)).status,404,q);
 }
});

test('ask refuses requests that are not from the page, and Claude never runs for them',async()=>{
 const before=runs().length,ok={path:STATE,start:1,end:3};
 assert.equal((await ask(ok,{method:'GET'})).status,405);
 assert.equal((await ask(ok,{method:'PUT'})).status,405);
 assert.equal((await ask(ok,{headers:{'content-type':'application/json'}})).status,403);
 assert.equal((await ask(ok,{headers:{...page(asking),origin:'http://evil.example'}})).status,403);
 assert.equal((await ask(ok,{headers:{...page(asking),origin:`http://127.0.0.1:${port}`}})).status,403);
 for(const type of [undefined,'text/plain','application/x-www-form-urlencoded','multipart/form-data']){
  const headers={...page(asking)};if(type)headers['content-type']=type;else delete headers['content-type'];
  assert.equal((await ask(ok,{headers})).status,403,type);
 }
 assert.equal(runs().length,before);
});

test('ask refuses bodies, ranges, paths and questions out of bounds, and Claude never runs for them',async()=>{
 const before=runs().length;
 const big=await ask({path:STATE,start:1,end:1,question:'x'.repeat(16*1024)});
 assert.equal(big.status,413);assert.equal(typeof JSON.parse(big.body).error,'string');
 for(const body of ['not json',
  {path:STATE,start:5,end:4},{path:STATE,start:0,end:1},{path:STATE,start:1,end:201},{path:STATE,start:'1',end:'2'},{path:STATE,start:1.5,end:2},
  {path:STATE,start:STATE_LINES,end:STATE_LINES+1},
  {path:'crates/missing.rs',start:1,end:1},{path:'../local-app/server.mjs',start:1,end:1},{path:join(reth,'Cargo.toml'),start:1,end:1},{start:1,end:1},
  {path:STATE,start:1,end:1,question:'x'.repeat(1001)},{path:STATE,start:1,end:1,scene:'x'.repeat(301)}]){
  const r=await ask(body);
  assert.equal(r.status,400,JSON.stringify(body).slice(0,80));assert.equal(typeof JSON.parse(r.body).error,'string');
 }
 assert.equal(runs().length,before);
});

test('asks continue one conversation: the first starts a session, the rest resume it, one at a time',async()=>{
 const before=runs().length;
 const both=await Promise.all([ask({path:STATE,start:1,end:2,question:'一つ目'}),ask({path:STATE,start:3,end:4,question:'二つ目'})]);
 assert.deepEqual(both.map(r=>r.status),[200,200]);
 const [first,second]=runs().slice(before);
 const id=first.args[first.args.indexOf('--session-id')+1];
 assert.match(id,UUID);assert.ok(!first.args.includes('--resume'));
 assert.equal(second.args[second.args.indexOf('--resume')+1],id);assert.ok(!second.args.includes('--session-id'));
 for(const {args} of [first,second]){
  assert.equal(args[args.indexOf('--tools')+1],'Read,Grep,Glob');assert.equal(args[args.indexOf('--permission-mode')+1],'dontAsk');
 }
});

test('an empty question asks the default question about lines the server read from the pinned file',async()=>{
 const before=runs().length,start=15,end=44;
 const r=await ask({path:STATE,start,end,question:'  ',code:'fn page_sent_this() {}',lines:['page sent this too']});
 assert.equal(r.status,200);
 const {answer,...rest}=JSON.parse(r.body);
 assert.deepEqual(rest,{path:STATE,start,end,commit});
 assert.ok(answer.includes(`${STATE} L${start}–L${end}`));
 const [run]=runs().slice(before);
 assert.match(run.prompt,/^質問：この部分は何をしていますか。/m);
 const want=pinned(STATE).split('\n').slice(start-1,end).map((t,i)=>`L${start+i}  ${t}`).join('\n');
 assert.ok(run.prompt.includes(want));assert.ok(run.prompt.includes(commit));
 assert.ok(!run.prompt.includes('page sent this'));assert.ok(!run.prompt.includes('page_sent_this'));
});

test('ask accepts the largest range and question, up to the last line of the file',async()=>{
 assert.equal((await ask({path:STATE,start:1,end:200,question:'x'.repeat(1000),scene:'x'.repeat(300)})).status,200);
 assert.equal((await ask({path:STATE,start:STATE_LINES,end:STATE_LINES})).status,200);
});

test('a failed Claude run answers 502 with an error',async()=>{
 const r=await ask({path:STATE,start:1,end:1,question:'FAKE_FAIL'});
 assert.equal(r.status,502);
 const body=JSON.parse(r.body);assert.equal(typeof body.error,'string');assert.equal(body.answer,undefined);
});

test('with asking turned off, ask answers 503 and Claude never runs',async()=>{
 const before=runs().length;
 const r=await ask({path:STATE,start:1,end:1},{s:noAsk});
 assert.equal(r.status,503);assert.equal(typeof JSON.parse(r.body).error,'string');
 assert.equal((await send(noAsk,`/api/source?path=${encodeURIComponent(STATE)}`)).status,200);
 assert.equal(runs().length,before);
});
