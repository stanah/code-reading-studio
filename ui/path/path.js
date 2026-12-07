// Single-path reader: a home page with the lessons in order, and each lesson as a sequence of
// scenes moved through with 前へ / 次へ only. Clickable elements are of four kinds and each kind
// does one thing: data-cp-kind="nav" changes the scene or page, data-cp-kind="term" opens a
// definition in place, data-cp-kind="source" opens or closes the whole pinned file, and
// data-cp-kind="ask" picks lines and asks Claude about them. The last two exist only when the
// local server (local-app/server.mjs) offers them. Source excerpts come from PATH_DATA
// (scripts/build-path.cjs).
(function(){
 'use strict';
 const data=window.PATH_DATA;
 const root=document.getElementById('cp-root');
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const STORE='cp-last';
 const remember=v=>{try{localStorage.setItem(STORE,JSON.stringify(v));}catch{}};
 const recall=()=>{try{return JSON.parse(localStorage.getItem(STORE)||'null');}catch{return null;}};
 const HINT='色の付いた行を読みます。札は行の役割、行の下は説明です。';
 const ROLE={input:'受け取る',condition:'条件',call:'呼び出す',channel:'通り道を作る',request:'依頼を送る',reply:'返答する',notify:'通知する',wait:'待つ',result:'結果',error:'失敗'};
 const VIA={call:'から呼ばれます',macro:'のマクロから展開されます',request:'から依頼が届きます',reply:'へ返答します',notify:'から通知が届きます（返事は待ちません）'};
 const DIAGRAM={
  chain:{caption:'記録のつながり',items:[['ブロックA','処理の記録'],['ブロックB','Aを指す情報＋次の記録'],['ブロックC','Bを指す情報＋次の記録']],note:'ブロックのつながりを示す概念図です。採用する履歴は合意のルールで決まります。'},
  transaction:{caption:'役割を分けて見る',items:[['現在の状態','残高やプログラムのデータ'],['トランザクションを実行','署名された要求をルールで処理'],['次の状態','実行結果を反映']],note:'仕組みをつかむための概念図です。'},
  rpc:{caption:'役割を分けて見る',items:[['ウォレット・アプリ','要求を作り、RPCを呼ぶ'],['RPCの窓口','問い合わせや送信を受ける'],['ノードの内部','検証・保存・ノード間の通信']],note:'仕組みをつかむための概念図です。'},
  reth:{caption:'Ethereumのノードでの分担',items:[['アプリ・ウォレット','JSON-RPCで問い合わせ・送信'],['Reth：実行側','実行・検証・状態の管理'],['コンセンサス側','履歴の選択・確定を追う']],note:'Rethとコンセンサス側はEngine APIで連携します。図の並びは処理の順序を表しません。'},
  send:{caption:'1つのReth内部で、追加依頼を渡す流れ',items:[['RPCの受付担当','取引の内容と送信者を読み取る'],['通常経路の内部キュー','「プールに追加して」という依頼を預かる'],['通常経路の追加担当','検証・追加の結果を返す。転送設定時は別RPCの結果を使う']],note:'返事の流れ：追加担当 → RPCの受付担当 → ウォレット。外部への転送を使わない標準経路を示しています。'},
  startup:{caption:'役割を分けて見る',items:[['コマンドを読む','設定と起動方法を決める'],['部品を準備する','保存・通信・プールなど'],['稼働を続ける','入力の処理と終了の監視']],note:'仕組みをつかむための概念図です。'},
  reading:{caption:'役割を分けて見る',items:[['疑問を決める','この処理は何を返す？'],['日本語で流れをつかむ','入力・出力・失敗'],['コードで確かめる','短い範囲を読み、説明へ戻る']],note:'仕組みをつかむための概念図です。'}
 };

 // A lesson is a fixed list of scenes; the reader only ever moves to the previous or next one.
 function scenes(lesson){
  const list=[{kind:'intro'}];
  lesson.paragraphs.forEach((p,i)=>list.push({kind:'point',index:i}));
  lesson.order.trails.forEach((t,ti)=>{
   t.steps.forEach((s,si)=>list.push({kind:'code',trail:ti,step:si}));
   (lesson.routes||[]).forEach((r,ri)=>{if(r.afterTrail===t.id)list.push({kind:'route',route:ri});});
  });
  if(lesson.check?.length)list.push({kind:'check'},{kind:'answer'});
  else list.push({kind:'answer'});
  return list;
 }
 const lessonById=id=>data.lessons.find(l=>l.id===id);
 const href=(lesson,n)=>lesson?`#/${lesson}/${n}`:'#/';

 function parse(){
  const m=location.hash.match(/^#\/([a-z]+)\/(\d+)$/);
  if(!m)return {home:true};
  const lesson=lessonById(m[1]);if(!lesson)return {home:true};
  const list=scenes(lesson),n=Math.min(Math.max(1,Number(m[2])),list.length);
  return {lesson,list,n};
 }

 // Terms are either shared ids (data.terms) or a lesson's own name/meaning pairs ("lesson:<id>:<n>").
 const termOf=key=>{const m=/^lesson:([a-z]+):(\d+)$/.exec(key);return m?lessonById(m[1])?.terms[Number(m[2])]:data.terms[key];};
 function termButtons(keys){
  const known=[...new Set(keys)].filter(termOf);
  if(!known.length)return '';
  return `<div class="cp-terms"><span class="cp-terms-label">用語</span>${known.map(k=>`<button type="button" class="cp-term" data-cp-kind="term" data-cp-term="${esc(k)}" aria-expanded="false">${esc(termOf(k).name)}</button>`).join('')}<div class="cp-term-def" hidden></div></div>`;
 }

 function diagramHtml(kind){
  const d=DIAGRAM[kind];if(!d)return '';
  return `<figure class="cp-diagram"><figcaption>${esc(d.caption)}</figcaption><ol>${d.items.map(([a,b])=>`<li><strong>${esc(a)}</strong><span>${esc(b)}</span></li>`).join('')}</ol><p>${esc(d.note)}</p></figure>`;
 }

 // A scene reference in a lesson's text (「流れNのM段目」, 「前の場面」 or 「次の場面」, optionally with 「の L…」) is a nav
 // link to that code scene, with the scene's number, and lands on the first row it names. here is the code scene the
 // text belongs to ({trail,step}), or null for the first scene's lead, a point or an answer. scripts/build-path.cjs checks that each reference
 // names a scene and rows of that scene's excerpt.
 const SCENE_REF=/(流れ(\d+)の(\d+)段目|前の場面|次の場面)(の\s*L(\d+)(?:\s*[–・、]\s*L\d+)*)?/g;
 function refHtml(lesson,list,text,here){
  const t=String(text??'');let out='',last=0;
  for(const m of t.matchAll(SCENE_REF)){
   const [trail,step]=m[2]?[Number(m[2])-1,Number(m[3])-1]:here?[here.trail,here.step+(m[1]==='次の場面'?1:-1)]:[-1,-1];
   const n=list.findIndex(s=>s.kind==='code'&&s.trail===trail&&s.step===step)+1;
   out+=esc(t.slice(last,m.index));last=m.index+m[0].length;
   out+=n?`<a class="cp-ref" data-cp-kind="nav" href="${href(lesson.id,n)}"${m[5]?` data-cp-ref-line="${m[5]}"`:''}>${esc(m[1])}（場面${n}）${esc(m[4]||'')}</a>`:esc(m[0]);
  }
  return out+esc(t.slice(last));
 }

 // Rows of a code scene that some text of the lesson names: a bare 「L…」 in the scene's own text, or a row of it named
 // from any scene through 「流れNのM段目の」, 「前の場面の」 or 「次の場面の」. L1–L3 names every row between them.
 const ROW_REF=/(流れ(\d+)の(\d+)段目の|次の場面の|前の場面の|このファイルの|[\w.-]+\.rs\s*)?\s*L(\d+)((?:\s*[–・、]\s*L\d+)*)/g;
 function namedRows(lesson,here){
  const rows=new Set();
  const read=(text,ti,si)=>{for(const m of String(text??'').matchAll(ROW_REF)){
   const [trail,step]=m[2]?[Number(m[2])-1,Number(m[3])-1]:m[1]==='次の場面の'?[ti,si+1]:m[1]==='前の場面の'?[ti,si-1]:m[1]?[-1,-1]:[ti,si];
   if(trail!==here.trail||step!==here.step)continue;
   let prev=Number(m[4]);rows.add(prev);
   for(const x of m[5].matchAll(/([–・、])\s*L(\d+)/g)){const n=Number(x[2]);for(let k=x[1]==='–'?prev+1:n;k<=n;k++)rows.add(k);prev=n;}
  }};
  lesson.order.trails.forEach((t,ti)=>t.steps.forEach((st,si)=>{const c=data.contexts[st.context];for(const x of [c.intro,st.via?.why,...c.lines.map(l=>l.explanation)])read(x,ti,si);}));
  for(const x of [...lesson.paragraphs.map(p=>p[1]),lesson.check?.[1]])read(x,-1,-1);
  return rows;
 }

 // The source excerpt with each explained line's Japanese note placed directly under it. Beside the explanation, a row
 // the reader is sent to (marked, explained or named by the lesson) wraps at the pane's edge, aligned after its
 // indentation, and shows ↪ in the line-number column for each row it continues on. Any other row stays one row high and
 // ends in … where the pane cuts it (path.css); the whole file shows every row wrapped.
 function codeHtml(step,ctx,ref,named){
  const notes=new Map();
  const add=(line,role,text)=>{const list=notes.get(line)||[];if(!list.some(n=>n.role===role&&n.text===text))list.push({role,text});notes.set(line,list);};
  for(const l of ctx.lines)add(l.line,l.label,l.explanation);
  // A marked line without a written explanation carries only its role, as a tag on the line itself.
  const tags=new Map();
  for(const m of step.landmarks){const t=tags.get(m.line)||[];const r=ROLE[m.role]||m.role;if(!t.includes(r))t.push(r);tags.set(m.line,t);}
  const rows=ctx.source.code.split('\n').map((code,i)=>{
   const line=ctx.source.start+i,ns=notes.get(line)||[],tg=tags.get(line);
   const wrap=!!(tg||ns.length||named.has(line));
   return `<div class="cp-line${tg?' is-marked':''}${wrap?' cp-wrap':''}" data-cp-line="${line}"><span class="cp-ln">${line}</span><span class="cp-tag-slot">${tg?`<span class="cp-tag">${tg.map(esc).join('・')}</span>`:''}</span>${codeText(code,wrap)}</div>`+
    ns.map(n=>`<div class="cp-note" data-cp-note-for="${line}"><span class="cp-note-head">L${line}${n.role?' · '+esc(n.role):''}</span>${n.text?`<span class="cp-note-text">${ref(n.text)}</span>`:''}</div>`).join('');
  }).join('');
  return `<div class="cp-code" role="region" aria-label="原文 ${esc(ctx.source.path)} L${ctx.source.start}–${ctx.source.end}"><p class="cp-code-file"><span class="cp-code-path">${esc(ctx.source.path)} <span class="cp-code-range">L${ctx.source.start}–${ctx.source.end} · Reth ${esc(data.version)}</span></span></p><div class="cp-code-body">${rows}</div></div>`;
 }
 // One row of source: its indentation, then its text. A row that wraps breaks preferably before a . or after ( , or ::
 // (Chromium breaks at <wbr> even in white-space:pre, so a row that stays one row high gets none).
 const codeText=(line,wrap)=>{const [,ind,rest]=/^(\s*)(.*)$/.exec(line),text=esc(rest);return `<code>${ind?`<span class="cp-ind">${esc(ind)}</span>`:''}<span class="cp-src">${rest?wrap?text.replace(/(?=\.\w)|(?<=[(,]|::)(?=\S)/g,'<wbr>'):text:ind?'':' '}</span></code>`;};

 function viaText(lesson,trail,step,si,ref){
  const v=step.via;if(!v)return si===0?'この流れの出発点です。':'';
  const fromId=v.from||trail.steps[si-1].context,from=data.contexts[fromId];
  // The same function going on is not a call: the reader keeps reading the function the previous scene was in.
  if(v.kind==='continue')return `「${esc(from.title)}」と同じ関数 <code>${esc(v.fn)}</code> の、後の部分です（呼び出しではありません）。`;
  if(v.kind==='related')return `「${esc(from.title)}」に関連する処理です（呼び出しではありません）。${v.why?ref(v.why):''}`;
  return `「${esc(from.title)}」の L${v.line} <code>${esc(v.match)}</code> ${esc(VIA[v.kind]||'から続きます')}。`;
 }

 function sceneHtml(lesson,list,n){
  const s=list[n-1],L=lesson;
  if(s.kind==='intro')return `<p class="cp-kicker">${esc(L.group)}</p><h1 class="cp-focus" tabindex="-1">${esc(L.title)}</h1><p class="cp-question">${esc(L.question)}</p><p class="cp-goal">${esc(L.goal)}</p><p>${refHtml(L,list,L.lead,null)}</p>${diagramHtml(L.diagram)}${termButtons(L.terms.map((t,i)=>`lesson:${L.id}:${i}`))}`;
  if(s.kind==='point'){const [h,t]=L.paragraphs[s.index];return `<p class="cp-kicker">${esc(L.title)} · 要点 ${s.index+1} / ${L.paragraphs.length}</p><h2 class="cp-focus" tabindex="-1">${esc(h)}</h2><p class="cp-point">${refHtml(L,list,t,null)}</p>`;}
  if(s.kind==='code'){
   const trail=L.order.trails[s.trail],step=trail.steps[s.step],ctx=data.contexts[step.context],ref=t=>refHtml(L,list,t,s);
   return `<p class="cp-kicker">コードで確かめる · 流れ${s.trail+1}（全${L.order.trails.length}）の${s.step+1}段目（全${trail.steps.length}段）</p><p class="cp-trail">${esc(trail.title)}</p><div class="cp-split"><div class="cp-explain"><h2 class="cp-focus" tabindex="-1">${esc(ctx.title)}</h2><p class="cp-via">${viaText(L,trail,step,s.step,ref)}</p>${ctx.intro?`<p>${ref(ctx.intro)}</p>`:''}<p class="cp-hint">${HINT}</p>${termButtons(ctx.terms)}</div>${codeHtml(step,ctx,ref,namedRows(L,s))}</div>`;
  }
  if(s.kind==='route'){
   const r=L.routes[s.route];let file='';
   const rows=r.rows.map(x=>{const head=x.path!==file?`<p class="cp-route-file">${esc(x.path)}</p>`:'';file=x.path;
    return `<li class="cp-route-step">${head}<div class="cp-line is-marked" data-cp-line="${x.line}"><span class="cp-ln">${x.line}</span><span class="cp-tag-slot"><span class="cp-tag">${esc(ROLE[x.role]||x.role)}</span></span><code>${esc(x.code.trim())}</code></div><div class="cp-note" data-cp-note-for="${x.line}"><span class="cp-note-text">${esc(x.note)}</span></div></li>`;}).join('');
   return `<p class="cp-kicker">コードで確かめる · 結果が戻る道</p><h2 class="cp-focus" tabindex="-1">${esc(r.title)}</h2><p class="cp-lead">${esc(r.lead)}</p><p class="cp-hint">上から下へ、結果が戻る順に並べています。各行は、前の場面で読んだ原文の一行です。</p><div class="cp-code cp-route" role="region" aria-label="${esc(r.title)}"><ol class="cp-route-list">${rows}</ol></div>`;
  }
  if(s.kind==='check')return `<p class="cp-kicker">${esc(L.title)} · 自分の言葉で確かめる</p><h2 class="cp-focus" tabindex="-1">${esc(L.check[0])}</h2><p class="cp-hint">答えを考えてから「次へ」で確かめます。</p>`;
  const i=data.lessons.indexOf(L),next=data.lessons[i+1];
  return `<p class="cp-kicker">${esc(L.title)} · まとめ</p><h2 class="cp-focus" tabindex="-1">${L.check?.length?'答えの例':'このレッスンのまとめ'}</h2>${L.check?.length?`<p class="cp-point">${refHtml(L,list,L.check[1],null)}</p>`:''}<p>${esc(L.bridge)}</p>${L.sources.length?`<p class="cp-sources">参考資料（外部サイト）：${L.sources.map(x=>`<a data-cp-kind="nav" href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.title)}</a>`).join('、')}</p>`:''}${next?`<p class="cp-hint">次のレッスン：${esc(next.title)}</p>`:'<p class="cp-hint">これで全てのレッスンを読み終えました。</p>'}`;
 }

 // What the next scene is called, so a reader can tell what 次へ will show before pressing it.
 function sceneName(lesson,s){
  if(s.kind==='point')return lesson.paragraphs[s.index][0];
  if(s.kind==='code')return data.contexts[lesson.order.trails[s.trail].steps[s.step].context].title;
  if(s.kind==='route')return lesson.routes[s.route].title;
  if(s.kind==='check')return '自分の言葉で確かめる';
  return lesson.check?.length?'答えの例':'このレッスンのまとめ';
 }

 function navHtml(lesson,list,n){
  const i=data.lessons.indexOf(lesson),next=data.lessons[i+1],last=n===list.length;
  const prev=n>1?`<a class="cp-btn" data-cp-kind="nav" href="${href(lesson.id,n-1)}">← 前へ</a>`:`<button class="cp-btn" type="button" disabled>← 前へ</button>`;
  const fwd=!last?`<a class="cp-btn cp-btn-main" data-cp-kind="nav" href="${href(lesson.id,n+1)}">次へ →</a>`:next?`<a class="cp-btn cp-btn-main" data-cp-kind="nav" href="${href(next.id,1)}">次のレッスンへ →</a>`:`<a class="cp-btn cp-btn-main" data-cp-kind="nav" href="#/">ホームへ</a>`;
  return `<nav class="cp-nav" aria-label="場面の移動">${prev}<span class="cp-where"><span class="cp-progress" aria-live="polite">場面 ${n} / ${list.length}</span>${last?'':`<span class="cp-next">次の場面：${esc(sceneName(lesson,list[n]))}</span>`}</span>${fwd}</nav>`;
 }

 function homeHtml(){
  const last=recall(),cont=last&&lessonById(last.lesson);
  const start=cont?`<a class="cp-btn cp-btn-main" data-cp-kind="nav" href="${href(last.lesson,last.scene)}">続きから読む：${esc(cont.title)}（場面 ${last.scene}） →</a>`:`<a class="cp-btn cp-btn-main" data-cp-kind="nav" href="${href(data.lessons[0].id,1)}">最初から読む →</a>`;
  return `<h1 class="cp-focus" tabindex="-1">ブロックチェーンの基礎から、Rethのコードへ</h1><p class="cp-lead">「署名済みの取引を送ったあと、何が起きるか」を、Rethの実際のコードで説明できるようになることを目指します。ブロックチェーンもRustも知らなくて構いません。上から順に読みます。</p>${start}<ol class="cp-lessons">${data.lessons.map((l,i)=>`<li><a data-cp-kind="nav" href="${href(l.id,1)}"><span class="cp-lesson-num">${i+1}</span><span class="cp-lesson-text"><strong>${esc(l.title)}</strong><span>${esc(l.question)}</span></span></a></li>`).join('')}</ol><p class="cp-credit">コードの抜粋は <a data-cp-kind="nav" href="https://github.com/${esc(data.repository)}/tree/${esc(data.commit)}" target="_blank" rel="noopener">Reth</a>（コミット <code>${esc(data.commit.slice(0,12))}</code>）から引用しています。Rethのライセンス：<a data-cp-kind="nav" href="reth-LICENSE-MIT.txt" target="_blank" rel="noopener">MIT License</a></p>`;
 }

 // Local helpers. Only local-app/server.mjs answers /api/capabilities; on static hosting the request fails and
 // neither helper is shown. A server that serves another commit than this data counts as no server.
 let caps={source:false,ask:false};
 let current=null;   // the code scene on screen: {path,start,end,heading}
 let viewer=null;    // the whole file while it is open: {path,start,end,returnTo:{scroll,opener,selection}}
 let selection=null; // contiguous lines picked in the code on screen: {path,start,end}
 let cursor=null;    // where the keyboard extends the selection from: {anchor,line}
 const MAX_ASK_LINES=200,ASK_HINT='行を選ぶと、意味を Claude に聞けます（キーボードは原文で ↓）。';

 // Adds the helpers to the code scene on screen. Runs after every render and once more when the capabilities arrive.
 function decorate(){
  const code=current&&root.querySelector('.cp-scene-code .cp-code');if(!code)return;
  if(caps.source&&!code.querySelector('.cp-open-file'))code.querySelector('.cp-code-file').insertAdjacentHTML('beforeend','<button type="button" class="cp-open-file" data-cp-kind="source">ファイル全体を開く</button>');
  if(caps.ask){
   pickable(code.querySelector('.cp-code-body'),'原文');
   root.querySelector('.cp-scene-code .cp-hint').textContent=HINT+ASK_HINT;
  }
  paintSelection();placeAsk();
 }
 // A code pane whose lines can be picked with the keyboard as well as with the mouse.
 function pickable(body,name){
  body.tabIndex=0;body.dataset.cpKind='ask';body.setAttribute('role','group');
  body.setAttribute('aria-label',`${name}。↓ と ↑ で行を選び、Shift と一緒に押すと範囲を広げ、Enter で意味を聞きます`);
 }

 // The code pane on screen whose lines can be picked: the open file, or else the code scene's excerpt.
 const codeBody=()=>caps.ask?(viewer?root.querySelector('.cp-file'):current&&root.querySelector('.cp-scene-code .cp-code-body')):null;
 const codePath=()=>(viewer||current).path;

 // Shows the picked lines, and the control that asks about them in the bar above the code (the code header, or the whole
 // file's bar): never among the rows, so picking moves no row, and always in sight.
 function paintSelection(){
  const body=codeBody();if(!body)return;
  const sel=selection?.path===codePath()?selection:null;
  for(const l of body.querySelectorAll('[data-cp-line]')){const n=Number(l.dataset.cpLine);l.classList.toggle('is-selected',!!sel&&n>=sel.start&&n<=sel.end);}
  const bar=viewer?root.querySelector('.cp-viewer-bar'):root.querySelector('.cp-scene-code .cp-code-file');if(!bar)return;
  const pick=bar.querySelector('.cp-ask-pick')||bar.appendChild(Object.assign(document.createElement('span'),{className:'cp-ask-pick'}));
  pick.hidden=!sel;if(!sel)return;
  const size=sel.end-sel.start+1;
  pick.innerHTML=size>MAX_ASK_LINES?`<span class="cp-ask-limit">聞けるのは ${MAX_ASK_LINES} 行までです（いま ${size} 行）</span>`:`<button type="button" class="cp-ask-open" data-cp-kind="ask"${ask.phase==='sending'?' disabled':''}>この部分の意味を聞く</button><span class="cp-ask-lines">L${sel.start}–L${sel.end}</span>`;
 }
 function setSelection(s){selection=s;cursor=s&&{anchor:s.start,line:s.end};paintSelection();}

 // The lines whose code text a mouse selection covers. A selection that only touches a line's edge (a triple click
 // ends at the start of the next line) does not take that line.
 function takeMouseSelection(){
  const body=codeBody(),sel=getSelection();
  if(!body||!sel.rangeCount||sel.isCollapsed)return;
  const range=sel.getRangeAt(0);if(!body.contains(range.commonAncestorContainer))return;
  const lines=[];
  for(const l of body.querySelectorAll('[data-cp-line]')){
   const r=document.createRange();r.selectNodeContents(l.querySelector('code'));
   if(range.compareBoundaryPoints(Range.START_TO_START,r)>0)r.setStart(range.startContainer,range.startOffset);
   if(range.compareBoundaryPoints(Range.END_TO_END,r)<0)r.setEnd(range.endContainer,range.endOffset);
   if(r.toString())lines.push(Number(l.dataset.cpLine));
  }
  if(lines.length)setSelection({path:codePath(),start:lines[0],end:lines.at(-1)});
 }

 // ↓ / ↑ pick one line (the first time, the top line in view); with Shift they extend the range; Enter asks.
 function pickWithKeys(e){
  const body=codeBody();if(!body||e.target!==body)return;
  if(e.key==='Enter'&&selection){e.preventDefault();return openAsk();}
  if(e.key!=='ArrowDown'&&e.key!=='ArrowUp')return;
  const all=body.querySelectorAll('[data-cp-line]');if(!all.length)return;
  e.preventDefault();
  if(selection?.path!==codePath()){const top=body.getBoundingClientRect().top,first=[...all].find(l=>l.getBoundingClientRect().top>=top)||all[0];const n=Number(first.dataset.cpLine);setSelection({path:codePath(),start:n,end:n});}
  else{
   const lo=Number(all[0].dataset.cpLine),hi=Number(all[all.length-1].dataset.cpLine);
   const line=Math.min(hi,Math.max(lo,cursor.line+(e.key==='ArrowDown'?1:-1))),anchor=e.shiftKey?cursor.anchor:line;
   selection={path:codePath(),start:Math.min(anchor,line),end:Math.max(anchor,line)};cursor={anchor,line};paintSelection();
  }
  body.querySelector(`[data-cp-line="${cursor.line}"]`).scrollIntoView({block:'nearest'});
 }

 // Asking is a small state machine: closed → ready(selection, question draft) → sending → answered | failed, and from
 // answered or failed back to ready (new lines) or sending (same lines). Nothing leaves sending but its result, so a
 // request is never sent twice and its answer is never dropped.
 const ASK_NEXT={closed:{open:'ready'},ready:{open:'ready',send:'sending',close:'closed'},sending:{answer:'answered',fail:'failed'},answered:{open:'ready',send:'sending',close:'closed'},failed:{open:'ready',send:'sending',close:'closed'}};
 const ask={phase:'closed',selection:null,scene:'',question:'',answer:'',error:'',since:0};
 const drawer=document.createElement('aside');
 drawer.className='cp-ask';drawer.hidden=true;drawer.setAttribute('aria-label','Claude に聞く');
 drawer.innerHTML='<div class="cp-ask-head"><div class="cp-ask-head-row"><p class="cp-ask-title">この部分の意味を聞く</p><button type="button" class="cp-ask-close" data-cp-kind="ask">閉じる</button></div><p class="cp-ask-scene"></p><p class="cp-ask-target"></p></div><label class="cp-ask-label" for="cp-ask-question">質問（空のままでも送れます）</label><textarea id="cp-ask-question" class="cp-ask-question" data-cp-kind="ask" rows="3" maxlength="1000"></textarea><button type="button" class="cp-btn cp-btn-main cp-ask-send" data-cp-kind="ask">送信</button><p class="cp-ask-status" role="status">Claude が答えています…（最大 3 分） <span class="cp-ask-elapsed" aria-hidden="true"></span></p><p class="cp-ask-error" role="alert"></p><section class="cp-ask-answer"><p class="cp-ask-answer-label">AI の回答（未検証）</p><p class="cp-ask-asked"></p><div class="cp-ask-answer-text"></div></section>';
 const part=s=>drawer.querySelector(s);
 function askTo(event,patch){
  const next=ASK_NEXT[ask.phase][event];if(!next)return false;
  Object.assign(ask,patch,{phase:next});paintAsk();return true;
 }
 function paintAsk(){
  const {phase,selection:s}=ask,sending=phase==='sending';
  if(s)part('.cp-ask-target').textContent=`${s.path} L${s.start}–L${s.end}`;
  // The drawer covers the explanation, so it names the scene it was opened from; the answer shows what it answers.
  part('.cp-ask-scene').textContent=ask.scene;
  part('.cp-ask-question').readOnly=sending;part('.cp-ask-send').disabled=sending;part('.cp-ask-close').disabled=sending;
  drawer.setAttribute('aria-busy',String(sending));
  part('.cp-ask-status').hidden=!sending;part('.cp-ask-elapsed').textContent=sending?'0 秒':'';
  part('.cp-ask-error').hidden=phase!=='failed';part('.cp-ask-error').textContent=phase==='failed'?ask.error:'';
  part('.cp-ask-answer').hidden=phase!=='answered';part('.cp-ask-answer-text').textContent=phase==='answered'?ask.answer:'';
  part('.cp-ask-asked').textContent=phase==='answered'?`送った質問：${ask.question||'（入力なし）'}`:'';
  placeAsk();paintSelection();
 }
 // The drawer takes the explanation's place beside the code (or opens beside the whole file), so it never covers
 // the code, the picked lines or the navigation bar.
 function placeAsk(){
  const host=viewer?root.querySelector('.cp-viewer-main'):current&&root.querySelector('.cp-scene-code .cp-split'),show=ask.phase!=='closed'&&!!host;
  root.querySelector('.cp-viewer-main')?.classList.toggle('is-asking',show);
  const explain=root.querySelector('.cp-scene-code .cp-explain');if(explain)explain.hidden=show&&!viewer;
  drawer.hidden=!show;
  // Moving the drawer resets its scroll; keep the reader's place (the answer, usually).
  if(show&&drawer.parentElement!==host){const top=drawer.scrollTop;host.prepend(drawer);drawer.scrollTop=top;}
 }
 function openAsk(){
  if(!selection||selection.end-selection.start>=MAX_ASK_LINES)return;
  if(askTo('open',{selection:{...selection},scene:current.heading,answer:'',error:''}))part('.cp-ask-question').focus();
 }
 function closeAsk(){if(askTo('close'))codeBody()?.focus({preventScroll:true});}
 async function sendAsk(){
  const question=part('.cp-ask-question').value.trim(),{path,start,end}=ask.selection;
  if(!askTo('send',{question,answer:'',error:'',since:Date.now()}))return;
  const tick=setInterval(()=>{part('.cp-ask-elapsed').textContent=`${Math.round((Date.now()-ask.since)/1000)} 秒`;},1000);
  let result;
  try{
   const r=await fetch('/api/ask',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({path,start,end,question,scene:ask.scene}),signal:AbortSignal.timeout(200000)});
   const body=await r.json().catch(()=>null);
   result=typeof body?.answer==='string'?{answer:body.answer}:{error:body?.error||`回答を得られませんでした（HTTP ${r.status}）`};
  }catch(e){result={error:e.name==='TimeoutError'?'時間内に回答がありませんでした':'サーバーに届きませんでした'};}
  clearInterval(tick);
  if(!('answer' in result))return askTo('fail',{error:result.error});
  askTo('answer',{answer:result.answer});
  // The answer starts where the reader looks first, right under the drawer's head (its title, 閉じる and the lines asked
  // about stay in view while the drawer scrolls); the form above the answer stays one scroll away. Focus does not move.
  if(!drawer.hidden)drawer.scrollTop+=part('.cp-ask-answer').getBoundingClientRect().top-part('.cp-ask-head').getBoundingClientRect().bottom-8;
 }

 const files=new Map();
 const fileLines=path=>{
  if(!files.has(path))files.set(path,fetch('/api/source?path='+encodeURIComponent(path)).then(r=>{if(!r.ok)throw Error('HTTP '+r.status);return r.text();})
   .then(t=>(t.endsWith('\n')?t.slice(0,-1):t).split('\n')).catch(e=>{files.delete(path);throw e;}));
  return files.get(path);
 };

 // The whole file at the pinned commit, over the scene. The URL stays the scene's, and the scene underneath is
 // left as it was, so closing returns to the same scene, code-pane scroll and selected lines.
 function openFile(opener){
  const {path,start,end}=current,pane=root.querySelector('.cp-code-body'),v={path,start,end,returnTo:{scroll:pane.scrollTop,opener,selection}};
  viewer=v;
  root.querySelector('.cp-scene').inert=true;
  root.insertAdjacentHTML('beforeend',`<section class="cp-viewer" aria-label="${esc(path)} の全体"><div class="cp-viewer-bar"><button type="button" class="cp-btn" data-cp-kind="source">← 場面に戻る</button><p class="cp-viewer-file"><code>${esc(path)}</code><span>場面の範囲 L${start}–L${end} · Reth ${esc(data.version)} · Esc で戻る</span></p></div><div class="cp-viewer-main"><div class="cp-file" tabindex="0" data-cp-kind="source" role="group" aria-label="${esc(path)} の全体（場面の範囲 L${start}–L${end}）"><p class="cp-file-status">読み込んでいます…</p></div></div></section>`);
  const body=root.querySelector('.cp-file');
  if(caps.ask)pickable(body,`${path} の全体（場面の範囲 L${start}–L${end}）`);
  placeAsk();
  body.focus();
  fileLines(path).then(lines=>{
   if(viewer!==v)return;
   body.innerHTML=lines.map((t,i)=>`<div class="cp-file-line${i+1>=start&&i+1<=end?' is-scene':''}" data-cp-line="${i+1}"><span class="cp-file-ln">L${i+1}</span>${codeText(t,true)}</div>`).join('');
   const first=body.querySelector(`[data-cp-line="${start}"]`);
   body.scrollTop=Math.max(0,first.offsetTop-3*first.offsetHeight);
   paintSelection();
  },()=>{if(viewer===v)body.innerHTML='<p class="cp-file-status">ファイルを読み込めませんでした。「← 場面に戻る」で場面へ戻れます。</p>';});
 }
 function closeFile(){
  const {returnTo}=viewer;viewer=null;
  root.querySelector('.cp-scene').inert=false;
  setSelection(returnTo.selection);placeAsk();
  root.querySelector('.cp-viewer').remove();
  root.querySelector('.cp-code-body').scrollTop=returnTo.scroll;
  returnTo.opener.focus({preventScroll:true});
 }
 // Lesson figures (data.figures, checked by scripts/build-path.cjs) draw states or steps and what moves
 // between them. A point scene draws its figure in full; each part with a source row is a nav link to the
 // code scene that marks that row. A code scene draws the same figure small, with the parts it reads
 // highlighted and no links.
 let figJump=null;
 const figSceneOf=(lesson,list,context)=>list.findIndex(s=>s.kind==='code'&&lesson.order.trails[s.trail].steps[s.step].context===context)+1;
 // Columns are the framed nodes an edge touches (a group shares one column), in authored order. An edge
 // between neighbouring columns sits in the gap between them; any other edge leaves from under its column.
 function figLayout(f){
  const nodes=f[f.kind],touched=new Set(f.edges.flatMap(e=>[e.from,e.to])),cols=[];
  for(const n of nodes){
   if(n.outside||!(touched.has(n.id)||n.group))continue;
   const key=n.group||n.id;let c=cols.find(x=>x.key===key);
   if(!c)cols.push(c={key,group:n.group||null,nodes:[]});
   c.nodes.push(n);
  }
  const colOf=id=>cols.findIndex(c=>c.nodes.some(n=>n.id===id));
  const gaps=cols.slice(1).map(()=>[]),exits=cols.map(()=>[]);
  for(const e of f.edges){
   const a=colOf(e.from),b=colOf(e.to);
   if(a>=0&&b>=0&&Math.abs(a-b)===1)gaps[Math.min(a,b)].push({e,dir:b>a?'fwd':'back'});
   else exits[Math.max(a,0)].push(e);
  }
  const node=id=>nodes.find(n=>n.id===id);
  // A part names its row's file by the shortest end of the path that no other file of the figure shares (tree/mod.rs).
  const paths=[...new Set([...nodes,...f.edges].filter(x=>x.at).map(x=>data.contexts[x.at.context].source.path))];
  const file=p=>{const parts=p.split('/');let k=1;while(paths.some(q=>q!==p&&('/'+q).endsWith('/'+parts.slice(-k).join('/'))))k++;return parts.slice(-k).join('/');};
  return {cols,gaps,exits,rest:nodes.filter(n=>!n.outside&&colOf(n.id)<0),node,name:id=>node(id).name,file};
 }
 function figLink(lesson,list,x,cls,body,mini){
  if(mini||!x.at)return `<span class="${cls}">${body}</span>`;
  return `<a class="${cls}" data-cp-kind="nav" data-cp-fig-line="${x.at.line}" href="${href(lesson.id,figSceneOf(lesson,list,x.at.context))}">${body}</a>`;
 }
 const figAt=(L,x)=>x.at?`<span class="cp-fig-at">${esc(L.file(data.contexts[x.at.context].source.path))} L${x.at.line}</span>`:'';
 function figNodeHtml(lesson,list,L,n,mini,focus){
  const cls='cp-fig-node'+(n.outside?' cp-fig-out':'')+(focus?.includes(n.id)?' cp-fig-on':'');
  return figLink(lesson,list,n,cls,mini?`<strong class="cp-fig-name">${esc(n.short||n.name)}</strong>`:`<strong class="cp-fig-name">${esc(n.name)}</strong> <span class="cp-fig-meaning">${esc(n.meaning)}</span> ${figAt(L,n)}`,mini);
 }
 function figEdgeHtml(lesson,list,L,e,dir,mini,on){
  const cls='cp-fig-edge'+(e.kind==='notify'?' cp-fig-notify':'')+(on?' cp-fig-on':'');
  return figLink(lesson,list,e,cls,`<span class="cp-fig-arrow" data-cp-dir="${dir}"></span><span class="cp-fig-label"><span class="cp-fig-sr">${esc(L.name(e.from))} から ${esc(L.name(e.to))} へ：</span>${mini?'':`<span class="cp-fig-when">${esc(e.when)}</span> ${figAt(L,e)}`}</span>`,mini);
 }
 // focus is null for the full figure, or the ids a code scene reads. Small, a gap shows one arrow per
 // direction, highlighted when the scene reads any edge it stands for, and parts off the band show only
 // when the scene reads them.
 function figureHtml(lesson,list,f,focus){
  const mini=!!focus,L=figLayout(f),on=x=>!!focus?.includes(x.id),nodeHtml=n=>figNodeHtml(lesson,list,L,n,mini,focus);
  const col=c=>c.group?`<div class="cp-fig-group">${mini?'':`<span class="cp-fig-group-name">${esc(c.group)}</span>`}<div class="cp-fig-group-nodes">${c.nodes.map(nodeHtml).join('')}</div></div>`:nodeHtml(c.nodes[0]);
  const gap=g=>`<div class="cp-fig-gap">${(mini?['fwd','back'].map(d=>g.filter(x=>x.dir===d)).filter(x=>x.length).map(x=>({...x[0],on:x.some(y=>on(y.e))})):g.map(x=>({...x,on:false}))).map(x=>figEdgeHtml(lesson,list,L,x.e,x.dir,mini,x.on)).join('')}</div>`;
  const band=`<div class="cp-fig-band">${L.cols.map((c,i)=>(i?gap(L.gaps[i-1]):'')+`<div class="cp-fig-cell${c.group?' cp-fig-cell-group':''}">${col(c)}</div>`).join('')}</div>`;
  const rest=L.rest.filter(n=>!mini||on(n)),exits=L.exits.map(es=>es.filter(e=>!mini||on(e)||on(L.node(e.to))));
  const restHtml=rest.length?`<div class="cp-fig-rest">${rest.map(nodeHtml).join('')}</div>`:'';
  const exitsHtml=exits.some(x=>x.length)?`<div class="cp-fig-exits">${L.cols.map((c,i)=>(i?'<div class="cp-fig-gap"></div>':'')+`<div class="cp-fig-cell">${exits[i].map(e=>`<div class="cp-fig-exit">${figEdgeHtml(lesson,list,L,e,'down',mini,on(e))}${nodeHtml(L.node(e.to))}</div>`).join('')}</div>`).join('')}</div>`:'';
  const body=f.frame?`<div class="cp-fig-frame"><span class="cp-fig-frame-name">${esc(f.frame)}</span>${band}${restHtml}</div>${exitsHtml}`:band+restHtml+exitsHtml;
  // In words, what the scene reads: the moves it reads, or else the parts it decides.
  const edges=mini?f.edges.filter(on):[],parts=mini&&!edges.length?f[f.kind].filter(on):[];
  const read=edges.map(e=>`${esc(L.name(e.from))} → ${esc(L.name(e.to))}：${esc(e.when)}`).concat(parts.length?[`読む箇所：${parts.map(n=>esc(n.name)).join('・')}`]:[]);
  return `<figure class="cp-fig cp-fig-${esc(f.kind)}${mini?' cp-fig-mini':''}"><figcaption class="${mini?'cp-fig-sr':'cp-fig-title'}">${mini?'図での位置：':''}${esc(f.title)}</figcaption>${body}`+
   (mini?(read.length?`<ul class="cp-fig-read">${read.map(x=>`<li>${x}</li>`).join('')}</ul>`:''):`<p class="cp-fig-caption">${esc(f.caption)}<span class="cp-fig-hint">枠や矢印を押すと、根拠の行を示す場面へ進みます。</span></p>`)+'</figure>';
 }
 // Adds the figure a scene names: in full beside a point's text, or small under a code scene's title. Returns the
 // row a figure link named when the reader arrived by one, marked as the link's target.
 function drawFigures(lesson,list,n){
  const s=list[n-1],jump=figJump;figJump=null;
  if(s.kind==='point'){
   const ref=lesson.paragraphs[s.index][2],f=ref&&data.figures?.[ref.replace(/^figure:/,'')];
   if(!f)return null;
   const scene=root.querySelector('.cp-scene');scene.classList.add('cp-scene-fig');scene.insertAdjacentHTML('beforeend',figureHtml(lesson,list,f,null));
  }
  if(s.kind!=='code')return null;
  const m=lesson.order.trails[s.trail].steps[s.step].map,f=m&&data.figures?.[m.figure];
  if(f)root.querySelector('.cp-explain h2')?.insertAdjacentHTML('afterend',figureHtml(lesson,list,f,m.focus));
  const row=jump?.hash===location.hash&&root.querySelector(`.cp-code-body .cp-line[data-cp-line="${jump.line}"]`);
  if(!row)return null;
  row.classList.add('cp-fig-target');
  return jump.line;
 }
 root.addEventListener('click',e=>{const a=e.target.closest('[data-cp-fig-line],[data-cp-ref-line]');if(a)figJump={hash:a.getAttribute('href'),line:Number(a.dataset.cpFigLine??a.dataset.cpRefLine)};});

 // Where the code pane opens. A marked row counts together with the notes under it. The pane shows one block whole:
 // the row a figure link or a scene reference named (marked or not), or else the first marked row. Among the positions
 // that do, it takes the one that shows the most marked blocks whole, then the one that cuts the fewest at an edge, then
 // the earliest. Without a link, a first marked row that fits under the excerpt's first lines leaves the pane at its
 // start. Measured once the scene's layout is final.
 function landingScroll(pane,line){
  const H=pane.clientHeight,box=pane.getBoundingClientRect(),y=e=>e.getBoundingClientRect().top-box.top-pane.clientTop+pane.scrollTop;
  const block=l=>{let e=l;while(e.nextElementSibling?.classList.contains('cp-note'))e=e.nextElementSibling;return {line:Number(l.dataset.cpLine),top:y(l),row:l.offsetHeight,bottom:y(e)+e.offsetHeight};};
  const blocks=[...pane.querySelectorAll('.cp-line.is-marked')].map(block),named=line!=null&&pane.querySelector(`.cp-line[data-cp-line="${line}"]`);
  const focus=blocks.find(b=>b.line===line)||(named?block(named):blocks[0]);
  if(!focus||line==null&&focus.top+focus.row<=H-24)return 0;
  const max=pane.scrollHeight-H,hi=Math.min(max,focus.top),lo=Math.min(hi,Math.max(0,Math.ceil(focus.bottom-H)));
  const whole=(b,s)=>b.top>=s-0.5&&b.bottom<=s+H+0.5,cut=(b,s)=>!whole(b,s)&&b.top<s+H-0.5&&b.bottom>s+0.5;
  // A block turns whole at bottom-H and leaves the top at bottom, so the best positions start at one of these.
  const rank=s=>[-blocks.filter(b=>whole(b,s)).length,blocks.filter(b=>cut(b,s)).length,s];
  const better=(a,b)=>{const x=rank(a),z=rank(b);return x[0]-z[0]||x[1]-z[1]||x[2]-z[2];};
  return [lo,...blocks.flatMap(b=>[Math.ceil(b.bottom-H),Math.ceil(b.bottom)])].filter(s=>s>=lo&&s<=hi).sort(better)[0];
 }
 let landing=null; // the code pane's opening position: {pane, line, scroll}, until the reader scrolls it
 function land(line){
  const pane=root.querySelector('.cp-scene-code .cp-code-body');
  landing=null;if(!pane)return;
  pane.scrollTop=landingScroll(pane,line);landing={pane,line,scroll:pane.scrollTop};
 }

 function render(){
  if(!data){root.innerHTML='<p>データを読み込めませんでした。</p>';return;}
  document.getElementById('cp-target').textContent=`Reth ${data.version}`;
  const r=parse();
  viewer=null;current=null;selection=null;cursor=null;
  // A drawer that was on screen closes with its scene; one still waiting for its answer stays.
  if(!drawer.hidden)askTo('close');
  if(r.home){document.title='Rethを基礎から読む · Code Reading Studio';root.className='cp-home';root.innerHTML=homeHtml();}
  else{
   const {lesson,list,n}=r,s=list[n-1];
   document.title=`${lesson.title}（${n} / ${list.length}） · Code Reading Studio`;
   root.className='cp-lesson cp-scene-'+s.kind;
   root.innerHTML=`<article class="cp-scene">${sceneHtml(lesson,list,n)}</article>${navHtml(lesson,list,n)}`;
   remember({lesson:lesson.id,scene:n});
   if(s.kind==='code'){const ctx=data.contexts[lesson.order.trails[s.trail].steps[s.step].context];current={path:ctx.source.path,start:ctx.source.start,end:ctx.source.end,heading:ctx.title};}
  }
  decorate();
  // The code pane's height is final only after decorate (its button in the code header) and the small figure.
  land(r.home?null:drawFigures(r.lesson,r.list,r.n));
  scrollTo(0,0);
  root.querySelector('.cp-focus')?.focus({preventScroll:true});
 }

 root.addEventListener('click',e=>{
  if(e.target.closest('.cp-open-file'))return openFile(e.target.closest('.cp-open-file'));
  if(e.target.closest('.cp-viewer-bar .cp-btn'))return closeFile();
  if(e.target.closest('.cp-ask-open'))return openAsk();
  if(e.target.closest('.cp-ask-send'))return sendAsk();
  if(e.target.closest('.cp-ask-close'))return closeAsk();
  // A plain click in the code (no text selected) lets go of the picked lines; a click on the pane's scrollbar does not.
  const body=codeBody(),onBar=e.target===body&&(e.offsetX>=body.clientWidth||e.offsetY>=body.clientHeight);
  if(body?.contains(e.target)&&!onBar&&getSelection().isCollapsed)return setSelection(null);
  const t=e.target.closest('[data-cp-kind="term"]');if(!t)return;
  const box=t.closest('.cp-terms'),def=box.querySelector('.cp-term-def'),open=t.getAttribute('aria-expanded')==='true';
  for(const b of box.querySelectorAll('[data-cp-kind="term"]'))b.setAttribute('aria-expanded','false');
  if(open){def.hidden=true;return;}
  const term=termOf(t.dataset.cpTerm);
  def.innerHTML=`<strong>${esc(term.name)}</strong>：${esc(term.meaning)}${term.example?`<br><span>${esc(term.example)}</span>`:''}`;
  def.hidden=false;t.setAttribute('aria-expanded','true');
  // A definition opened low in a column that scrolls is brought into view rather than left cut off.
  def.scrollIntoView({block:'nearest'});
 });
 // Lines picked with the mouse are read when the button is released, not while dragging.
 let dragging=false;
 root.addEventListener('pointerdown',e=>{dragging=!!codeBody()?.contains(e.target);});
 addEventListener('pointerup',()=>{if(dragging){dragging=false;setTimeout(takeMouseSelection);}});
 root.addEventListener('keydown',e=>{
  if(e.target===part('.cp-ask-question')&&e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();return sendAsk();}
  pickWithKeys(e);
 });
 // Esc closes the innermost thing: the drawer when typing in it, else the open file, else the drawer, else the picked lines.
 addEventListener('keydown',e=>{
  if(e.key!=='Escape')return;
  const shown=!drawer.hidden&&ask.phase!=='sending';
  if(shown&&drawer.contains(e.target))closeAsk();
  else if(viewer)closeFile();
  else if(shown)closeAsk();
  else if(selection)setSelection(null);
  else return;
  e.preventDefault();
 });
 addEventListener('hashchange',render);
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',render);else render();
 if(data)fetch('/api/capabilities',{cache:'no-store'}).then(r=>r.ok?r.json():null).then(c=>{
  if(c?.commit===data.commit)caps={source:c.source===true,ask:c.ask===true};
 }).catch(()=>{}).then(()=>{
  // Helpers that arrive after the first scene change its code header, so the pane opens again unless the reader moved it.
  const open=landing&&!viewer&&landing.pane.isConnected&&landing.pane.scrollTop===landing.scroll&&landing;
  decorate();
  if(open)land(open.line);
 });
})();
