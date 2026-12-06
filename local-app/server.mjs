// Serves the built single-path reader (dist/) on 127.0.0.1. It has no API and stores nothing:
// the page and its pinned source excerpts are all in dist/, built by scripts/build-path.cjs.
// usage: node local-app/server.mjs [targets/reth] [commit]
//   The optional arguments are checked against the built data so an old command line that names a
//   different commit fails instead of silently showing another version.
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {dirname,join,normalize,extname} from 'node:path';
import {fileURLToPath} from 'node:url';

const here=dirname(fileURLToPath(import.meta.url)),dist=join(here,'..','dist');
const TYPES={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.txt':'text/plain; charset=utf-8'};

export async function builtCommit(){
 const data=await readFile(join(dist,'path-data.js'),'utf8');
 const m=data.match(/"commit":"([0-9a-f]{40})"/);if(!m)throw Error('dist/path-data.js has no pinned commit; run node scripts/build-path.cjs');
 return m[1];
}

export async function createServer({port=4317,host='127.0.0.1'}={}){
 const commit=await builtCommit();
 const server=http.createServer(async(req,res)=>{
  const send=(status,body,type='text/plain; charset=utf-8')=>{res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; style-src 'self'; script-src 'self'; img-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"});res.end(body);};
  const p=server.address().port;
  if(![`127.0.0.1:${p}`,`localhost:${p}`].includes(req.headers.host))return send(403,'Host rejected');
  if(req.method!=='GET'&&req.method!=='HEAD')return send(405,'Method not allowed');
  const url=new URL(req.url,'http://127.0.0.1');
  const rel=normalize(decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname)).replace(/^[/\\]+/,'');
  if(rel.startsWith('..')||rel.includes('\0')||!TYPES[extname(rel)])return send(404,'Not found');
  try{send(200,await readFile(join(dist,rel)),TYPES[extname(rel)]);}catch{send(404,'Not found');}
 });
 await new Promise(r=>server.listen(port,host,r));
 return {server,commit};
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
 const [,,,wanted]=process.argv;
 const built=await builtCommit();
 if(wanted&&wanted!==built){console.error(`dist/ is built for ${built}, not ${wanted}. Run: node scripts/build-path.cjs`);process.exit(1);}
 const {server}=await createServer({port:Number(process.env.PORT||4317)});
 console.log(`Code Reading Studio: http://127.0.0.1:${server.address().port}/\nReth ${built}`);
}
