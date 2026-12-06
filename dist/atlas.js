'use strict';
const atlas=window.RETH_ATLAS,pack=window.RETH_PACK;
const areas=Object.fromEntries(atlas.areas.map(a=>[a.id,a]));
const fileIndex=new Map(atlas.files.map(f=>[f.path,f]));
let explained=new Set();
const KEY='reth-atlas-'+atlas.commit.slice(0,12);
const $=id=>document.getElementById(id);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const format=n=>n.toLocaleString('en-US');
let saved={};try{saved=JSON.parse(localStorage.getItem(KEY)||'{}')}catch{}
let state={view:'map',area:null,topic:null,folder:'',query:'',status:'all',hideTests:false,page:0,opened:[],queue:[],...saved};
state.opened=Array.isArray(state.opened)?state.opened.filter(p=>fileIndex.has(p)):[];
state.queue=Array.isArray(state.queue)?state.queue.filter(q=>q&&fileIndex.has(q.path)&&typeof q.question==='string'):[];
state.view=['map','files','queue'].includes(state.view)?state.view:'map';
if(!areas[state.area])state.area=null;
if(!atlas.topics.some(t=>t.id===state.topic))state.topic=null;
let source={path:null,text:null,offset:0,selection:null,anchor:null},controller=null,toastTimer;
const cache=new Map(),drafts=new Map();
let previewState={choice:null,registry:null,api:null};
const readingRegistry=()=>window.READING_HELP_DATA?.commit===atlas.commit&&window.READING_HELP_DATA.routeRegistry?.commit===atlas.commit?window.READING_HELP_DATA.routeRegistry:null;
function rememberDraft(){if(!source.path)return;drafts.set(source.path,{question:$('reading-question').value,selection:source.selection?[...source.selection]:null,anchor:source.anchor,offset:source.offset,choice:source.choice,rawOpen:$('source-original').open,rawManual:source.rawManual});}
const kindLabel={lesson:'学習',journey:'要求から結果',operation:'送信の処理', 'file-role':'ファイルの役割',component:'部品',area:'領域の処理','area-extra':'追加の条件','guide-step':'起動の段階','guide-loop':'稼働中の担当','guide-startup':'起動資料','guide-runtime':'稼働資料','legacy-detail':'補足の処理','rust-topic':'Rustの読み方'};
function explanationLabel(route){
 const name=(kindLabel[route.kind]||'読解の流れ')+'：'+route.title;
 return route.kind==='rust-topic'?name+'（'+(route.selectedStep?'最初に読む：'+route.readings[0].title:'テーマ全体')+'）':name;
}
function focusRawSelection(){
 if(!source.selection||!$('source-original').open||!$('source-dialog').open)return;
 const rows=$('source-lines'),line=rows.querySelector(`[data-source-line="${source.selection[0]}"]`);if(!line)return;
 $('source-original').scrollIntoView({block:'start',behavior:'instant'});
 rows.scrollTop+=line.getBoundingClientRect().top-rows.getBoundingClientRect().top-12;
 line.focus({preventScroll:true});
}
function syncPreviewSelection(api,host,focus=false){
 const interval=source.selection,help=window.READING_HELP_DATA;
 const contexts=[...new Set(Array.from(host.querySelectorAll('[data-reading-help]')).map(h=>h.getAttribute('data-reading-help')))].map(id=>({id,source:help?.contexts[id]?.source})).filter(c=>c.source?.path===source.path);
 const ranges=contexts.map(c=>c.source).sort((a,b)=>a.start-b.start||a.end-b.end);
 let cursor=interval?.[0];
 if(interval)for(const range of ranges){if(range.end<cursor)continue;if(range.start>cursor)break;cursor=Math.max(cursor,range.end+1);if(cursor>interval[1])break;}
 const covered=!interval||cursor>interval[1],notice=$('atlas-selection-status');
 notice.hidden=covered;notice.textContent=covered?'':`指定したL${interval[0]}–L${interval[1]}の全体は、下の「ファイル全体の原文」で確認できます。補助付きの範囲は別に表示しています。`;
 if(!source.rawManual&&!document.activeElement?.matches?.('textarea,input,select'))$('source-original').open=!covered;
 if(focus&&interval){
  const target=contexts.filter(c=>c.source.start<=interval[0]&&interval[0]<=c.source.end).sort((a,b)=>(a.source.end-a.source.start)-(b.source.end-b.source.start))[0];
  if(covered&&target)api.focusContext?.(target.id,interval[0],host);else if(!covered)focusRawSelection();
 }
 return covered;
}
function renderExplanation({routeChoice=false,initialSelection=false}={}){
 const registry=readingRegistry(),entry=registry?.files[source.path],host=$('atlas-explanation-preview'),picker=$('atlas-explanation-picker');
 if(!entry){
  picker.hidden=true;$('atlas-selection-status').hidden=true;host.innerHTML=registry?'<p class="reading-uncovered">このファイルの範囲に対応する補助はまだありません。下の原文を開き、問いと行範囲を残せます。</p>':'<p role="status">'+(window.READING_HELP_DATA?.commit&&window.READING_HELP_DATA.commit!==atlas.commit?'解説の参照版が異なるため、補助を表示できません。':'解説の対応を確認しています…')+'</p>';
  $('available-explanations').textContent=registry?'このファイルの抜粋補助は未作成です。':'解説の対応を確認中です。';
  if(!source.rawManual&&!document.activeElement?.matches?.('textarea,input,select'))$('source-original').open=true;previewState={choice:null,registry:null,api:null};return;
 }
 const related=entry.routes.map(id=>registry.routes.find(r=>r.id===id)).filter(Boolean),ids=new Set([...entry.contexts.map(id=>'context|'+id),...related.map(r=>'route|'+r.id)]);
 if(!ids.has(source.choice)){
  const near=entry.contexts.filter(id=>{const c=window.READING_HELP_DATA.contexts[id].source;return source.selection&&c.start<=source.selection[0]&&source.selection[0]<=c.end;}).sort((a,b)=>{const x=window.READING_HELP_DATA.contexts[a].source,y=window.READING_HELP_DATA.contexts[b].source;return (x.end-x.start)-(y.end-y.start);})[0];
  const role=related.find(r=>r.kind==='file-role'&&r.key===source.path);
  source.choice=near?'context|'+near:role?'route|'+role.id:'context|'+entry.contexts[0];
 }
 picker.hidden=false;picker.innerHTML='<optgroup label="このファイルの原文範囲">'+entry.contexts.map(id=>{const c=window.READING_HELP_DATA.contexts[id];return '<option value="'+esc('context|'+id)+'">'+esc(c.title)+' · L'+c.source.start+'–'+c.source.end+'</option>';}).join('')+'</optgroup><optgroup label="このファイルを含む読解の流れ">'+related.map(r=>'<option value="'+esc('route|'+r.id)+'">'+esc(explanationLabel(r))+'</option>').join('')+'</optgroup>';picker.value=source.choice;
 $('available-explanations').innerHTML='<p>'+entry.contexts.length+'範囲に補助コメントがあります。関連する流れも、左の「この場で読む範囲」から切り替えられます。</p><p>ファイル全体を解説した数ではありません。</p>';
 const api=window.ReadingHelp;
 if(!api?.routeBridge||!api?.contextBridge){host.innerHTML='<p role="status">同じページに解説を準備しています…</p>';return;}
 if(previewState.choice===source.choice&&previewState.registry===registry&&previewState.api===api){syncPreviewSelection(api,host);return;}
 const [type,...parts]=source.choice.split('|'),id=parts.join('|'),origin={file:source.path,from:location.pathname+location.search};
 const selectedRoute=type==='route'?registry.routes.find(r=>r.id===id):null;
 const html=selectedRoute?api.routeBridge(selectedRoute,false,origin):api.contextBridge(id,false,origin);
 if(!html){host.innerHTML='<p class="reading-uncovered">この範囲の解説を表示できません。下の原文から確認できます。</p>';return;}
 host.innerHTML=html;api.mount(host);previewState={choice:source.choice,registry,api};
 const editing=!!document.activeElement?.matches?.('textarea,input,select');
 const covered=syncPreviewSelection(api,host,routeChoice||initialSelection||(!source.rawManual&&!editing));
 if(routeChoice&&covered&&selectedRoute?.kind==='rust-topic'&&selectedRoute.selectedStep)api.focusContext?.(selectedRoute.readings[0].context,undefined,host);
}
function refreshAvailability(){
 const registry=readingRegistry();explained=new Set(Object.keys(registry?.files||{}).filter(path=>fileIndex.has(path)&&registry.files[path].contexts.length));
 $('reading-file-count').textContent=registry?format(explained.size):'—';render();if(source.path)renderExplanation();
}

