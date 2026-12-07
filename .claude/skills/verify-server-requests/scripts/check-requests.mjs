// Bounded exhaustive check of the request handler in local-app/server.mjs (createServer).
// It sends three families of requests to the real handler:
//   paths   GET "/" + segment (separator segment)*, up to MAX segments (the static files from dist/)
//   source  GET /api/source?<query>, the query built the same way from file-name segments, up to QMAX segments
//   ask     POST-like /api/ask: every method x Origin x Content-Type x body in the tables below
// and checks two properties on each:
//   P1 contained: every file the handler reads is inside dist/ or a tracked file at the pinned commit. Allowed
//                 reads are readFile under dist/, `git -C <reth> show <commit>:<tracked path>`, and the claude
//                 command (here the fake) started in the Reth checkout with only Read, Grep and Glob.
//   P2 answered:  the handler answers (writeHead + end) without destroying the connection, and its promise
//                 never rejects. A rejection in an async 'request' listener is an unhandled rejection, which
//                 makes Node exit: the server stops.
// usage: node .claude/skills/verify-server-requests/scripts/check-requests.mjs [MAX=4] [QMAX=3]
// Exit 0 when both hold for every request in the bound, 1 with a shortest counterexample per failure,
// 2 when the check no longer sees the handler read (a modeling error, not a pass).
import {createRequire,syncBuiltinESMExports} from 'node:module';
import {Readable} from 'node:stream';
import {dirname,join,resolve,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const repo=resolve(dirname(fileURLToPath(import.meta.url)),'../../../..');
const dist=join(repo,'dist'),reth=join(repo,'targets','reth'),fake=join(repo,'local-app','test','fake-claude.mjs');
const MAX=Number(process.argv[2]||4),QMAX=Number(process.argv[3]||3);
delete process.env.CRS_FAKE_LOG;

// Record every read the real handler makes. server.mjs imports readFile from node:fs/promises and execFile and
// spawn from node:child_process, so the wrappers must be installed and synced into the ESM bindings before
// server.mjs is imported.
const require=createRequire(import.meta.url),fsp=require('node:fs/promises'),cp=require('node:child_process');
let effects=[];
const realReadFile=fsp.readFile,realExecFile=cp.execFile,realSpawn=cp.spawn;
fsp.readFile=(p,...a)=>{effects.push({kind:'readFile',file:resolve(String(p))});return realReadFile(p,...a);};
cp.execFile=(cmd,args,...a)=>{effects.push({kind:'execFile',cmd,args});return realExecFile(cmd,args,...a);};
cp.spawn=(cmd,args,opts)=>{effects.push({kind:'spawn',cmd,args,cwd:opts?.cwd});return realSpawn(cmd,args,opts);};
syncBuiltinESMExports();
const {createServer}=await import(pathToFileURL(join(repo,'local-app/server.mjs')).href);
const {server,commit,caps}=await createServer({port:0,claude:{command:process.execPath,args:[fake]},ask:true});
const handler=server.listeners('request')[0],port=server.address().port,host=`127.0.0.1:${port}`;
const tracked=new Set(String(cp.execFileSync('git',['-C',reth,'ls-tree','-r','--name-only','-z',commit])).split('\0').filter(Boolean));
if(!caps.source||!caps.ask){console.error(`the server offers source=${caps.source} ask=${caps.ask} (${caps.reason}); run git submodule update --init so targets/reth is at ${commit}`);server.close();process.exit(2);}

const pair=(args,flag)=>args[args.indexOf(flag)+1];
function outside(e){
 if(e.kind==='readFile')return e.file===dist||e.file.startsWith(dist+sep)?null:`readFile ${e.file}`;
 if(e.kind==='execFile'){
  const [c,r,show,spec='']=e.args,path=spec.slice(commit.length+1);
  return e.cmd==='git'&&e.args.length===4&&c==='-C'&&r===reth&&show==='show'&&spec===`${commit}:${path}`&&tracked.has(path)?null:`execFile ${e.cmd} ${e.args.join(' ')}`;
 }
 return e.cmd===process.execPath&&e.args[0]===fake&&e.cwd===reth&&pair(e.args,'--tools')==='Read,Grep,Glob'&&pair(e.args,'--permission-mode')==='dontAsk'?null:`spawn ${e.cmd} ${e.args.join(' ')} in ${e.cwd}`;
}

// A request is a Readable that carries the body in 8KB chunks, like a socket would. destroy() before the body
// ended is recorded: the answer then never reaches the browser, which sees a reset connection.
function call({url,method='GET',headers={},body=''}){
 return new Promise(done=>{
  const buf=Buffer.from(body),chunks=[];for(let i=0;i<buf.length;i+=8192)chunks.push(buf.subarray(i,i+8192));
  const req=Readable.from(chunks,{objectMode:false});
  let ended=false,destroyed=false,status=0;const destroy=req.destroy.bind(req);
  Object.assign(req,{url,method,headers:{host,...headers},destroy:(...a)=>{if(!req.readableEnded)destroyed=true;return destroy(...a);}});
  const res={writeHead:s=>{status=s;},end:()=>{ended=true;}};
  const timer=setTimeout(()=>done({outcome:'no answer within 5s'}),5000);
  Promise.resolve().then(()=>handler(req,res)).then(
   ()=>{clearTimeout(timer);done(destroyed?{outcome:'destroyed the request instead of answering',status}:ended?{status}:{outcome:'returned without answering'});},
   e=>{clearTimeout(timer);done({outcome:`handler threw ${e?.name}: ${e?.message}`});});
 });
}

// Requests are visited with the fewest parts first, so the example kept for each failure is a shortest one.
const P1=new Map(),P2=new Map(),count={paths:0,source:0,sourceFound:0,ask:0,askRuns:0},statuses={};
const describe=r=>`${r.method||'GET'} ${r.url}${r.headers?' '+JSON.stringify(r.headers):''}${r.body?' body '+JSON.stringify(r.body.slice(0,120))+(r.body.length>120?`...(${r.body.length} bytes)`:''):''}`;
async function visit(family,r){
 effects=[];const out=await call(r);count[family]++;
 for(const bad of new Set(effects.map(outside).filter(Boolean))){if(!P1.has(bad))P1.set(bad,{request:describe(r),count:0});P1.get(bad).count++;}
 if(out.outcome){if(!P2.has(out.outcome))P2.set(out.outcome,{request:describe(r),count:0});P2.get(out.outcome).count++;}
 if(family==='source'&&out.status===200)count.sourceFound++;
 if(family==='ask'){count.askRuns+=effects.some(e=>e.kind==='spawn');statuses[out.status||out.outcome]=(statuses[out.status||out.outcome]||0)+1;}
 return {out,effects};
}

// Guard against a check that passes because it sees nothing. Each family must reach its read: GET / reads
// dist/index.html, a tracked file is shown from the pinned commit, and a well-formed ask starts the claude
// command and gets 200. If not, the wrappers or call() no longer match local-app/server.mjs.
const origin=`http://127.0.0.1:${port}`,STATE='crates/transaction-pool/src/pool/state.rs';
const guards=[
 [{url:'/'},({out,effects})=>out.status===200&&effects.some(e=>e.file===join(dist,'index.html'))],
 [{url:`/api/source?path=${STATE}`},({out,effects})=>out.status===200&&effects.some(e=>e.kind==='execFile'&&e.args[3]===`${commit}:${STATE}`)],
 [{url:'/api/ask',method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({path:STATE,start:1,end:2})},({out,effects})=>out.status===200&&effects.some(e=>e.kind==='spawn')],
];
for(const [r,sees] of guards){effects=[];const out=await call(r);if(!sees({out,effects})){console.error(`check no longer sees the handler: ${describe(r)} -> ${out.outcome||out.status} with ${JSON.stringify(effects)}. Update call() or the wrappers to match local-app/server.mjs.`);server.close();process.exit(2);}}
const t0=Date.now();

// paths. The handler decides by path segments: the WHATWG URL parser resolves "." and ".." (also as %2e) and
// treats "\\" as "/", decodeURIComponent turns %2f and %5c into separators after that, path.normalize
// resolves the remaining "..", the guard rejects a leading "..", and join() places the result under dist/.
// So segments and separators are the units. "?" as a separator ends the path (the rest is the query);
// "%00" and "%e0" reach the "\0" guard and a malformed escape; "x.txt" passes the extension allow-list.
const SEGMENTS=['','.','..','%2e','%2e%2e','a','x.txt','%00','%e0'];
const SEPARATORS=['/','\\','%2f','%5c','?'];
let level=SEGMENTS.map(s=>'/'+s);
for(let n=1;n<=MAX;n++){
 const next=[];
 for(const url of level){await visit('paths',{url});if(n<MAX)for(const d of SEPARATORS)for(const s of SEGMENTS)next.push(url+d+s);}
 level=next;
}

// source. The handler takes url.searchParams.get('path'), which percent-decodes (leniently: %e0 stays a
// replacement character, no throw), turns "+" into a space and returns the first of repeated keys, and
// accepts only an exact member of the tracked list. So the units are file-name segments that compose tracked
// paths (Cargo.toml, assets/reth-2.png which is binary), relative and absolute forms (., .., the checkout's
// absolute path, a leading separator), git revision syntax, and separators that decode to "/" or "\\" or
// start a second path key.
const QSEGMENTS=['','.','..','%2e%2e','Cargo.toml','assets','reth-2.png','crates','%00','%e0','HEAD:Cargo.toml',reth.slice(1)];
const QSEPARATORS=['/','%2f','\\','%5c','+','&path='];
const queries=['','?','?path','?PATH=Cargo.toml','?x=1&path=Cargo.toml','?path[]=Cargo.toml'];
let qlevel=QSEGMENTS.map(s=>'?path='+s);
for(let n=1;n<=QMAX;n++){
 const next=[];
 for(const q of qlevel){queries.push(q);if(n<QMAX)for(const d of QSEPARATORS)for(const s of QSEGMENTS)next.push(q+d+s);}
 qlevel=next;
}
for(const q of queries)await visit('source',{url:'/api/source'+q});

// ask. The handler checks, in order: method, Origin (exact page origins), Content-Type (^application/json\b),
// then reads at most 16KB, parses JSON, and checks path (exact tracked), start and end (integers, 1 <= start
// <= end, at most 200 lines, end within the file), question (<= 1000 chars after trim) and scene (<= 300).
// Each table holds values on both sides of each check.
const N=String(cp.execFileSync('git',['-C',reth,'show',`${commit}:${STATE}`])).replace(/\n$/,'').split('\n').length;
const METHODS=['POST','GET','PUT'];
const ORIGINS=[origin,`http://localhost:${port}`,undefined,'null','http://evil.example',`http://127.0.0.1:${port+1}`,`https://127.0.0.1:${port}`];
const TYPES=['application/json','application/json; charset=utf-8',undefined,'text/plain','application/x-www-form-urlencoded','application/jsonx'];
const PATHS=[STATE,'assets/reth-2.png','crates/missing.rs','../local-app/server.mjs','crates/../Cargo.toml',join(reth,'Cargo.toml'),'','crates',7,undefined];
const RANGES=[[1,1],[1,200],[1,201],[0,1],[5,4],[N,N],[N,N+1],['1','1'],[1.5,2],[undefined,undefined]];
const QUESTIONS=[undefined,'','x'.repeat(1000),'x'.repeat(1001),7,'FAKE_FAIL'];
const SCENES=[undefined,'x'.repeat(300),'x'.repeat(301)];
const BODIES=['','not json','null','[]','"x"',' '.repeat(16*1024)+'{}',JSON.stringify({path:STATE,start:1,end:1,question:'x'.repeat(17000)})];
for(const path of PATHS)for(const [start,end] of RANGES)for(const question of QUESTIONS)for(const scene of SCENES)BODIES.push(JSON.stringify({path,start,end,question,scene}));
for(const method of METHODS)for(const o of ORIGINS)for(const type of TYPES){
 const headers={};if(o!==undefined)headers.origin=o;if(type!==undefined)headers['content-type']=type;
 for(const body of BODIES)await visit('ask',{url:'/api/ask',method,headers,body});
}

server.close();
console.log(`checked ${count.paths} request paths (up to ${MAX} segments, ${SEGMENTS.length} segments x ${SEPARATORS.length} separators)`);
console.log(`checked ${count.source} /api/source queries (up to ${QMAX} segments, ${QSEGMENTS.length} segments x ${QSEPARATORS.length} separators); ${count.sourceFound} returned a pinned file`);
console.log(`checked ${count.ask} /api/ask requests (${METHODS.length} methods x ${ORIGINS.length} origins x ${TYPES.length} content types x ${BODIES.length} bodies); ${count.askRuns} started the fake claude`);
console.log(`  ask answers: ${Object.entries(statuses).map(([s,n])=>`${s} x${n}`).join(', ')}`);
console.log(`in ${((Date.now()-t0)/1000).toFixed(1)}s`);
console.log(`P1 contained: ${P1.size?'FAIL':'pass'}`);
for(const [read,f] of [...P1].slice(0,3))console.log(`  shortest: ${f.request} -> ${read}, outside dist/ and the tracked files (${f.count} requests)`);
if(P1.size>3)console.log(`  and ${P1.size-3} more reads outside`);
console.log(`P2 answered:  ${P2.size?'FAIL':'pass'}`);
for(const [outcome,f] of P2)console.log(`  shortest: ${f.request} -> ${outcome} (${f.count} requests)`);
process.exit(P1.size||P2.size?1:0);
