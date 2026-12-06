// Bounded exhaustive check of the request handler in local-app/server.mjs (createServer).
// It sends every request path "/" + segment (separator segment)*, with up to MAX segments, to the real
// handler and checks two properties on each:
//   P1 contained: every file the handler asks readFile for is inside dist/.
//   P2 answered:  the handler answers (writeHead + end) and its promise never rejects. A rejection in an
//                 async 'request' listener is an unhandled rejection, which makes Node exit: the server stops.
// usage: node .claude/skills/verify-server-requests/scripts/check-requests.mjs [MAX=4]
// Exit 0 when both hold for every path in the bound, 1 with a shortest counterexample per failure otherwise.
import {createRequire,syncBuiltinESMExports} from 'node:module';
import {dirname,join,resolve,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const repo=resolve(dirname(fileURLToPath(import.meta.url)),'../../../..');
const dist=join(repo,'dist');
const MAX=Number(process.argv[2]||4);

// Record every path the real handler reads. server.mjs imports readFile from node:fs/promises, so the
// wrapper must be installed and synced into the ESM binding before server.mjs is imported.
const fsp=createRequire(import.meta.url)('node:fs/promises');
const realReadFile=fsp.readFile;let reads=[];
fsp.readFile=(p,...a)=>{reads.push(resolve(String(p)));return realReadFile(p,...a);};
syncBuiltinESMExports();
const {createServer}=await import(pathToFileURL(join(repo,'local-app/server.mjs')).href);
const {server}=await createServer({port:0});
const handler=server.listeners('request')[0],host=`127.0.0.1:${server.address().port}`;

// The handler decides by path segments: the WHATWG URL parser resolves "." and ".." (also as %2e) and
// treats "\\" as "/", decodeURIComponent turns %2f and %5c into separators after that, path.normalize
// resolves the remaining "..", the guard rejects a leading "..", and join() places the result under dist/.
// So segments and separators are the units. "?" as a separator ends the path (the rest is the query);
// "%00" and "%e0" reach the "\0" guard and a malformed escape; "x.txt" passes the extension allow-list.
const SEGMENTS=['','.','..','%2e','%2e%2e','a','x.txt','%00','%e0'];
const SEPARATORS=['/','\\','%2f','%5c','?'];

function call(url){
 return new Promise(done=>{
  let ended=false;
  const res={writeHead:()=>{},end:()=>{ended=true;}};
  const timer=setTimeout(()=>done({outcome:'no answer within 2s'}),2000);
  Promise.resolve().then(()=>handler({url,method:'GET',headers:{host}},res)).then(
   ()=>{clearTimeout(timer);done(ended?{}:{outcome:'returned without answering'});},
   e=>{clearTimeout(timer);done({outcome:`handler threw ${e?.name}: ${e?.message}`});});
 });
}

// Paths are visited with the fewest segments first, so the example kept for each failure is a shortest one.
const P1=new Map(),P2=new Map();let checked=0;
const t0=Date.now();
async function visit(path){
 reads=[];const r=await call(path);checked++;
 const outside=reads.find(p=>p!==dist&&!p.startsWith(dist+sep));
 if(outside){if(!P1.has(outside))P1.set(outside,{request:path,count:0});P1.get(outside).count++;}
 if(r.outcome){if(!P2.has(r.outcome))P2.set(r.outcome,{request:path,count:0});P2.get(r.outcome).count++;}
}
// Guard against a check that passes because it sees nothing: GET / must be answered by reading dist/index.html.
// If not, the handler no longer reads through fs/promises readFile, or the mock request lacks something it
// now uses; that is a modeling error, not a pass.
reads=[];const home=await call('/');
if(home.outcome||!reads.includes(join(dist,'index.html'))){console.error(`check no longer sees the handler: GET / -> ${home.outcome||'reads '+JSON.stringify(reads)}. Update call() or the readFile wrapper to match local-app/server.mjs.`);server.close();process.exit(2);}
let level=SEGMENTS.map(s=>'/'+s);
for(let n=1;n<=MAX;n++){
 const next=[];
 for(const path of level){await visit(path);if(n<MAX)for(const d of SEPARATORS)for(const s of SEGMENTS)next.push(path+d+s);}
 level=next;
}
server.close();
console.log(`checked ${checked} request paths (up to ${MAX} segments, ${SEGMENTS.length} segments x ${SEPARATORS.length} separators) in ${((Date.now()-t0)/1000).toFixed(1)}s`);
console.log(`P1 contained: ${P1.size?'FAIL':'pass'}`);
for(const [file,f] of [...P1].slice(0,3))console.log(`  shortest: GET ${f.request} -> readFile ${file}, outside dist/ (${f.count} paths read this file)`);
if(P1.size>3)console.log(`  and ${P1.size-3} more files outside dist/`);
console.log(`P2 answered:  ${P2.size?'FAIL':'pass'}`);
for(const [outcome,f] of P2)console.log(`  shortest: GET ${f.request} -> ${outcome}; a running server exits on this request (${f.count} paths)`);
process.exit(P1.size||P2.size?1:0);