const sourceURL=p=>'https://github.com/paradigmxyz/reth/blob/'+atlas.commit+'/'+p.split('/').map(encodeURIComponent).join('/');
const topic=()=>atlas.topics.find(t=>t.id===state.topic);
const topicGuide=t=>['block','sync'].includes(t.id)?{href:'zoom.html?'+new URLSearchParams({area:t.id==='block'?'engine':'sync',journey:t.id}),label:'原文と補助コメントで経路を読む →',status:'● 要求から結果までの読解経路あり'}:t.id==='boot'?{href:'startup.html',label:'起動から稼働までの資料を読む →',status:'● 起動の資料あり'}:{href:'index.html#lesson=send',label:'受付から検証・追加・返答までコードで読む →',status:'● 送信の読解経路あり'};
function save(){try{localStorage.setItem(KEY,JSON.stringify(state))}catch{toast('保存に失敗しました。ブラウザーの空き容量をご確認ください。')}}
function toast(message){$('atlas-toast').textContent=message;$('atlas-toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('atlas-toast').classList.remove('show'),2800)}
function filterFiles(){return atlas.files.filter(f=>(!state.area||f.area===state.area)&&(!topic()||topic().areas.includes(f.area))&&f.path.startsWith(state.folder)&&f.path.toLowerCase().includes(state.query.toLowerCase())&&(!state.hideTests||!f.test)&&(state.status==='all'||state.status==='explained'&&explained.has(f.path)||state.status==='opened'&&state.opened.includes(f.path)||state.status==='unseen'&&!state.opened.includes(f.path)||state.status==='queued'&&state.queue.some(q=>q.path===f.path)))}
function setView(view){state.view=view;state.page=0;render();save()}
function selectArea(id){location.href='zoom.html?area='+encodeURIComponent(id)}
function clearScope(){state.area=null;state.topic=null;state.folder='';state.page=0;render();save()}
function selectTopic(id){state.topic=id;state.area=null;state.folder='';state.page=0;state.view='map';render();save();$('topic-banner').scrollIntoView({behavior:'smooth',block:'nearest'})}
function render(){document.querySelectorAll('.atlas-nav [data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===state.view));for(const view of ['map','files','queue'])$(view+'-view').hidden=state.view!==view;
$('view-label').textContent={map:'リポジトリの全体像',files:'構造からコードを探す',queue:'次に読む範囲'}[state.view];$('scope-label').textContent=state.area?' / '+areas[state.area].name:'';$('page-title').textContent={map:'全体の中で読む場所を見つける',files:'読む範囲を段階的に絞る',queue:'次に調べる問いを保存する'}[state.view];$('page-desc').textContent={map:'構成、モジュールの役割、関数の処理段階、実コードの順に詳しく見ていきます。',files:'全 Rust ファイルのパスを索引にしています。補助がある範囲は同じ画面で読めます。ファイル全体の原文も100行ずつ調べられます。',queue:'問いとコードの範囲を組にして保存し、次の読解・解説の準備につなげます。'}[state.view];$('queue-count').textContent=state.queue.length;$('coverage').textContent=`${format(state.opened.length)} / ${format(atlas.totalRust)} ファイルを開いた`;$('coverage-bar').style.width=(100*state.opened.length/atlas.totalRust)+'%';
$('area-nav').innerHTML=atlas.areas.map(a=>`<button class="area-item ${state.area===a.id?'selected':''}" data-area="${a.id}" style="--area:${a.color}"><i></i>${a.name}<span>${format(a.count)}</span></button>`).join('');
$('topic-banner').hidden=!topic();if(topic()){$('topic-banner').innerHTML=`<strong>今回の問い：${esc(topic().title)}</strong><div><span>${esc(topic().scope)}</span>${topic().ready?`<a href="${topicGuide(topic()).href}">${topicGuide(topic()).label}</a>`:'<button id="topic-files">この問いの領域を詳しく見る →</button>'}<button id="clear-topic">× 解除</button></div>`;$('clear-topic').onclick=()=>{state.topic=null;render();save()};if($('topic-files'))$('topic-files').onclick=()=>{location.href='zoom.html?area='+({block:'engine',sync:'sync',boot:'node'}[state.topic]||'rpc')}}
if(state.view==='map')renderMap();if(state.view==='files')renderFiles();if(state.view==='queue')renderQueue();document.querySelectorAll('[data-area]').forEach(b=>b.onclick=()=>selectArea(b.dataset.area));}
function renderMap(){const routes=[['transaction','送信・候補構築',['rpc','pool','payload']],['block','ブロックの検証',['rpc','engine','execution','storage']],['sync','同期',['network','sync','execution','storage']]];$('relation-lanes').innerHTML=routes.map(([id,label,ids])=>`<button class="relation-lane ${state.topic===id?'active':''}" data-route="${id}"><b>${label}</b><span>${ids.map(a=>areas[a].name).join(' → ')}</span></button>`).join('')+'<div class="relation-caption">責務のつながりを示す模式図 · 呼び出し順の保証ではありません</div>';document.querySelectorAll('[data-route]').forEach(b=>b.onclick=()=>selectTopic(b.dataset.route));const groups=[['node','rpc','network'],['pool','engine','sync'],['payload','execution','storage'],['extension','foundation']];
$('domain-map').innerHTML=groups.map(group=>'<div class="domain-layer">'+group.map(id=>{const a=areas[id];const ready=atlas.files.filter(f=>f.area===id&&explained.has(f.path)).length;return `<button class="domain-card ${state.area===id?'selected':''} ${(topic()&&!topic().areas.includes(id)||state.area&&id!==state.area&&!areas[state.area].neighbors.includes(id))?'dimmed':''}" data-area="${id}" style="--area:${a.color}"><span class="domain-code">${a.en}</span><strong>${a.name}</strong><div class="domain-meta"><span>${format(a.count)} Rust files</span>${!readingRegistry()?'<span>解説の対応を確認中</span>':ready?`<span class="ready">${ready} files の一部に補助あり</span>`:'<span>この領域の抜粋補助なし</span>'}</div><div class="domain-size"><i style="width:${Math.max(3,100*a.count/Math.max(...atlas.areas.map(x=>x.count)))}%"></i></div></button>`}).join('')+'</div>').join('');
const a=areas[state.area];
$('context-panel').innerHTML=a?`<div class="context-inner"><div class="eyebrow">AREA / ${a.en}</div><h2>${a.name}</h2><p>${a.description}</p><span class="label">この領域の問い</span><p>${a.question}</p><button id="browse-area" class="primary wide">${format(a.count)} ファイルの内側を見る →</button><span class="label">入口の候補 · 実ファイル</span>${a.entry.map(p=>`<button class="entry-btn" data-open="${p}">↗ ${p}</button>`).join('')}<span class="label">関連して読む領域 · 説明用の整理</span><div class="neighbor-list">${a.neighbors.map(id=>`<button data-area="${id}">${areas[id].name}</button>`).join('')}</div><span class="label">分類の根拠：ディレクトリ</span><div class="classification">${a.prefixes.length?a.prefixes.join('<br>'):'ほかの分類に含まれない全 Rust ファイル'}</div><p>${a.manifests} Cargo.toml · Rust ファイル数はテストを含む</p></div>`:`<div class="context-inner"><div class="eyebrow">YOU ARE HERE / REPOSITORY</div><h2>リポジトリの構成と責務</h2><p>ノードを選ぶと、責務・入口のファイル・関連領域を表示します。規模が大きくても、最初にすべての関数は並べません。</p><span class="label">作成済みの読解範囲</span><p>${readingRegistry()?explained.size+'ファイルの一部に、原文と補助コメントを用意しています。':'解説の対応を確認しています。'}学習、送信、起動、同期などの実際の読解範囲から数えています。全ファイル・全関数の解説数ではありません。</p><a class="resume" href="startup.html" style="display:block;text-align:center">起動から稼働までの資料を読む →</a><a class="resume" href="zoom.html?area=rpc" style="display:block;text-align:center">RPC の内部構成から読む →</a><span class="label">地図の根拠を読む</span><a href="https://github.com/paradigmxyz/reth/blob/${atlas.commit}/AGENTS.md#architecture" target="_blank" rel="noopener">リポジトリの Architecture 記述 ↗</a><p>分類・関連領域は事前作成の案内です。正確な呼び出し関係はコードで確認します。</p></div>`;
if(a)$('browse-area').onclick=()=>setView('files');document.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>openFile(b.dataset.open));
$('topics').innerHTML=atlas.topics.map((t,i)=>`<button class="topic-card ${state.topic===t.id?'active':''}" data-topic="${t.id}"><div class="topic-num">QUESTION 0${i+1}</div><h3>${t.title}</h3><p>${t.desc}</p><span>${t.ready?topicGuide(t).status:'○ 読む入口の候補 · 解説未作成'} &nbsp; →</span></button>`).join('');document.querySelectorAll('[data-topic]').forEach(b=>b.onclick=()=>selectTopic(b.dataset.topic));}
function renderFiles(){const files=filterFiles();const pages=Math.max(1,Math.ceil(files.length/50));state.page=Math.min(state.page,pages-1);$('path-search').value=state.query;$('status-filter').value=state.status;$('hide-tests').checked=state.hideTests;$('file-total').textContent=`${format(files.length)} / ${format(atlas.totalRust)} Rust files`;
let crumbs='<button data-folder="">全体</button>';let cursor='';for(const part of state.folder.split('/').filter(Boolean)){cursor+=part+'/';crumbs+=` / <button data-folder="${cursor}">${esc(part)}</button>`}$('folder-breadcrumb').innerHTML=crumbs;
const dirs=new Map();for(const f of files){const remain=f.path.slice(state.folder.length);if(remain.includes('/')){const key=remain.split('/')[0]+'/';dirs.set(key,(dirs.get(key)||0)+1)}}
$('folders').innerHTML=[...dirs].sort((a,b)=>b[1]-a[1]).map(([dir,count])=>`<button class="folder" data-folder="${state.folder+dir}">▱ <b>${esc(dir)}</b><span>${format(count)}</span></button>`).join('');
$('file-results').innerHTML=files.slice(state.page*50,state.page*50+50).map(f=>`<button class="file-row" data-open="${f.path}"><span><b>◧ &nbsp;${esc(f.path.split('/').pop())}</b><small>${esc(f.path)}</small></span><span class="row-area">${areas[f.area].name}</span><span class="status-tag ${explained.has(f.path)?'explained':''}">${explained.has(f.path)?'● 一部に補助コメントあり':state.queue.some(q=>q.path===f.path)?'◷ キューあり':state.opened.includes(f.path)?'◌ 開いた':'○ 未閲覧'}${state.opened.includes(f.path)&&explained.has(f.path)?'<br>開いたファイル':''}</span></button>`).join('')||'<div class="empty">この条件に一致するファイルはありません。検索語や絞り込みを変えてください。</div>';
$('page-label').textContent=`${state.page+1} / ${pages} ページ · 50件ずつ表示`;$('page-prev').disabled=state.page===0;$('page-next').disabled=state.page>=pages-1;document.querySelectorAll('[data-folder]').forEach(b=>b.onclick=()=>{state.folder=b.dataset.folder;state.page=0;renderFiles();save()});document.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>openFile(b.dataset.open));}
function renderQueue(){$('queue-list').innerHTML=state.queue.map((q,i)=>`<article class="queue-card"><span class="status-tag">未生成 · 読解対象を保存済み</span><h3>${esc(q.question)}</h3><p>${esc(q.path)} ${q.lines?`· L${q.lines[0]}–L${q.lines[1]}`:'· ファイル全体'} · ${atlas.commit.slice(0,12)}</p><button data-queue-open="${i}">コードを開く ↗</button><button data-queue-delete="${i}">キューから削除</button></article>`).join('')||'<div class="empty">キューはまだ空です。コードを開き、知りたいことを入力して追加できます。</div>';document.querySelectorAll('[data-queue-open]').forEach(b=>b.onclick=()=>{const q=state.queue[+b.dataset.queueOpen];openFile(q.path,q.lines)});document.querySelectorAll('[data-queue-delete]').forEach(b=>b.onclick=()=>{state.queue.splice(+b.dataset.queueDelete,1);render();save()});}
async function openFile(path,selection=null,{restoreView=false}={}){
 if(!fileIndex.has(path))return;const restoreRetryFocus=restoreView&&document.activeElement?.id==='retry-source';rememberDraft();controller?.abort();controller=new AbortController();const ownController=controller,previous=drafts.get(path)||{};
 const selected=selection||previous.selection||null,focusSelection=!!selection&&!restoreView;
 source={path,text:null,offset:selection?Math.floor((selection[0]-1)/100)*100:previous.offset||0,selection:selected,anchor:selection?.[0]||previous.anchor||selected?.[0]||null,choice:focusSelection?null:previous.choice||null,rawManual:focusSelection?false:previous.rawManual||false};
 previewState={choice:null,registry:null,api:null};
 const a=areas[fileIndex.get(path).area];$('source-area').textContent=`原文を根拠に読む / ${a.name}`;$('source-name').textContent=path.split('/').pop();$('source-path').textContent=path;$('github-file').href=sourceURL(path);$('source-role').textContent=a.question;$('source-description').textContent=a.description;
 $('source-status').textContent='ファイル全体の原文を読み込み中…';$('source-lines').innerHTML='<div class="empty">固定コミットの原文を取得しています…</div>';$('reading-question').value=previous.question||'';$('goto-line').value=selected?.[0]||1;$('source-window').textContent='';$('lines-prev').disabled=true;$('lines-next').disabled=true;$('go-line').disabled=true;
 $('source-original').open=focusSelection?true:typeof previous.rawOpen==='boolean'?previous.rawOpen:false;updateSelection();renderExplanation({initialSelection:focusSelection});
 if(!$('source-dialog').open)$('source-dialog').showModal();
 const timeout=setTimeout(()=>ownController.abort(),20000);
 try{
  let text=atlas.seed[path]??cache.get(path);
  if(text===undefined){const response=await fetch('https://raw.githubusercontent.com/paradigmxyz/reth/'+atlas.commit+'/'+path.split('/').map(encodeURIComponent).join('/'),{signal:ownController.signal,credentials:'omit'});if(!response.ok)throw Error('HTTP '+response.status);if(Number(response.headers.get('content-length'))>2_000_000)throw Error('2MBを超えるファイル');text=await response.text();if(text.length>2_000_000)throw Error('2MBを超えるファイル');cache.set(path,text);while(cache.size>12)cache.delete(cache.keys().next().value);}
  if(source.path!==path||controller!==ownController)return;source.text=text;
  if(!state.opened.includes(path)){state.opened.push(path);save();render();}
  $('source-status').textContent=`ファイル全体の原文 · ${atlas.commit.slice(0,12)} · ${atlas.seed[path]!==undefined?'同梱スナップショット':'必要時に取得'}`;$('go-line').disabled=false;renderSource();if((focusSelection&&!document.activeElement?.matches?.('textarea,input,select'))||(restoreRetryFocus&&(!document.activeElement||document.activeElement===document.body)))focusRawSelection();
 }catch(error){
  if(source.path!==path||controller!==ownController)return;$('source-status').textContent='ファイル全体の原文の取得に失敗';$('source-lines').innerHTML=`<div class="source-failure">${esc(error.name==='AbortError'?'取得がタイムアウト、またはキャンセルされました。':error.message)}<br>${readingRegistry()?.files[path]?'上の補助付き原文は、この取得結果とは別に読めます。':'問いは入力したまま残せます。'}<br><a href="${sourceURL(path)}" target="_blank" rel="noopener">GitHubで原文を開く ↗</a><p><button id="retry-source">原文の取得を再試行</button></p></div>`;$('retry-source').onclick=()=>openFile(path,source.selection,{restoreView:true});if(restoreRetryFocus&&(!document.activeElement||document.activeElement===document.body||document.activeElement.id==='retry-source')){$('retry-source').focus({preventScroll:true});$('retry-source').scrollIntoView({block:'nearest'});}if(focusSelection&&!document.activeElement?.matches?.('textarea,input,select')&&$('source-original').open)$('source-original').scrollIntoView({block:'start',behavior:'instant'});
 }finally{clearTimeout(timeout);}
}
function updateSelection(){$('selected-scope').textContent=source.selection?`対象：L${source.selection[0]}–L${source.selection[1]}（Shift+クリックで範囲選択）`:'対象：ファイル全体 · 行を選ぶと範囲を限定できます';}
function renderSource(){if(source.text===null)return;const lines=source.text.split('\n');if(lines.at(-1)==='')lines.pop();source.offset=Math.max(0,Math.min(source.offset,Math.max(0,Math.floor((lines.length-1)/100)*100)));const end=Math.min(lines.length,source.offset+100);$('source-window').textContent=`L${source.offset+1}–L${end} / ${format(lines.length)} 行`;$('source-lines').innerHTML=lines.slice(source.offset,end).map((line,i)=>{const n=source.offset+i+1;return `<button class="atlas-code-row ${source.selection&&n>=source.selection[0]&&n<=source.selection[1]?'selected':''}" data-source-line="${n}"><span>${n}</span><code>${esc(line)||' '}</code></button>`}).join('');$('lines-prev').disabled=source.offset===0;$('lines-next').disabled=end>=lines.length;document.querySelectorAll('[data-source-line]').forEach(b=>b.onclick=e=>{const n=+b.dataset.sourceLine;if(e.shiftKey&&source.anchor){source.selection=[Math.min(source.anchor,n),Math.max(source.anchor,n)]}else{source.anchor=n;source.selection=[n,n]}source.rawManual=true;renderSource();updateSelection();if(readingRegistry()&&window.ReadingHelp?.routeBridge)syncPreviewSelection(window.ReadingHelp,$('atlas-explanation-preview'));rememberDraft();$('source-lines').querySelector('[data-source-line=\"'+n+'\"]')?.focus({preventScroll:true})});}
function addQueue(){const question=$('reading-question').value.trim();if(!question){$('reading-question').focus();return}state.queue.push({path:source.path,lines:source.selection?[...source.selection]:null,question,commit:atlas.commit,createdAt:new Date().toISOString()});save();render();$('reading-question').value='';$('queue-add').textContent='✓ キューに追加しました';setTimeout(()=>$('queue-add').textContent='＋ 読解キューに追加',1800)}
$('commit-link').href='https://github.com/paradigmxyz/reth/commit/'+atlas.commit;$('commit-link').textContent=atlas.commit.slice(0,12)+' ↗';$('rust-count').textContent=format(atlas.totalRust);$('index-status').textContent=`Git tree: ${format(atlas.totalTracked)} tracked files / ${format(atlas.totalCargo)} Cargo.toml · ${atlas.commit.slice(0,12)}`;
document.querySelectorAll('.atlas-nav [data-view]').forEach(b=>b.onclick=()=>setView(b.dataset.view));$('reset').onclick=()=>{state.view='map';state.query='';state.status='all';clearScope()};$('clear-scope').onclick=clearScope;$('path-search').oninput=e=>{state.query=e.target.value;state.page=0;renderFiles();save()};$('status-filter').onchange=e=>{state.status=e.target.value;state.page=0;renderFiles();save()};$('hide-tests').onchange=e=>{state.hideTests=e.target.checked;state.page=0;renderFiles();save()};$('page-prev').onclick=()=>{state.page--;renderFiles();save()};$('page-next').onclick=()=>{state.page++;renderFiles();save()};$('close-source').onclick=()=>$('source-dialog').close();$('source-dialog').addEventListener('close',()=>{rememberDraft();controller?.abort();});$('source-original').addEventListener('toggle',()=>{if($('source-original').open)focusRawSelection();});$('source-original').addEventListener('click',event=>{if(event.target.closest('summary')=== $('source-original').querySelector('summary'))source.rawManual=true;});$('atlas-explanation-picker').onchange=event=>{source.choice=event.target.value;renderExplanation({routeChoice:true});rememberDraft();};$('go-line').onclick=()=>{const n=Math.max(1,Number($('goto-line').value)||1);source.offset=Math.floor((n-1)/100)*100;renderSource()};$('lines-prev').onclick=()=>{source.offset-=100;renderSource();$('source-lines').scrollTop=0};$('lines-next').onclick=()=>{source.offset+=100;renderSource();$('source-lines').scrollTop=0};$('queue-add').onclick=addQueue;
$('export-queue').onclick=()=>{const blob=new Blob([JSON.stringify({schemaVersion:1,repository:'paradigmxyz/reth',commit:atlas.commit,aiStatus:'not-connected',queue:state.queue},null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download='reth-reading-queue.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
const params=new URLSearchParams(location.search);if(areas[params.get('area')]){state.area=params.get('area');state.view='map';state.topic=null;state.folder=''}
document.addEventListener('DOMContentLoaded',refreshAvailability);document.addEventListener('reading-help-ready',refreshAvailability);window.addEventListener('reading-help-ready',refreshAvailability);document.addEventListener('load',event=>{if(event.target?.tagName==='SCRIPT'&&/reading-help(?:-data)?\.js(?:[?#]|$)/.test(event.target.src||''))refreshAvailability();},true);
refreshAvailability();

const directFile=params.get('file');if(fileIndex.has(directFile)){const line=Math.max(1,Number(params.get('line'))||1);openFile(directFile,[line,line]);const from=params.get('from');if(from&&from.startsWith('zoom.html?')){$('source-description').insertAdjacentHTML('afterend','<a id="return-to-process">← 04 関数の説明へ戻る</a>');$('return-to-process').href=from;}}
