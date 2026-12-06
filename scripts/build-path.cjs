// Builds the single-path reader into dist/: the page (ui/path), and path-data.js with the lessons
// as ordered scenes, only the source excerpts their primary reading orders use, and the lesson figures.
// Every excerpt is re-read from the pinned Reth commit on each build: the content hash, each
// explained line's quoted text, and each primary-order landmark and link must still match.
// usage: node scripts/build-path.cjs [outDir]   (default: dist)
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto'),cp=require('node:child_process');
const {validatePrimaryTrails,enclosingFn,landmarkRoles}=require('./reading-primary-trails.cjs');
const root=path.resolve(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const sha=s=>crypto.createHash('sha256').update(s).digest('hex');

function loadInputs(){
 const course=(()=>{const c={window:{}};c.globalThis=c;vm.runInNewContext(read('ui/learning-content.js'),c);return c.window.READING_COURSE;})();
 return {target:JSON.parse(read('reading-target.json')),course,authored:JSON.parse(read('ui/path-contexts.json')),orders:JSON.parse(read('ui/lesson-primary-trails.json')),routes:JSON.parse(read('ui/path-routes.json')),figures:JSON.parse(read('ui/path-figures.json'))};
}
const gitSource=commit=>p=>cp.execFileSync('git',['-C',path.join(root,'targets/reth'),'show',commit+':'+p],{encoding:'utf8',maxBuffer:64<<20});

// Returns the data the page reads, or throws when any excerpt, explained line, term or primary-order link
// no longer matches the pinned source. readSource(path) returns a file's text at the pinned commit.
function buildData({target,course,authored,orders,routes,figures},readSource=gitSource(target.commit)){
 if([authored,orders,routes,figures].some(x=>x.commit!==target.commit))throw Error('Pinned commit differs from reading-target.json');
 // A term is either shared (authored.terms) or a lesson's own ("lesson:<id>:<n>"). Each name is defined once.
 const lessonTerm=key=>{const m=/^lesson:([a-z]+):(\d+)$/.exec(key);return m?course.lessons.find(l=>l.id===m[1])?.terms?.[Number(m[2])]:null;};
 const termExists=key=>!!(authored.terms[key]||lessonTerm(key));
 const names=new Map(),norm=s=>String(s).toLowerCase().replace(/\s/g,'');
 for(const l of course.lessons)(l.terms||[]).forEach(([name],i)=>{const k=norm(name);if(names.has(k))throw Error('Term defined twice: '+name+' ('+names.get(k)+', lesson:'+l.id+':'+i+')');names.set(k,'lesson:'+l.id+':'+i);});
 for(const [key,t] of Object.entries(authored.terms)){const k=norm(t.name);if(names.has(k))throw Error('Term defined twice: '+t.name+' ('+names.get(k)+', '+key+')');names.set(k,key);}
 const files=new Map();
 const sourceFile=p=>{if(!files.has(p))files.set(p,readSource(p).split('\n'));return files.get(p);};
 const contexts={};
 for(const [id,c] of Object.entries(authored.contexts)){
  const s=c.source,all=sourceFile(s.path),code=all.slice(s.start-1,s.end).join('\n');
  if(sha(code)!==s.hash)throw Error('Pinned source differs: '+id);
  for(const l of c.lines)if(l.line<s.start||l.line>s.end||!all[l.line-1].includes(l.match))throw Error('Explained line no longer matches: '+id+' L'+l.line);
  for(const t of c.terms){
   if(!termExists(t))throw Error('Unknown term '+t+' in '+id);
   // A term for a piece of syntax (for, while let, impl … for) is offered only where the excerpt shows it.
   const code_=authored.terms[t]?.code;if(code_&&!new RegExp(code_).test(code))throw Error('Term '+t+' names code that '+id+' does not show');
  }
  if(!c.title?.trim())throw Error('Missing title: '+id);
  contexts[id]={title:c.title,intro:c.intro,terms:c.terms,lines:c.lines.map(({line,label,explanation})=>({line,label,explanation})),note:c.note,source:{path:s.path,start:s.start,end:s.end,hash:s.hash,code,fn:enclosingFn(all,s.start,s.end)}};
 }

 // A shared term's example that says ここでは (here) or この読解では (in this reading) describes one scene or lesson,
 // so only one excerpt may offer it.
 for(const [key,t] of Object.entries(authored.terms)){
  const users=Object.keys(authored.contexts).filter(id=>authored.contexts[id].terms.includes(key));
  const here=/ここでは|この読解では|このレッスンでは/.exec(t.example||'');
  if(here&&users.length>1)throw Error('Term '+key+' says '+here[0]+' but is shown on '+users.join(', '));
 }

 // Each lesson's own readings are the contexts its primary order uses; validation then checks the
 // landmarks and typed links against the pinned rows.
 const lessonLinks=course.lessons.map(l=>{const o=orders.lessons.find(p=>p.lesson===l.id);if(!o)throw Error('No primary order for '+l.id);return {lesson:l.id,readings:[...new Set(o.trails.flatMap(t=>t.steps.map(s=>s.context)))].map(context=>({context}))};});
 const checked=validatePrimaryTrails(orders,{commit:target.commit,lessonLinks,contexts});
 const used=new Set(checked.flatMap(p=>p.trails.flatMap(t=>t.steps.map(s=>s.context))));
 const unused=Object.keys(contexts).filter(id=>!used.has(id));
 if(unused.length)throw Error('Excerpts not used by any lesson: '+unused.join(', '));

 // A route scene quotes one row from each step's excerpt, in the order a result travels back. Each row must be
 // a row of an excerpt that the same lesson's primary order already shows.
 for(const r of routes.routes){
  const order=checked.find(p=>p.lesson===r.lesson);if(!order)throw Error('Route for unknown lesson: '+r.id);
  if(!order.trails.some(t=>t.id===r.afterTrail))throw Error('Route placed after unknown trail: '+r.id);
  if(!r.title?.trim()||!r.lead?.trim()||!r.rows?.length)throw Error('Incomplete route: '+r.id);
  const own=new Set(order.trails.flatMap(t=>t.steps.map(s=>s.context)));
  for(const row of r.rows){
   const c=contexts[row.context],where=r.id+':'+row.context+' L'+row.line;
   if(!own.has(row.context))throw Error('Route row outside the lesson reading order: '+where);
   if(row.line<c.source.start||row.line>c.source.end||!c.source.code.split('\n')[row.line-c.source.start].includes(row.match)||!row.match.trim())throw Error('Route row no longer matches: '+where);
   if(!landmarkRoles.includes(row.role)||!row.note?.trim())throw Error('Route row needs a role and a note: '+where);
  }
 }
 checkFigures(figures.figures,course.lessons,checked,contexts);
 checkLineRefs(checked,contexts,course.lessons);
 const lessons=course.lessons.map(l=>{
  const order=checked.find(p=>p.lesson===l.id);
  return {id:l.id,title:l.title,group:l.group,question:l.question,goal:l.goal,lead:l.lead,paragraphs:l.paragraphs,diagram:l.diagram,check:l.check,bridge:l.bridge,
   terms:(l.terms||[]).map(([name,meaning])=>({name,meaning})),sources:(l.sources||[]).map(([title,url])=>({title,url})),
   routes:routes.routes.filter(r=>r.lesson===l.id).map(r=>({id:r.id,afterTrail:r.afterTrail,title:r.title,lead:r.lead,rows:r.rows.map(({context,line,role,note})=>{const c=contexts[context];return {context,path:c.source.path,line,role,note,code:c.source.code.split('\n')[line-c.source.start]};})})),
   order:{question:order.question,trails:order.trails.map(t=>({id:t.id,title:t.title,steps:t.steps.map(s=>({context:s.context,via:s.via||null,landmarks:s.landmarks.map(({line,match,role})=>({line,match,role})),map:s.map||null}))}))}};
 });
 return {data:{commit:target.commit,version:target.version,repository:target.repository,lessons,contexts,terms:authored.terms,figures:figures.figures},sourceFiles:files.size};
}

// A figure draws states (or steps) and the conditions that move between them. Each node or edge that
// carries a source row ("at") is a link to the code scene that shows that row, so the row must be one
// the page marks: a landmark of a step in every lesson that shows the figure.
function checkFigures(figs,lessons,orders,contexts){
 const used=new Set();
 for(const [id,f] of Object.entries(figs)){
  const nodes=f[f.kind];
  if(!['states','steps'].includes(f.kind)||!Array.isArray(nodes)||!nodes.length||!f.title?.trim()||!f.caption?.trim()||!Array.isArray(f.edges))throw Error('Invalid figure: '+id);
  const ids=[...nodes,...f.edges].map(x=>x.id),nodeIds=new Set(nodes.map(n=>n.id));
  if(ids.some(x=>typeof x!=='string'||!x.trim())||new Set(ids).size!==ids.length)throw Error('Figure ids must be unique: '+id);
  for(const n of nodes)if(!n.name?.trim()||!n.meaning?.trim()||(!n.at&&!n.outside))throw Error('Figure node needs a name, a meaning and a source row: '+id+'/'+n.id);
  for(const e of f.edges)if(!nodeIds.has(e.from)||!nodeIds.has(e.to)||!e.when?.trim()||!e.at||(f.kind==='steps')!==['call','notify'].includes(e.kind))throw Error('Figure edge needs known ends, a condition, a source row and (between steps) a kind: '+id+'/'+e.id);
  for(const x of [...nodes,...f.edges].filter(x=>x.at)){
   const {context,line,match}=x.at,s=contexts[context]?.source;
   if(!s||!Number.isInteger(line)||line<s.start||line>s.end||!match?.trim()||!s.code.split('\n')[line-s.start].includes(match))throw Error('Figure row no longer matches: '+id+'/'+x.id);
  }
 }
 for(const l of lessons){
  const steps=orders.find(o=>o.lesson===l.id).trails.flatMap(t=>t.steps),shown=new Set();
  for(const p of l.paragraphs){if(p.length<3)continue;const m=/^figure:(.+)$/.exec(p[2]);if(!m||!figs[m[1]])throw Error('Unknown figure in '+l.id+': '+p[2]);shown.add(m[1]);}
  for(const s of steps){
   if(!s.map)continue;const f=figs[s.map.figure];
   if(!f||!Array.isArray(s.map.focus)||!s.map.focus.length||!s.map.focus.every(x=>[...f[f.kind],...f.edges].some(n=>n.id===x)))throw Error('Unknown figure or focus in '+l.id+':'+s.context);
   shown.add(s.map.figure);
  }
  for(const id of shown){
   used.add(id);const f=figs[id];
   for(const x of [...f[f.kind],...f.edges].filter(x=>x.at)){
    const step=steps.find(s=>s.context===x.at.context);
    if(!step?.landmarks.some(m=>m.line===x.at.line))throw Error('Figure row is not a marked line of '+l.id+': '+id+'/'+x.id);
   }
  }
 }
 const unused=Object.keys(figs).filter(id=>!used.has(id));
 if(unused.length)throw Error('Figures not used by any lesson: '+unused.join(', '));
}

// A line number in a scene's text (the excerpt's intro and notes, and the reason of the link into it) is a row the
// reader can see: a row of the excerpt on screen. A number elsewhere says where it is: 「流れNのM段目の L…」,
// 「次の場面の L…」 or 「前の場面の L…」 name a row of that scene's excerpt in every lesson that shows the text;
// 「このファイルの L…」 and 「name.rs L…」 send the reader to the whole file. A number joined to the previous one by –, ・
// or 、 shares its place. The page turns each scene name into a link to that scene (ui/path/path.js refHtml), so a
// name, with or without a number, must name a scene. A lesson's own text (its lead, points and the check's answer) is not
// in any file or scene: a number there must follow 「流れNのM段目の」.
const LINE_REF=/(流れ(\d+)の(\d+)段目の|次の場面の|前の場面の|このファイルの|([\w.-]+\.rs)\s*)?\s*L(\d+)((?:\s*[–・、]\s*L\d+)*)/g;
const SCENE_NAME=/流れ(\d+)の(\d+)段目|次の場面|前の場面/g;
function lineRefErrors(text,where,here,scene){
 const out=[],t=String(text||'');
 for(const m of t.matchAll(SCENE_NAME))if(!(m[1]?scene(Number(m[1])-1,Number(m[2])-1):here&&scene(null,m[0]==='次の場面'?1:-1)))out.push(where+': '+m[0]+' names no scene');
 for(const m of t.matchAll(LINE_REF)){
  const lines=[Number(m[5]),...[...m[6].matchAll(/L(\d+)/g)].map(x=>Number(x[1]))];
  if(here&&(m[4]&&m[4]!==here.source.path.split('/').pop()||m[1]==='このファイルの'))continue;
  if(!here&&!m[2]){out.push(where+': '+m[0].trim()+' names no scene');continue;}
  const ctx=m[2]?scene(Number(m[2])-1,Number(m[3])-1):m[1]==='次の場面の'?scene(null,+1):m[1]==='前の場面の'?scene(null,-1):here;
  const s=ctx?.source;
  for(const l of lines)if(!s||l<s.start||l>s.end)out.push(where+': '+m[0].trim()+(s?' is outside '+s.path.split('/').pop()+' L'+s.start+'–L'+s.end:' names no scene'));
 }
 return out;
}
function checkLineRefs(orders,contexts,lessons){
 const errors=new Set();
 for(const o of orders){
  const sceneIn=t=>(trail,i)=>{const tr=trail==null?t?.trail:o.trails[trail],k=trail==null?t.step+i:i,st=tr?.steps[k];return st&&contexts[st.context];};
  o.trails.forEach((t,ti)=>t.steps.forEach((step,si)=>{
   const c=contexts[step.context],at=o.lesson+' '+step.context,scene=sceneIn({trail:t,step:si});
   const texts=[['intro',c.intro],...c.lines.map(l=>['L'+l.line,l.explanation]),['link',step.via?.why]];
   for(const [part,text] of texts)for(const e of lineRefErrors(text,at+' '+part,c,scene))errors.add(e);
  }));
  const l=lessons.find(x=>x.id===o.lesson),scene=sceneIn(null);
  const texts=[['lead',l?.lead],...(l?.paragraphs||[]).map((p,i)=>['point '+(i+1),p[1]]),['answer',l?.check?.[1]]];
  for(const [part,text] of texts)for(const e of lineRefErrors(text,o.lesson+' '+part,null,scene))errors.add(e);
 }
 if(errors.size)throw Error('Line numbers not on screen:\n'+[...errors].join('\n'));
}

function writeBuild(out,data){
 fs.mkdirSync(out,{recursive:true});
 const dataJs='window.PATH_DATA = '+JSON.stringify(data)+';\n';
 fs.writeFileSync(path.join(out,'path-data.js'),dataJs);
 // Asset URLs carry a content version so a browser never mixes an old script with new data.
 const assets={'path-data.js':dataJs,'path.js':read('ui/path/path.js'),'path.css':read('ui/path/path.css')};
 for(const name of ['path.js','path.css'])fs.writeFileSync(path.join(out,name),assets[name]);
 let html=read('ui/path/index.html');
 for(const [name,body] of Object.entries(assets))html=html.replace(`"${name}"`,`"${name}?v=${sha(body).slice(0,12)}"`);
 fs.writeFileSync(path.join(out,'index.html'),html);
 return sha(dataJs);
}

module.exports={loadInputs,buildData,writeBuild};
if(require.main===module){
 const {data,sourceFiles}=buildData(loadInputs());
 const dataSha256=writeBuild(path.resolve(root,process.argv[2]||'dist'),data);
 console.log(JSON.stringify({lessons:data.lessons.length,codeScenes:data.lessons.reduce((n,l)=>n+l.order.trails.reduce((m,t)=>m+t.steps.length,0),0),contexts:Object.keys(data.contexts).length,sourceFiles,terms:Object.keys(data.terms).length,dataSha256}));
}
