// Summarizes measure.cjs outputs: per run and viewport, the largest M1 / M1b counts and the pages that scroll sideways.
// usage: node summarize-m1.cjs <label>=<measure output.json>...
const fs=require('node:fs');
const out={};
for(const arg of process.argv.slice(2)){
 const [label,file]=arg.split('=');const rows=JSON.parse(fs.readFileSync(file,'utf8'));const g={};
 for(const r of rows){const v=g[r.viewport]||(g[r.viewport]={pages:0,maxM1:0,maxM1b:0,horizontalOverflow:[]});v.pages++;v.maxM1=Math.max(v.maxM1,r.inFirstViewport);v.maxM1b=Math.max(v.maxM1b,r.maxInViewport);if(r.horizontalOverflow)v.horizontalOverflow.push(r.path);}
 out[label]=g;
}
console.log(JSON.stringify(out,null,1));
