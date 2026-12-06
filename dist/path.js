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
 const ROLE={input:'受け取る',condition:'条件',call:'呼び出す',channel:'通り道を作る',request:'依頼を送る',reply:'返答する',wait:'待つ',result:'結果',error:'失敗'};
 const VIA={call:'から呼ばれます',macro:'のマクロから展開されます',request:'から依頼が届きます',reply:'へ返答します'};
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

 // The source excerpt with each explained line's Japanese note placed directly under it.
 function codeHtml(step,ctx){
  const notes=new Map();
  const add=(line,role,text)=>{const list=notes.get(line)||[];if(!list.some(n=>n.role===role&&n.text===text))list.push({role,text});notes.set(line,list);};
  for(const l of ctx.lines)add(l.line,l.label,l.explanation);
  // A marked line without a written explanation carries only its role, as a tag on the line itself.
  const tags=new Map();
  for(const m of step.landmarks){const t=tags.get(m.line)||[];const r=ROLE[m.role]||m.role;if(!t.includes(r))t.push(r);tags.set(m.line,t);}
  const rows=ctx.source.code.split('\n').map((code,i)=>{
   const line=ctx.source.start+i,ns=notes.get(line)||[],tg=tags.get(line);
   return `<div class="cp-line${tg?' is-marked':''}" data-cp-line="${line}"><span class="cp-ln">${line}</span><span class="cp-tag-slot">${tg?`<span class="cp-tag">${tg.map(esc).join('・')}</span>`:''}</span><code>${esc(code)||' '}</code></div>`+
    ns.map(n=>`<div class="cp-note" data-cp-note-for="${line}"><span class="cp-note-head">L${line}${n.role?' · '+esc(n.role):''}</span>${n.text?`<span class="cp-note-text">${esc(n.text)}</span>`:''}</div>`).join('');
  }).join('');
  return `<div class="cp-code" role="region" aria-label="原文 ${esc(ctx.source.path)} L${ctx.source.start}–${ctx.source.end}"><p class="cp-code-file">${esc(ctx.source.path)} <span>L${ctx.source.start}–${ctx.source.end} · Reth ${esc(data.version)}</span></p><div class="cp-code-body">${rows}</div></div>`;
 }

 function viaText(lesson,trail,step,si){
  const v=step.via;if(!v)return si===0?'この流れの出発点です。':'';
  const fromId=v.from||trail.steps[si-1].context,from=data.contexts[fromId];
  if(v.kind==='related')return `「${esc(from.title)}」に関連する処理です（呼び出しではありません）。`;
  return `「${esc(from.title)}」の L${v.line} <code>${esc(v.match)}</code> ${esc(VIA[v.kind]||'から続きます')}。`;
 }

 function sceneHtml(lesson,list,n){
  const s=list[n-1],L=lesson;
  if(s.kind==='intro')return `<p class="cp-kicker">${esc(L.group)}</p><h1 class="cp-focus" tabindex="-1">${esc(L.title)}</h1><p class="cp-question">${esc(L.question)}</p><p class="cp-goal">${esc(L.goal)}</p><p>${esc(L.lead)}</p>${diagramHtml(L.diagram)}${termButtons(L.terms.map((t,i)=>`lesson:${L.id}:${i}`))}`;
  if(s.kind==='point'){const [h,t]=L.paragraphs[s.index];return `<p class="cp-kicker">${esc(L.title)} · 要点 ${s.index+1} / ${L.paragraphs.length}</p><h2 class="cp-focus" tabindex="-1">${esc(h)}</h2><p class="cp-point">${esc(t)}</p>`;}
  if(s.kind==='code'){
   const trail=L.order.trails[s.trail],step=trail.steps[s.step],ctx=data.contexts[step.context];
   return `<p class="cp-kicker">コードで確かめる · 流れ${s.trail+1}（全${L.order.trails.length}）の${s.step+1}段目（全${trail.steps.length}段）</p><p class="cp-trail">${esc(trail.title)}</p><div class="cp-split"><div class="cp-explain"><h2 class="cp-focus" tabindex="-1">${esc(ctx.title)}</h2><p class="cp-via">${viaText(L,trail,step,s.step)}</p>${ctx.intro?`<p>${esc(ctx.intro)}</p>`:''}<p class="cp-hint">色の付いた行を読みます。札は行の役割、行の下は説明です。</p>${termButtons(ctx.terms)}</div>${codeHtml(step,ctx)}</div>`;
  }
  if(s.kind==='route'){
   const r=L.routes[s.route];let file='';
   const rows=r.rows.map(x=>{const head=x.path!==file?`<p class="cp-route-file">${esc(x.path)}</p>`:'';file=x.path;
    return `<li class="cp-route-step">${head}<div class="cp-line is-marked" data-cp-line="${x.line}"><span class="cp-ln">${x.line}</span><span class="cp-tag-slot"><span class="cp-tag">${esc(ROLE[x.role]||x.role)}</span></span><code>${esc(x.code.trim())}</code></div><div class="cp-note" data-cp-note-for="${x.line}"><span class="cp-note-text">${esc(x.note)}</span></div></li>`;}).join('');
   return `<p class="cp-kicker">コードで確かめる · 結果が戻る道</p><h2 class="cp-focus" tabindex="-1">${esc(r.title)}</h2><p class="cp-lead">${esc(r.lead)}</p><p class="cp-hint">上から下へ、結果が戻る順に並べています。各行は、前の場面で読んだ原文の一行です。</p><div class="cp-code cp-route" role="region" aria-label="${esc(r.title)}"><ol class="cp-route-list">${rows}</ol></div>`;
  }
  if(s.kind==='check')return `<p class="cp-kicker">${esc(L.title)} · 自分の言葉で確かめる</p><h2 class="cp-focus" tabindex="-1">${esc(L.check[0])}</h2><p class="cp-hint">答えを考えてから「次へ」で確かめます。</p>`;
  const i=data.lessons.indexOf(L),next=data.lessons[i+1];
  return `<p class="cp-kicker">${esc(L.title)} · まとめ</p><h2 class="cp-focus" tabindex="-1">${L.check?.length?'答えの例':'このレッスンのまとめ'}</h2>${L.check?.length?`<p class="cp-point">${esc(L.check[1])}</p>`:''}<p>${esc(L.bridge)}</p>${L.sources.length?`<p class="cp-sources">参考資料（外部サイト）：${L.sources.map(x=>`<a data-cp-kind="nav" href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.title)}</a>`).join('、')}</p>`:''}${next?`<p class="cp-hint">次のレッスン：${esc(next.title)}</p>`:'<p class="cp-hint">これで全てのレッスンを読み終えました。</p>'}`;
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
 let current=null; // the code scene on screen: {path,start,end,heading}
 let viewer=null;  // the whole file while it is open: {path,start,end,returnTo:{scroll,opener}}

 // Adds the helpers to the code scene on screen. Runs after every render and once more when the capabilities arrive.
 function decorate(){
  const head=current&&root.querySelector('.cp-scene-code .cp-code-file');if(!head)return;
  if(caps.source&&!head.querySelector('.cp-open-file'))head.insertAdjacentHTML('afterbegin','<button type="button" class="cp-open-file" data-cp-kind="source">ファイル全体を開く</button>');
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
  const {path,start,end}=current,pane=root.querySelector('.cp-code-body'),v={path,start,end,returnTo:{scroll:pane.scrollTop,opener}};
  viewer=v;
  root.querySelector('.cp-scene').inert=true;
  root.insertAdjacentHTML('beforeend',`<section class="cp-viewer" aria-label="${esc(path)} の全体"><div class="cp-viewer-bar"><button type="button" class="cp-btn" data-cp-kind="source">← 場面に戻る</button><p class="cp-viewer-file"><code>${esc(path)}</code><span>場面の範囲 L${start}–L${end} · Reth ${esc(data.version)} · Esc で戻る</span></p></div><div class="cp-viewer-main"><div class="cp-file" tabindex="0" data-cp-kind="source" role="group" aria-label="${esc(path)} の全体（場面の範囲 L${start}–L${end}）"><p class="cp-file-status">読み込んでいます…</p></div></div></section>`);
  const body=root.querySelector('.cp-file');
  body.focus();
  fileLines(path).then(lines=>{
   if(viewer!==v)return;
   body.innerHTML=lines.map((t,i)=>`<div class="cp-file-line${i+1>=start&&i+1<=end?' is-scene':''}" data-cp-line="${i+1}"><span class="cp-file-ln">L${i+1}</span><code>${esc(t)||' '}</code></div>`).join('');
   const first=body.querySelector(`[data-cp-line="${start}"]`);
   body.scrollTop=Math.max(0,first.offsetTop-3*first.offsetHeight);
  },()=>{if(viewer===v)body.innerHTML='<p class="cp-file-status">ファイルを読み込めませんでした。「← 場面に戻る」で場面へ戻れます。</p>';});
 }
 function closeFile(){
  const {returnTo}=viewer;viewer=null;
  root.querySelector('.cp-viewer').remove();
  root.querySelector('.cp-scene').inert=false;
  root.querySelector('.cp-code-body').scrollTop=returnTo.scroll;
  returnTo.opener.focus({preventScroll:true});
 }

 function render(){
  if(!data){root.innerHTML='<p>データを読み込めませんでした。</p>';return;}
  document.getElementById('cp-target').textContent=`Reth ${data.version}`;
  const r=parse();
  viewer=null;current=null;
  if(r.home){document.title='Rethを基礎から読む · Code Reading Studio';root.className='cp-home';root.innerHTML=homeHtml();}
  else{
   const {lesson,list,n}=r,s=list[n-1];
   document.title=`${lesson.title}（${n} / ${list.length}） · Code Reading Studio`;
   root.className='cp-lesson cp-scene-'+s.kind;
   root.innerHTML=`<article class="cp-scene">${sceneHtml(lesson,list,n)}</article>${navHtml(lesson,list,n)}`;
   remember({lesson:lesson.id,scene:n});
   if(s.kind==='code'){const ctx=data.contexts[lesson.order.trails[s.trail].steps[s.step].context];current={path:ctx.source.path,start:ctx.source.start,end:ctx.source.end,heading:ctx.title};}
   const pane=root.querySelector('.cp-code-body'),first=pane?.querySelector('.cp-line.is-marked');
   if(pane&&first){const top=first.offsetTop-pane.offsetTop;if(top+first.offsetHeight>pane.clientHeight-24)pane.scrollTop=Math.max(0,top-24);}
  }
  decorate();
  scrollTo(0,0);
  root.querySelector('.cp-focus')?.focus({preventScroll:true});
 }

 root.addEventListener('click',e=>{
  if(e.target.closest('.cp-open-file'))return openFile(e.target.closest('.cp-open-file'));
  if(e.target.closest('.cp-viewer-bar .cp-btn'))return closeFile();
  const t=e.target.closest('[data-cp-kind="term"]');if(!t)return;
  const box=t.closest('.cp-terms'),def=box.querySelector('.cp-term-def'),open=t.getAttribute('aria-expanded')==='true';
  for(const b of box.querySelectorAll('[data-cp-kind="term"]'))b.setAttribute('aria-expanded','false');
  if(open){def.hidden=true;return;}
  const term=termOf(t.dataset.cpTerm);
  def.innerHTML=`<strong>${esc(term.name)}</strong>：${esc(term.meaning)}${term.example?`<br><span>${esc(term.example)}</span>`:''}`;
  def.hidden=false;t.setAttribute('aria-expanded','true');
 });
 addEventListener('keydown',e=>{if(e.key==='Escape'&&viewer){e.preventDefault();closeFile();}});
 addEventListener('hashchange',render);
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',render);else render();
 if(data)fetch('/api/capabilities',{cache:'no-store'}).then(r=>r.ok?r.json():null).then(c=>{
  if(c?.commit===data.commit)caps={source:c.source===true,ask:c.ask===true};
 }).catch(()=>{}).then(decorate);
})();
