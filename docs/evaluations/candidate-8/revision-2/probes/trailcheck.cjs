// Build source-backed hints from the same pinned Git objects as the reading guides.
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto');
const {buildRouteRegistry}=require('/home/user/code-reading-studio/scripts/reading-route-registry.cjs');
const {deriveRustTopics,deriveLegacyDetails,productionFiles,discoverConsumerSites,readReviewInputs,verifyConsumerInventory}=require('/home/user/code-reading-studio/scripts/reading-consumer-inventory.cjs');
const root='/home/user/code-reading-studio';const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const target=JSON.parse(read('reading-target.json')),authored=JSON.parse(read('ui/reading-help-content.json')),guide=JSON.parse(read('local-app/startup-guide.json')),ctx={window:{}};
vm.runInNewContext(read('dist/reth-data.js'),ctx);
const areaSources=JSON.parse(read('ui/area-source-excerpts.json'));const contexts={};
for(const [id,hints] of Object.entries(authored.contexts)){
 const [kind,key]=id.split(':');const item=kind==='tx'?([...ctx.window.RETH_PACK.steps,...ctx.window.RETH_PACK.details].find(s=>s.id===key)||areaSources[key]):kind==='area'?areaSources[key]:guide.steps.find(s=>s.id===key);
 if(!item)throw Error('Unknown hint context '+id);
 const source=item.source||item;
 const full=cp.execFileSync('git',['-C',path.join(root,'targets/reth'),'show',target.commit+':'+source.path],{encoding:'utf8'});
 const code=full.split('\n').slice(source.start-1,source.end).join('\n');
 const hash=crypto.createHash('sha256').update(code).digest('hex');if(hash!==(source.contentHash||source.hash))throw Error('Source hash differs: '+id);
 for(const hint of hints.lines){if(hint.line<source.start||hint.line>source.end||!full.split('\n')[hint.line-1].includes(hint.match))throw Error('Hint no longer matches source: '+id+' L'+hint.line);}
 for(const term of hints.terms)if(!authored.terms[term])throw Error('Unknown term '+term);
 for(const [line,tokens] of Object.entries(hints.tokenHints||{}))for(const [token,term] of Object.entries(tokens)){if(Number(line)<source.start||Number(line)>source.end||!full.split('\n')[Number(line)-1].includes(token)||!authored.terms[term])throw Error('Invalid token hint: '+id+' L'+line);}
 contexts[id]={...hints,title:item.title,source:{path:source.path,start:source.start,end:source.end,hash,code,url:source.sourceUrl||source.url}};
}
// Resolve every displayed context to the nearest owning Cargo package.
// Lesson entries keep authored reading paths; ownership is derived independently.
const lessonConfig=JSON.parse(read('ui/lesson-code-links.json')),courseContext={window:{}};
vm.runInNewContext(read('ui/learning-content.js'),courseContext);
const lessons=courseContext.window.READING_COURSE.lessons,tracked=new Set(cp.execFileSync('git',['-C',path.join(root,'targets/reth'),'ls-tree','-r','--name-only',target.commit],{encoding:'utf8'}).trim().split('\n'));
if(lessonConfig.length!==lessons.length||new Set(lessonConfig.map(r=>r.lesson)).size!==lessons.length||!lessons.every(l=>lessonConfig.some(r=>r.lesson===l.id)))throw Error('Every lesson needs one authored reading path');
const annotations=JSON.parse(read('local-app/annotations.json'));if(annotations.commit!==target.commit)throw Error('Stale source area map');
const manifests=new Map(),sourceOwners={};
for(const [id,c] of Object.entries(contexts)){
 let dir=path.posix.dirname(c.source.path);while(dir!=='.'&&!tracked.has(dir+'/Cargo.toml'))dir=path.posix.dirname(dir);
 const manifest=dir+'/Cargo.toml';if(!tracked.has(manifest))throw Error('Owning crate missing: '+c.source.path);
 if(!manifests.has(manifest)){
  const text=cp.execFileSync('git',['-C',path.join(root,'targets/reth'),'show',target.commit+':'+manifest],{encoding:'utf8'}),packageSection=text.split('[package]')[1]?.split(/\n\[/)[0],name=packageSection?.match(/^name\s*=\s*"([^"]+)"/m)?.[1];
  if(!name)throw Error('Cargo package name missing: '+manifest);
  manifests.set(manifest,{id:manifest,name,hash:crypto.createHash('sha256').update(text).digest('hex'),url:'https://github.com/'+target.repository+'/tree/'+target.commit+'/'+dir});
 }
 const area=annotations.pathAreas[c.source.path];if(!area)throw Error('Source area missing: '+c.source.path);
 sourceOwners[id]={area,crate:manifests.get(manifest)};
}
const lessonLinks=lessonConfig.map(r=>{
 if(!contexts[r.context]||!r.title||!r.why||!r.scope||!Array.isArray(r.readings)||r.readings.length<2)throw Error('Invalid lesson reading path '+r.lesson);
 if(new Set(r.readings.map(x=>x.context)).size!==r.readings.length)throw Error('Duplicate context in lesson '+r.lesson);
 for(const reading of r.readings)if(!contexts[reading.context]||!['title','purpose','connection'].every(k=>typeof reading[k]==='string'&&reading[k].trim()))throw Error('Invalid lesson stage '+r.lesson+':'+reading.context);
 return {...r,...sourceOwners[r.context]};
});
// Primary trails only order and point into the lesson's existing sources. Each
// landmark and each call/macro/request/reply link names an actual pinned line;
// a trail never crosses into another input, so separate trails are not chained.
const pc=JSON.parse(read('ui/lesson-primary-trails.json'));const errs=[];
const lineText=(id,line)=>{const s=contexts[id]?.source;if(!s)return '<<no ctx>>';if(line<s.start||line>s.end)return `<<out of ${s.start}-${s.end}>>`;return s.code.split('\n')[line-s.start];};
for(const p of pc.lessons){const lesson=lessonLinks.find(l=>l.lesson===p.lesson);const own=new Set(lesson.readings.map(r=>r.context));
 for(const t of p.trails)t.steps.forEach((st,i)=>{
  if(!own.has(st.context))errs.push(`${p.lesson}/${t.id}: ${st.context} not in lesson`);
  for(const m of st.landmarks){const tx=lineText(st.context,m.line);if(!tx.includes(m.match))errs.push(`${p.lesson}/${t.id} ${st.context} L${m.line} [${m.role}] want "${m.match}" got "${tx.trim()}"`);}
  if(i&&st.via&&st.via.kind!=='related'){const from=st.via.from??t.steps[i-1].context;const tx=lineText(from,st.via.line);if(!tx.includes(st.via.match))errs.push(`${p.lesson}/${t.id} via->${st.context} from ${from} L${st.via.line} want "${st.via.match}" got "${tx.trim()}"`);}
 });}
console.log(errs.join('\n')||'ALL OK');
