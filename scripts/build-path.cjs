// Builds the data for the single-path reader (ui/path): the lessons as an ordered list of scenes,
// with only the source excerpts their primary reading orders use. Everything here is copied from
// already-validated outputs: lesson text from ui/learning-content.js, and pinned excerpts, line
// notes, terms and primary orders from the reading-help data that build-help.cjs verifies against
// the pinned Reth commit. Nothing is re-authored here.
// usage: node scripts/build-path.cjs [outDir...]   (default: dist local-app/public)
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..');
const load=(file,name)=>{const c={window:{}};c.globalThis=c;vm.runInNewContext(fs.readFileSync(path.join(root,file),'utf8'),c);return c.window[name];};
const course=load('ui/learning-content.js','READING_COURSE');
const help=load('dist/reading-help-data.js','READING_HELP_DATA');
if(!course?.lessons?.length)throw Error('READING_COURSE missing');
if(!help?.primaryTrails||!help.contexts)throw Error('READING_HELP_DATA missing: run build-help.cjs first');

const contexts={},terms={};
const lessons=course.lessons.map(l=>{
 const order=help.primaryTrails.find(p=>p.lesson===l.id);
 if(!order)throw Error('No primary order for lesson '+l.id);
 const trails=order.trails.map(t=>({id:t.id,title:t.title,steps:t.steps.map(s=>{
  const c=help.contexts[s.context];if(!c)throw Error('Unknown context '+s.context);
  if(!contexts[s.context]){
   const {path:file,start,end,code,hash}=c.source;
   contexts[s.context]={title:c.title,intro:c.intro||'',terms:c.terms||[],lines:(c.lines||[]).map(({line,label,explanation})=>({line,label,explanation})),source:{path:file,start,end,code,hash}};
   for(const id of c.terms||[])if(help.terms[id])terms[id]=help.terms[id];
  }
  return {context:s.context,via:s.via||null,landmarks:s.landmarks.map(({line,match,role})=>({line,match,role}))};
 })}));
 for(const id of l.terms||[])if(help.terms[id])terms[id]=help.terms[id];
 return {id:l.id,title:l.title,group:l.group,question:l.question,goal:l.goal,lead:l.lead,paragraphs:l.paragraphs,diagram:l.diagram,check:l.check,bridge:l.bridge,terms:l.terms||[],order:{question:order.question,trails}};
});
const data={commit:help.commit,version:help.version,title:course.title,lessons,contexts,terms};
const body='window.PATH_DATA = '+JSON.stringify(data)+';\n';
const outs=process.argv.slice(2);
for(const dir of outs.length?outs:['dist','local-app/public']){const out=path.isAbsolute(dir)?dir:path.join(root,dir);fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'path-data.js'),body);}
console.log(JSON.stringify({lessons:lessons.length,scenesFromSource:lessons.reduce((n,l)=>n+l.order.trails.reduce((m,t)=>m+t.steps.length,0),0),contexts:Object.keys(contexts).length,terms:Object.keys(terms).length,sha256:crypto.createHash('sha256').update(body).digest('hex')}));
