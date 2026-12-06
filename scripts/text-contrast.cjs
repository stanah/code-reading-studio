// Text must stay readable against its own background. Two checks share one
// colour model: a static cascade check over the stylesheets each page loads
// (run by `npm test`), and a rendered check of the visible text in a real
// browser (`renderedTextContrast`, passed to page.evaluate).
// A class that later gains a second meaning in another rule block keeps the
// earlier colour and takes the later background; that is the failure the
// static check is built to catch before a browser is involved.
const fs=require('node:fs'),path=require('node:path');

const MINIMUM_RATIO=3;
const NAMED={white:[255,255,255],black:[0,0,0]};

// Returns [r,g,b] for an opaque colour, 'transparent' for a see-through one, null when it cannot be decided statically.
function parseColor(value,vars={},depth=0){
 if(value==null)return null;let v=String(value).trim().toLowerCase();
 const ref=v.match(/var\((--[\w-]+)(?:,([^)]*))?\)/);
 if(ref){if(depth>8)return null;return parseColor(v.replace(ref[0],vars[ref[1]]??ref[2]??''),vars,depth+1);}
 if(v==='transparent')return 'transparent';
 if(NAMED[v])return NAMED[v];
 const hex=v.match(/^#([0-9a-f]{3,8})$/);
 if(hex){let x=hex[1];if(x.length===3||x.length===4)x=[...x].map(c=>c+c).join('');if(x.length!==6&&x.length!==8)return null;if(x.length===8&&parseInt(x.slice(6),16)<255)return 'transparent';return [0,2,4].map(i=>parseInt(x.slice(i,i+2),16));}
 const fn=v.match(/^rgba?\(([^)]+)\)$/);
 if(fn){const a=fn[1].split(/[\s,/]+/).filter(Boolean).map(Number);if(a.length<3||a.some(Number.isNaN))return null;if(a.length>3&&a[3]<1)return 'transparent';return a.slice(0,3);}
 return null;
}
const luminance=rgb=>{const f=c=>{c/=255;return c<=0.03928?c/12.92:((c+0.055)/1.055)**2.4;};return 0.2126*f(rgb[0])+0.7152*f(rgb[1])+0.0722*f(rgb[2]);};
function contrastRatio(a,b){const x=luminance(a),y=luminance(b);return (Math.max(x,y)+0.05)/(Math.min(x,y)+0.05);}

