// request: asks another task and a reply comes back. notify: tells listeners and waits for no reply (a broadcast).
// continue: the next part of the same function, later in the same file; related: anything else that is not a call.
const landmarkRoles=['input','condition','call','channel','request','reply','notify','wait','result','error'],viaKinds=['call','macro','request','reply','notify','continue','related'];

// The innermost function that holds lines a..b (1-based) of a file's lines: {name, line} or null. A function
// ends at the first later line that starts with "}" at the indent of its "fn" line; a declaration without a body
// (ending in ";" before any "{") is skipped. The excerpt may start on the function's doc comments.
const FN=/^(\s*)(?:pub(?:\([^)]*\))?\s+)?(?:const\s+)?(?:async\s+)?(?:unsafe\s+)?(?:extern\s+"[^"]*"\s+)?fn\s+(\w+)/;
function enclosingFn(lines,a,b){
 for(let i=b-1;i>=0;i--){
  const m=FN.exec(lines[i]);if(!m)continue;
  let j=i;while(j<lines.length&&!lines[j].includes('{')&&!/;\s*$/.test(lines[j]))j++;
  if(j>=lines.length||!lines[j].includes('{'))continue;
  const close=new RegExp('^'+m[1]+'\\}');let end=j;while(++end<lines.length&&!close.test(lines[end]));
  // Lines of the excerpt above the "fn" line may only be its doc comments and attributes.
  if(end+1>=b&&lines.slice(a-1,i).every(l=>/^\s*(\/\/|#\[|$)/.test(l)))return {name:m[2],line:i+1};
 }
 return null;
}
function validatePrimaryTrails(config,{commit,lessonLinks,contexts}){
 const sourceLine=(id,line,match)=>{const s=contexts[id]?.source;return Boolean(s)&&Number.isInteger(line)&&line>=s.start&&line<=s.end&&typeof match==='string'&&Boolean(match.trim())&&s.code.split('\n')[line-s.start].includes(match);};
 if(config?.version!==1||config.commit!==commit)throw Error('Primary trails need the pinned commit');
 if(!Array.isArray(config.lessons)||config.lessons.length!==lessonLinks.length||!lessonLinks.every(l=>config.lessons.filter(p=>p.lesson===l.lesson).length===1))throw Error('Every lesson needs one primary reading order');
 return config.lessons.map(p=>{
  const lesson=lessonLinks.find(l=>l.lesson===p.lesson),own=new Set(lesson.readings.map(r=>r.context));
  if(typeof p.question!=='string'||!p.question.trim()||!Array.isArray(p.trails)||!p.trails.length||new Set(p.trails.map(t=>t.id)).size!==p.trails.length)throw Error('Invalid primary reading order '+p.lesson);
  for(const t of p.trails){
   const label=p.lesson+'/'+t.id;
   if(typeof t.id!=='string'||!t.id.trim()||typeof t.title!=='string'||!t.title.trim()||!Array.isArray(t.steps)||!t.steps.length||new Set(t.steps.map(s=>s.context)).size!==t.steps.length)throw Error('Invalid primary trail '+label);
   t.steps.forEach((step,i)=>{
    if(!own.has(step.context))throw Error('Primary trail must use an existing lesson source: '+label+':'+step.context);
    if(!Array.isArray(step.landmarks)||!step.landmarks.length)throw Error('Primary step needs landmarks: '+label+':'+step.context);
    for(const m of step.landmarks)if(!landmarkRoles.includes(m.role)||!sourceLine(step.context,m.line,m.match))throw Error('Primary landmark differs from pinned source: '+label+':'+step.context+':'+m.line);
    if(!i){if(step.via)throw Error('First primary step has no incoming link: '+label);return;}
    const via=step.via;if(!via||!viaKinds.includes(via.kind))throw Error('Primary step needs a typed link: '+label+':'+step.context);
    const prev=contexts[t.steps[i-1].context].source,here=contexts[step.context].source;
    const sameFn=prev.path===here.path&&prev.fn&&here.fn&&prev.fn.line===here.fn.line;
    if(via.kind==='related'||via.kind==='continue'){
     if('line' in via||'match' in via||'from' in via)throw Error('A related reading cannot cite a call line: '+label);
     if('why' in via&&(via.kind!=='related'||typeof via.why!=='string'||!via.why.trim()))throw Error('Only a related reading takes a reason, as text: '+label+':'+step.context);
     if(via.kind==='related'&&sameFn)throw Error('A reading that continues the same function is "continue", not "related": '+label+':'+step.context);
     if(via.kind==='continue'&&(!sameFn||here.start<=prev.end||via.fn!==here.fn.name))throw Error('A "continue" reading is a later part of the function it names: '+label+':'+step.context);
     return;
    }
    const from=via.from??t.steps[i-1].context;
    if(!t.steps.slice(0,i).some(s=>s.context===from)||!sourceLine(from,via.line,via.match))throw Error('Primary link evidence differs from pinned source: '+label+':'+step.context);
   });
  }
  return p;
 });
}
module.exports={validatePrimaryTrails,enclosingFn,landmarkRoles,viaKinds};
