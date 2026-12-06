// Serves the built single-path reader (dist/) on 127.0.0.1, plus two local-only helpers for a study
// group that reads the code together:
//   GET  /api/capabilities      which helpers work on this machine
//   GET  /api/source?path=...   one file of Reth at the pinned commit (tracked files only, via git show)
//   POST /api/ask               ask Claude Code about selected lines; Claude gets read-only tools
//                               (Read, Grep, Glob) in the Reth checkout and one conversation per server run
// The static build (dist/ alone) has neither helper; the page asks /api/capabilities and hides them.
// usage: node local-app/server.mjs [targets/reth] [commit]
//   The optional arguments are checked against the built data so an old command line that names a
//   different commit fails instead of silently showing another version.
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {execFile,spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {dirname,join,normalize,extname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const here=dirname(fileURLToPath(import.meta.url)),dist=join(here,'..','dist');
const TYPES={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.txt':'text/plain; charset=utf-8'};
const MAX_SOURCE=2*1024*1024,MAX_BODY=16*1024,MAX_LINES=200,MAX_QUESTION=1000,MAX_SCENE=300,ASK_TIMEOUT=180000;

export async function builtCommit(){
 const data=await readFile(join(dist,'path-data.js'),'utf8');
 const m=data.match(/"commit":"([0-9a-f]{40})"/);if(!m)throw Error('dist/path-data.js has no pinned commit; run node scripts/build-path.cjs');
 return m[1];
}

const git=(repo,args,max=MAX_SOURCE)=>new Promise((ok,no)=>execFile('git',['-C',repo,...args],{maxBuffer:max,encoding:'buffer'},(e,out)=>e?no(e):ok(out)));

// The prompt is built here from the pinned file, not from text the page sends: the page names a file and
// a line range, and the server reads those lines itself.
export function askPrompt({commit,path,start,end,lines,question,scene}){
 const code=lines.map((t,i)=>`L${start+i}  ${t}`).join('\n');
 return [
  '勉強会で Reth のコードを複数人で読んでいます。目的は、Ethereum の仕組みを Reth のコードで理解することです。',
  `作業ディレクトリは Reth の固定コミット ${commit} のチェックアウトです。Read・Grep・Glob で原文を読めます。`,
  scene?`画面の場面：${scene}`:'',
  `選択された範囲：${path} L${start}–L${end}`,
  '```rust',code,'```',
  `質問：${question||'この部分は何をしていますか。Ethereum の仕組みのどこに当たりますか。'}`,
  '答え方：',
  '- 日本語で、画面共有で読める短さにする（目安 10 行以内）。',
  '- 画面には文字のまま表示されるので、Markdown の記法（**、`、# など）を使わない。箇条は「・」で始める。',
  '- 主張ごとに根拠のファイルと行を「path L123」の形で示す。必要なら呼び出し先を読んでから答える。',
  '- 読んでいない行について述べるときは「推測」と書く。',
  '- その場で処理が進む呼び出しと、チャネルなどを通した依頼・返答（非同期）を区別する。',
 ].filter(Boolean).join('\n');
}

export async function createServer({port=4317,host='127.0.0.1',repo=join(here,'..','targets','reth'),claude={command:process.env.CRS_CLAUDE||'claude',args:[]},ask=process.env.CRS_ASK!=='0'}={}){
 const commit=await builtCommit();
 repo=resolve(repo);
 // Helpers are decided once at start. Source needs the pinned commit in the checkout; ask also needs the
 // working tree to be that commit (Claude reads the files on disk) and a claude command that runs.
 const caps={source:false,ask:false,commit,reason:''};
 let tracked=new Set();
 try{
  tracked=new Set(String(await git(repo,['ls-tree','-r','--name-only','-z',commit],64*1024*1024)).split('\0').filter(Boolean));
  caps.source=tracked.size>0;
 }catch{caps.reason=`${repo} にコミット ${commit} がありません（git submodule update --init）`;}
 if(caps.source&&ask){
  const head=String(await git(repo,['rev-parse','HEAD']).catch(()=>'')).trim();
  const dirty=String(await git(repo,['status','--porcelain','--untracked-files=no']).catch(()=>'x')).trim();
  const runs=await new Promise(ok=>execFile(claude.command,[...claude.args,'--version'],{timeout:20000},e=>ok(!e)));
  if(head!==commit||dirty)caps.reason=`${repo} の作業ツリーが固定コミットと一致しないため、質問は使えません`;
  else if(!runs)caps.reason=`${claude.command} を実行できないため、質問は使えません`;
  else caps.ask=true;
 }else if(caps.source)caps.reason='質問は CRS_ASK=0 で止めています';

 const sessionId=randomUUID();let asked=0,queue=Promise.resolve();
 const runClaude=prompt=>new Promise(ok=>{
  const args=[...claude.args,'-p','--output-format','json','--tools','Read,Grep,Glob','--allowedTools','Read,Grep,Glob','--permission-mode','dontAsk',asked?'--resume':'--session-id',sessionId];
  const child=spawn(claude.command,args,{cwd:repo,stdio:['pipe','pipe','pipe']});
  let out='',err='';const timer=setTimeout(()=>child.kill('SIGTERM'),ASK_TIMEOUT);
  child.stdout.on('data',c=>out+=c);child.stderr.on('data',c=>err+=c);
  child.on('error',e=>{clearTimeout(timer);ok({error:`claude を起動できません: ${e.message}`});});
  child.on('close',code=>{
   clearTimeout(timer);
   try{const j=JSON.parse(out);if(j.is_error||typeof j.result!=='string')return ok({error:`回答を得られませんでした（${j.subtype||'error'}）`});asked++;ok({answer:j.result});}
   catch{ok({error:code===null?'時間内に回答がありませんでした':`回答を読めませんでした（終了コード ${code}）${err?': '+err.slice(0,200):''}`});}
  });
  child.stdin.end(prompt);
 });
 // An oversized body is read to its end and dropped, so the page gets a 413 instead of a reset connection.
 const readBody=req=>new Promise((ok,no)=>{let size=0,chunks=[];req.on('data',c=>{size+=c.length;if(size<=MAX_BODY)chunks.push(c);});req.on('end',()=>ok(size>MAX_BODY?null:Buffer.concat(chunks).toString('utf8')));req.on('error',no);});
 const sourceLines=async path=>{const buf=await git(repo,['show',`${commit}:${path}`]);if(buf.includes(0))throw Error('binary');const lines=buf.toString('utf8').split('\n');if(lines.at(-1)==='')lines.pop();return lines;};

 const server=http.createServer(async(req,res)=>{
  const send=(status,body,type='text/plain; charset=utf-8')=>{if(res.headersSent)return;res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; style-src 'self'; script-src 'self'; img-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"});res.end(body);};
  const json=(status,obj)=>send(status,JSON.stringify(obj),'application/json; charset=utf-8');
  try{
   const p=server.address().port,origins=[`http://127.0.0.1:${p}`,`http://localhost:${p}`];
   if(![`127.0.0.1:${p}`,`localhost:${p}`].includes(req.headers.host))return send(403,'Host rejected');
   let url;try{url=new URL(req.url,'http://127.0.0.1');}catch{return send(400,'Bad request');}
   if(url.pathname==='/api/ask'){
    if(req.method!=='POST')return send(405,'Method not allowed');
    // Only this page may ask: a same-origin fetch with a JSON body. Another site's form or fetch either
    // sends a different Origin or needs a CORS preflight, which this server never grants.
    if(!origins.includes(req.headers.origin)||!/^application\/json\b/.test(req.headers['content-type']||''))return send(403,'Origin rejected');
    if(!caps.ask)return json(503,{error:caps.reason||'質問は使えません'});
    let text;try{text=await readBody(req);}catch{return json(400,{error:'要求を読めません'});}
    if(text===null)return json(413,{error:'要求が大きすぎます（16KB まで）'});
    let body;try{body=JSON.parse(text);}catch{return json(400,{error:'要求を読めません'});}
    const {path,start,end}=body||{},question=typeof body?.question==='string'?body.question.trim():'',scene=typeof body?.scene==='string'?body.scene.trim():'';
    if(!tracked.has(path)||!Number.isInteger(start)||!Number.isInteger(end)||start<1||end<start||end-start>=MAX_LINES||question.length>MAX_QUESTION||scene.length>MAX_SCENE)return json(400,{error:'範囲または質問が正しくありません'});
    let all;try{all=await sourceLines(path);}catch{return json(400,{error:'このファイルは読めません'});}
    if(end>all.length)return json(400,{error:'範囲がファイルの外です'});
    const prompt=askPrompt({commit,path,start,end,lines:all.slice(start-1,end),question,scene});
    const result=await(queue=queue.then(()=>runClaude(prompt)));
    return json(result.error?502:200,{...result,path,start,end,commit});
   }
   if(req.method!=='GET'&&req.method!=='HEAD')return send(405,'Method not allowed');
   if(url.pathname==='/api/capabilities')return json(200,caps);
   if(url.pathname==='/api/source'){
    const path=url.searchParams.get('path');
    if(!caps.source||!tracked.has(path))return send(404,'Not found');
    try{const buf=await git(repo,['show',`${commit}:${path}`]);if(buf.includes(0))return send(404,'Not found');return send(200,buf);}catch{return send(404,'Not found');}
   }
   let decoded;try{decoded=decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname);}catch{return send(400,'Bad request');}
   const rel=normalize(decoded).replace(/^[/\\]+/,'');
   if(rel.startsWith('..')||rel.includes('\0')||!TYPES[extname(rel)])return send(404,'Not found');
   try{send(200,await readFile(join(dist,rel)),TYPES[extname(rel)]);}catch{send(404,'Not found');}
  }catch{send(500,'Server error');}
 });
 await new Promise(r=>server.listen(port,host,r));
 return {server,commit,caps};
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
 const [,,repoArg,wanted]=process.argv;
 const built=await builtCommit();
 if(wanted&&wanted!==built){console.error(`dist/ is built for ${built}, not ${wanted}. Run: node scripts/build-path.cjs`);process.exit(1);}
 const {server,caps}=await createServer({port:Number(process.env.PORT||4317),...(repoArg?{repo:repoArg}:{})});
 console.log(`Code Reading Studio: http://127.0.0.1:${server.address().port}/\nReth ${built}\nコードを開く: ${caps.source?'使える':'使えない'}  Claude に聞く: ${caps.ask?'使える':'使えない'}${caps.reason?'（'+caps.reason+'）':''}`);
}