// Top-level and @media/@supports rules, in source order, with the at-rule context they sit in.
function parseRules(css){
 const src=css.replace(/\/\*[\s\S]*?\*\//g,''),out=[];let i=0;
 const walk=context=>{
  while(i<src.length){
   const open=src.indexOf('{',i),close=src.indexOf('}',i);
   if(close!==-1&&(open===-1||close<open)){i=close+1;return;}
   if(open===-1){i=src.length;return;}
   const selector=src.slice(i,open).trim();i=open+1;
   if(/^@(media|supports|layer)\b/.test(selector)){walk(context.concat(selector.replace(/\s+/g,' ')));continue;}
   if(selector.startsWith('@')){let depth=1;while(depth&&i<src.length){if(src[i]==='{')depth++;else if(src[i]==='}')depth--;i++;}continue;}
   const end=src.indexOf('}',i);out.push({selector,body:src.slice(i,end),context:context.join(' ')});i=end+1;
  }
 };
 walk([]);return out;
}
function declarations(body){
 const d={};for(const part of body.split(';')){const c=part.indexOf(':');if(c<1)continue;d[part.slice(0,c).trim().toLowerCase()]=part.slice(c+1).replace(/!important/i,'').trim();}return d;
}
// The colour a `background` shorthand paints with, or null when an image/gradient makes it undecidable.
function backgroundOf(d){
 if('background-color' in d)return d['background-color'];
 if(!('background' in d))return undefined;
 const b=d.background;if(/url\(|gradient\(/i.test(b))return null;
 const t=b.match(/#[0-9a-f]{3,8}\b|rgba?\([^)]*\)|var\([^)]*\)|\b(white|black|transparent)\b/i);return t?t[0]:null;
}

// The stylesheets a page links, resolved on disk, in document order.
function pageStylesheets(root,page){
 const html=fs.readFileSync(path.join(root,page),'utf8'),dir=path.dirname(page);
 return [...html.matchAll(/<link\b[^>]*\bhref="([^"?#]+\.css)[^"]*"[^>]*>/gi)].map(m=>m[1].startsWith('/')?path.join(dir,m[1].slice(1)):path.join(dir,m[1])).filter(file=>fs.existsSync(path.join(root,file)));
}

// For every simple class selector (`.name`, `.name:hover`) on a page, merge the colour and background that
// the page's rule blocks give it in cascade order and report the pairs that can be decided statically.
function staticClassPairs(root,page,{extraCss=''}={}){
 const sheets=pageStylesheets(root,page);
 const rules=sheets.flatMap(file=>parseRules(fs.readFileSync(path.join(root,file),'utf8')).map(r=>({...r,file}))).concat(extraCss?parseRules(extraCss).map(r=>({...r,file:'(extra)'})):[]);
 const vars={};
 for(const r of rules)if(!r.context&&/(^|,)\s*:root\s*(,|$)/.test(r.selector))for(const [k,v]of Object.entries(declarations(r.body)))if(k.startsWith('--'))vars[k]=v;
 const merged=new Map();
 for(const r of rules){
  const d=declarations(r.body),bg=backgroundOf(d);
  if(!('color' in d)&&bg===undefined)continue;
  for(const part of r.selector.split(',')){
   const m=part.trim().match(/^\.([A-Za-z_][\w-]*)((?::[\w-]+)*)$/);if(!m)continue;
   const key=JSON.stringify([r.context,m[1],m[2]]),entry=merged.get(key)||{context:r.context,className:m[1],state:m[2]};
   if('color' in d)Object.assign(entry,{color:d.color,colorFrom:r.file});
   if(bg!==undefined)Object.assign(entry,{background:bg,backgroundFrom:r.file});
   merged.set(key,entry);
  }
 }
 const pairs=[];
 for(const entry of merged.values()){
  // A state or media variant inherits what the plain class sets on the page.
  const base=(entry.state||entry.context)?merged.get(JSON.stringify(['',entry.className,''])):null;
  const color=entry.color??base?.color,background=entry.background??base?.background;
  if(color==null||background==null)continue;
  const fg=parseColor(color,vars),bg=parseColor(background,vars);
  if(!Array.isArray(fg)||!Array.isArray(bg))continue;
  pairs.push({page,selector:'.'+entry.className+entry.state,context:entry.context,color,background,ratio:Math.round(contrastRatio(fg,bg)*100)/100,colorFrom:entry.colorFrom??base?.colorFrom,backgroundFrom:entry.backgroundFrom??base?.backgroundFrom});
 }
 return pairs;
}

// Every served page: the static build and the local app.
function servedPages(root){
 const list=dir=>fs.readdirSync(path.join(root,dir)).filter(f=>f.endsWith('.html')).sort().map(f=>dir+'/'+f);
 return [...list('dist'),...list('local-app/public')];
}
const knownKey=x=>[x.selector,x.context||'',x.color,x.background].join('|');

// Pairs below the minimum fail unless already recorded as a known pre-existing problem; a recorded entry that no
// longer occurs also fails, so the list cannot outlive the problem it records.
function checkStaticContrast(root,{known=[],minimum=MINIMUM_RATIO,pages=servedPages(root),extraCss=''}={}){
 const low=new Map();
 for(const page of pages)for(const pair of staticClassPairs(root,page,{extraCss}))if(pair.ratio<minimum){const k=knownKey(pair),seen=low.get(k);if(seen)seen.pages.push(page);else low.set(k,{...pair,pages:[page]});}
 const knownKeys=new Set(known.map(knownKey));
 const failures=[...low.entries()].filter(([k])=>!knownKeys.has(k)).map(([,v])=>v);
 const stale=known.filter(k=>!low.has(knownKey(k)));
 return {minimum,pages:pages.length,low:[...low.values()],failures,stale};
}

// Runs inside the page. Measures every visible text node against the colour actually painted behind it
// (alpha layers composited up to the first opaque ancestor). Self-contained: no closure over this module.
function renderedTextContrast(minimum){
 const parse=c=>{const m=String(c).match(/rgba?\(([^)]+)\)/);if(!m)return null;const a=m[1].split(/[\s,/]+/).filter(Boolean).map(Number);return [a[0],a[1],a[2],a.length>3?a[3]:1];};
 const lum=([r,g,b])=>{const f=v=>{v/=255;return v<=0.03928?v/12.92:((v+0.055)/1.055)**2.4;};return 0.2126*f(r)+0.7152*f(g)+0.0722*f(b);};
 const backdrop=el=>{const layers=[];for(let n=el;n;n=n.parentElement){const s=getComputedStyle(n);if(s.backgroundImage&&s.backgroundImage!=='none')return null;const c=parse(s.backgroundColor);if(c&&c[3]>0){layers.push(c);if(c[3]>=1)break;}}let base=[255,255,255];for(const c of layers.reverse())base=base.map((v,i)=>v*(1-c[3])+c[i]*c[3]);return base;};
 const describe=el=>{const parts=[];for(let n=el;n&&n!==document.body&&parts.length<3;n=n.parentElement){const cls=[...n.classList].slice(0,2).join('.');parts.unshift(n.tagName.toLowerCase()+(n.id?'#'+n.id:'')+(cls?'.'+cls:''));}return parts.join(' > ');};
 const out=[],seen=new Set(),walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let node;
 while((node=walker.nextNode())){
  const text=node.textContent.trim();if(!text)continue;
  const el=node.parentElement,s=getComputedStyle(el);
  if(s.visibility!=='visible'||!el.getClientRects().length||el.closest('[hidden],[aria-hidden="true"]'))continue;
  // WCAG exempts inactive controls: a disabled button may be faint on purpose.
  if(el.closest(':disabled,[aria-disabled="true"]'))continue;
  let opacity=1;for(let n=el;n;n=n.parentElement)opacity*=Number(getComputedStyle(n).opacity);
  if(opacity===0)continue;
  const fg=parse(s.color),bg=backdrop(el);if(!fg||!bg)continue;
  const a=fg[3]*opacity,mixed=fg.slice(0,3).map((v,i)=>v*a+bg[i]*(1-a));
  const x=lum(mixed),y=lum(bg),ratio=Math.round((Math.max(x,y)+0.05)/(Math.min(x,y)+0.05)*100)/100;
  if(ratio>=minimum)continue;
  const element=describe(el),key=element+'|'+s.color+'|'+bg.join(',');if(seen.has(key))continue;seen.add(key);
  out.push({ratio,element,classes:[...el.classList],color:s.color,background:'rgb('+bg.map(Math.round).join(', ')+')',text:text.slice(0,40)});
 }
 return out.sort((a,b)=>a.ratio-b.ratio);
}

module.exports={MINIMUM_RATIO,parseColor,contrastRatio,parseRules,pageStylesheets,staticClassPairs,servedPages,checkStaticContrast,renderedTextContrast,knownKey};
