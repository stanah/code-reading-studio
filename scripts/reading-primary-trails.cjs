// Validates each lesson's primary reading order against the pinned source excerpts.
// A landmark must quote its pinned row; a typed link must quote the caller/sender row in an earlier step.
const landmarkRoles=['input','condition','call','channel','request','reply','wait','result','error'],viaKinds=['call','macro','request','reply','related'];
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
    if(via.kind==='related'){if('line' in via||'match' in via||'from' in via)throw Error('A related reading cannot cite a call line: '+label);return;}
    // The caller/sender is the previous step unless an earlier step is named.
    const from=via.from??t.steps[i-1].context;
    if(!t.steps.slice(0,i).some(s=>s.context===from)||!sourceLine(from,via.line,via.match))throw Error('Primary link evidence differs from pinned source: '+label+':'+step.context);
   });
  }
  return p;
 });
}
module.exports={validatePrimaryTrails,landmarkRoles,viaKinds};
