// M1 and page-size measurement for the redesign criteria (docs/redesign/criteria.json).
// usage: node measure.cjs <base> <path>... ; counts visible interactive elements inside the first viewport.
const {chromium}=require('playwright');
const VIEWPORTS={desktop:{width:1280,height:800},phone:{width:390,height:844}};
(async()=>{const [base,...paths]=process.argv.slice(2);const b=await chromium.launch();const out=[];
for(const [vp,size] of Object.entries(VIEWPORTS)){const ctx=await b.newContext({viewport:size});const p=await ctx.newPage();
 for(const path of paths){await p.goto(base+path,{waitUntil:'networkidle'});await p.waitForTimeout(400);
  const r=await p.evaluate(()=>{const vis=e=>{const s=getComputedStyle(e);return e.getClientRects().length&&s.visibility==='visible'&&!e.closest('[hidden]');};
   const all=[...document.querySelectorAll('a[href],button,summary,select,input,textarea,[role=button],[tabindex="0"]')].filter(vis);
   const inView=all.filter(e=>{const q=e.getBoundingClientRect();return q.bottom>0&&q.top<innerHeight&&q.right>0&&q.left<innerWidth;});
   return {inFirstViewport:inView.length,totalInteractive:all.length,pageHeight:document.documentElement.scrollHeight,horizontalOverflow:document.documentElement.scrollWidth>innerWidth+1};});
  // M1b: the same count at every viewport-height scroll step; the maximum is the busiest screen of the page.
  let maxInView=0,maxAt=0;const H=r.pageHeight,step=size.height;
  for(let y=0;y<H;y+=step){await p.evaluate(y=>scrollTo(0,y),y);await p.waitForTimeout(60);
   const n=await p.evaluate(()=>[...document.querySelectorAll('a[href],button,summary,select,input,textarea,[role=button],[tabindex="0"]')].filter(e=>{const s=getComputedStyle(e);if(!e.getClientRects().length||s.visibility!=='visible'||e.closest('[hidden]'))return false;const q=e.getBoundingClientRect();return q.bottom>0&&q.top<innerHeight&&q.right>0&&q.left<innerWidth;}).length);
   if(n>maxInView){maxInView=n;maxAt=y;}}
  r.maxInViewport=maxInView;r.maxAtScrollY=maxAt;
  out.push({viewport:vp,path,...r});}
 await ctx.close();}
await b.close();console.log(JSON.stringify(out,null,1));})();
