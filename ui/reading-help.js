/* Authored comments and source navigation preserve the pinned original and never write notes. */
(() => {
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const data=()=>globalThis.READING_HELP_DATA;
  const prefs=()=>globalThis.LearningStudio?.preferences?.()||{chain:'new',code:'first'};
  const mounted=new WeakSet(),transient=new Map();
  const syntax={'.await':'await','.expect':'expect','if':'if','for':'for-context','match':'match','return':'early-return','continue':'continue','Some':'option','None':'option','??':'double-question','?':'question','async':'async','fn':'function','let':'variable','Result':'result','RpcResult':'result','Ok':'result','Err':'result','&self':'borrow','&tx':'borrow','->':'return','Bytes':'bytes','B256':'hash','Self':'trait','move':'closure','oneshot':'channel','handle':'handle'};
  // Each link is a reviewed call site; reading-order links are labelled separately.
  const callRoutes=[
    {from:'tx:rpc',line:923,match:'send_raw_transaction',to:'tx:recover',targetFn:'send_raw_transaction'},
    {from:'tx:recover',line:90,match:'send_pool_transaction',to:'tx:submit',targetFn:'send_pool_transaction'},
    {from:'tx:recover',line:102,match:'recover_raw_transaction_with_cache',to:'tx:recovery-hook',targetFn:'recover_raw_transaction_with_cache'},
    {from:'tx:recover',line:106,match:'recover_raw_transaction',to:'tx:recovery-hook',targetFn:'recover_raw_transaction'},
    {from:'tx:submit',line:111,match:'add_pool_transaction',to:'tx:queue',targetFn:'add_pool_transaction'},
    {from:'area:send-receive',line:125,match:'process_batch',to:'tx:batch',targetFn:'process_batch'},
    {from:'tx:batch',line:71,match:'add_transaction',to:'tx:pool',targetFn:'add_transaction'},
    {from:'tx:batch',line:91,match:'add_transactions',to:'tx:pool',targetFn:'add_transactions'},
    {from:'tx:batch',line:101,match:'add_transactions_with_origins',to:'tx:pool',targetFn:'add_transactions_with_origins'},
    {from:'tx:pool',line:500,match:'self.validate',to:'area:send-validation-dispatch',targetFn:'validate'},
    {from:'tx:pool',line:501,match:'self.pool.add_transactions',to:'area:send-pool-limit',targetFn:'add_transactions'},
    {from:'area:send-validation-dispatch',line:389,match:'validate_transaction',to:'area:send-validation-task',targetFn:'validate_transaction'},
    {from:'area:send-validation-task',line:244,match:'validate_transaction',to:'area:send-validation-entry',targetFn:'validate_transaction'},
    {from:'area:send-validation-entry',line:1015,match:'validate_one',to:'area:send-validation-order',targetFn:'validate_one'},
    {from:'area:send-validation-order',line:411,match:'validate_stateless',to:'area:send-stateless',targetFn:'validate_stateless'},
    {from:'area:send-validation-order',line:431,match:'validate_stateful',to:'area:send-stateful',targetFn:'validate_stateful'},
    {from:'area:send-stateful',line:687,match:'validate_sender_nonce',to:'area:send-nonce',targetFn:'validate_sender_nonce'},
    {from:'area:send-stateful',line:693,match:'validate_sender_balance',to:'area:pool-balance',targetFn:'validate_sender_balance'},
    {from:'area:send-pool-limit',line:687,match:'self.add_transaction',to:'area:send-pool-add',targetFn:'add_transaction'},
    {from:'area:rpc-balance-entry',line:698,match:'balance',to:'area:rpc-balance-read',targetFn:'balance'},
    {from:'startup:network',line:1172,match:'poll_nested_stream_with_budget!',to:'area:network-budget',kind:'macro',targetFn:'poll_nested_stream_with_budget'},
    {from:'startup:network',line:1183,match:'poll_nested_stream_with_budget!',to:'area:network-budget',kind:'macro',targetFn:'poll_nested_stream_with_budget'}
  ];
  function callMarkup(part,line,c){
    let html=esc(part);
    for(const link of c.callLinks||[])if(link.line===line&&part.includes(link.match)){
      html=html.replace(esc(link.match),`<button type="button" class="rh-call" data-reading-jump="${esc(link.to)}" data-reading-target-line="${link.targetLine}" data-reading-kind="${link.kind||'function'}" title="${link.kind==='macro'?'マクロの定義':'この呼び出し先のコード'}を同じページで読む" aria-label="${esc(link.match)}の${link.kind==='macro'?'マクロ定義':'呼び出し先'}を読む">${esc(link.match)}</button>`);
    }
    return html;
  }
  function context(id,commit){const d=data();return d&&d.commit===commit?d.contexts[id]:undefined;}
  function topicContext(id,commit,topic){
    const c=context(id,commit),claims=globalThis.ReadingLenses?.rustContextClaims?.(topic,id)||data()?.rustTopics?.[topic]?.claimsByContext?.[id];if(!c||!claims?.length)return c;
    const lines=new Set(claims.map(h=>h.line));
    return {...c,lines:[...c.lines.filter(h=>!lines.has(h.line)),...claims.map(h=>({line:h.line,match:h.match,label:h.label||'この構文で確かめる点',explanation:h.text||h.explanation}))].sort((a,b)=>a.line-b.line)};
  }
  function forSource(path,line,commit){
    if(!data()||data().commit!==commit)return;
    return Object.entries(data().contexts).filter(([,c])=>c.source.path===path&&c.source.start<=line&&line<=c.source.end).sort((a,b)=>(a[1].source.end-a[1].source.start)-(b[1].source.end-b[1].source.start))[0]?.[0];
  }
  function tokenMarkup(line,lineNumber,c){
    // Strings/comments and tracing's ?field formatting are not Rust error propagation.
    return line.split(/(\/\/.*$|"(?:[^"\\]|\\.)*"|\.await|\.expect|\?\?|\?|&self\b|&tx\b|->|\b(?:async|fn|let|Result|RpcResult|Ok|Err|Bytes|B256|Self|move|oneshot|handle|if|for|match|return|continue|Some|None)\b)/g).map((part,index,parts)=>{
      if(part.startsWith('//')||part.startsWith('"'))return esc(part);
      const override=c?.tokenHints?.[lineNumber]?.[part];
      if(override)return `<button type="button" class="rh-token" data-rh-term="${esc(override)}" aria-label="${esc(part)} の意味を表示">${esc(part)}</button>`;
      if(part==='?'&&/\b(?:trace|debug|info|warn|error)!/.test(line))return `<button type="button" class="rh-token" data-rh-term="logging" aria-label="ログの ? の意味を表示">?</button>`;
      if(part==='?'&&/^(?:\s*[A-Za-z_])/.test(parts[index+1]||''))return esc(part);
      return syntax[part]?`<button type="button" class="rh-token" data-rh-term="${syntax[part]}" aria-label="${esc(part)} の意味を表示">${esc(part)}</button>`:callMarkup(part,lineNumber,c);
    }).join('');
  }
  function codeHtml(c){
    return c.source.code.split('\n').map((line,i)=>{
      const number=c.source.start+i,hints=(c.lines||[]).filter(h=>h.line===number);
      const comments=hints.map(h=>`<span class="rh-inline-comment" data-comment-for="${number}" role="note" aria-label="L${number}の補助コメント"><span class="rh-comment-label">補助コメント · L${number}</span><span class="rh-comment-text">// ${esc(h.explanation)}</span></span>`).join('');
      return comments+`<span class="rh-code-line" data-code-line="${number}"><button type="button" class="rh-line-number" data-rh-source-line="${number}" aria-pressed="false" aria-label="L${number}を選択">${number}</button><code>${tokenMarkup(line,number,c)}</code></span>`;
    }).join('');
  }
  function basicLinks(c){
    const markup=c.source.code.split('\n').map((line,i)=>tokenMarkup(line,c.source.start+i,c)).join(''),ids=[...new Set([...markup.matchAll(/data-rh-term="([^"]+)"/g)].map(m=>m[1]))];
    return ids.filter(id=>data().terms[id]).map(id=>`<button type="button" data-rh-term="${esc(id)}">${esc(data().terms[id].name)}</button>`).join('');
  }
  function operationReadings(id){
    const operation=data()?.operationLinks?.find(r=>r.id===id),send=data()?.lessonLinks?.find(r=>r.lesson==='send');
    if(!operation||!send)return [];
    return operation.contexts.map(context=>{
      const reading=send.readings.find(r=>r.context===context);
      return reading?{...reading,connection:operation.connections?.[context]||reading.connection}:undefined;
    }).filter(Boolean);
  }
  function areaReadings(id,part){const r=data()?.areaReadings?.find(r=>r.area===id);return (part==='followup'?r?.followup:r)?.readings||[];}
  // Display state is per logical question and per document, never notes/URL/storage.
  const layoutStates=new Map(),layoutBindings=new WeakMap(),layoutScopes=new WeakMap();
  function readingScope(host){return host?.closest?.('.learn-core-code')||host?.closest?.('[data-reading-navigation-scope]')||host;}
  function scopeHosts(scope){return [...(scope?.matches?.('[data-reading-help]')?[scope]:[]),...(scope?.querySelectorAll?.('[data-reading-help]')||[])].filter(host=>mounted.has(host)&&readingScope(host)===scope);}
  function layoutKey(scope,hosts){return data()?.commit+':'+(scope.dataset?.readingScopeKey||scope.dataset?.startupSequence||'source:'+hosts[0]?.dataset.readingHelp+':'+(hosts[0]?.dataset.helpPath||'')+':'+(hosts[0]?.dataset.helpLine||''));}
  function setSourceOpen(source,open){if(source&&source.open!==open){source._layoutExpectedOpen=open;source.open=open;}}
  function layoutState(scope){const hosts=scopeHosts(scope);if(!hosts.length)return;const key=layoutKey(scope,hosts);let state=layoutStates.get(key);const existed=!!state;if(!state){state={mode:prefs().code==='first'?'focus':'parallel',manual:false,active:hosts[0].dataset.readingHelp,focusClosed:false,parallelOpen:new Map()};layoutStates.set(key,state);}for(const host of hosts)if(!state.parallelOpen.has(host.dataset.readingHelp))state.parallelOpen.set(host.dataset.readingHelp,host.dataset.helpParallelOpen!==undefined?host.dataset.helpParallelOpen==='true':host.dataset.helpOpen!=='false');if(!hosts.some(h=>h.dataset.readingHelp===state.active))state.active=hosts[0].dataset.readingHelp;const generation=layoutScopes.get(scope);if((!generation||generation.key!==key||generation.first!==hosts[0])&&existed&&state.interacted)scope._layoutRestorePending=true;layoutScopes.set(scope,{key,first:hosts[0]});return {state,hosts,key};}
  function updateLayoutControls(scope,entry=layoutState(scope)){
    if(!entry)return;const {state,hosts}=entry,index=hosts.findIndex(h=>h.dataset.readingHelp===state.active);scope.dataset.readingMode=state.mode;
    ensureLayoutControls(scope,entry);hosts.forEach((host,i)=>host.dataset.readingActive=String(i===index));
    for(const host of hosts){const current=hosts.indexOf(host),bar=host.querySelector('[data-reading-layout-controls]');if(!bar)continue;bar.hidden=hosts.length<2;bar.querySelectorAll('[data-reading-layout-mode]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.readingLayoutMode===state.mode)));const label=bar.querySelector('[data-reading-position]');if(label)label.textContent=`${current+1} / ${hosts.length} · ${context(host.dataset.readingHelp,data()?.commit)?.title||host.dataset.readingHelp}`;label.title=context(host.dataset.readingHelp,data()?.commit)?.title||host.dataset.readingHelp;
      for(const [selector,offset] of [['[data-reading-previous]',-1],['[data-reading-next]',1]]){const button=bar.querySelector(selector),destination=hosts[current+offset];if(button){button.disabled=!destination;button.dataset.readingDestinationContext=destination?.dataset.readingHelp||'';}}
      const picker=bar.querySelector('[data-reading-source-choice]');if(picker){picker.innerHTML=hosts.map((h,i)=>`<option value="${esc(h.dataset.readingHelp)}">${i+1}. ${esc(context(h.dataset.readingHelp,data()?.commit)?.title||h.dataset.readingHelp)}</option>`).join('');picker.value=host.dataset.readingHelp;}
      host.dataset.readingActive=String(current===index);
    }
  }
  function applyReadingLayout(scope,active){const entry=layoutState(scope);if(!entry)return;const {state,hosts}=entry;if(active&&hosts.some(h=>h.dataset.readingHelp===active))state.active=active;
    const current=hosts.find(h=>h.dataset.readingHelp===state.active);if(state.mode==='focus'&&current){const group=current.closest('[data-reading-group]');if(group&&scope.matches?.('.learn-core-code')){scope.querySelectorAll('[data-reading-group]').forEach(g=>g.open=g===group);scope.querySelectorAll('[data-reading-phase]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.readingPhase===group.dataset.readingGroup)));}for(let p=current.parentElement;p&&p!==scope;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;}
    for(const host of hosts)setSourceOpen(host.querySelector('.rh-source'),state.mode==='focus'?host.dataset.readingHelp===state.active&&!state.focusClosed:!!state.parallelOpen.get(host.dataset.readingHelp));updateLayoutControls(scope,entry);
  }
  function activateReadingSource(host){const scope=readingScope(host),entry=layoutState(scope);if(!entry)return;entry.state.active=host.dataset.readingHelp;entry.state.focusClosed=false;entry.state.interacted=true;if(entry.state.mode==='parallel')entry.state.parallelOpen.set(host.dataset.readingHelp,true);applyReadingLayout(scope,host.dataset.readingHelp);}
  function setReadingMode(scope,mode,active){if(!['focus','parallel'].includes(mode))return;const entry=layoutState(scope);if(!entry)return;const {state,hosts}=entry;
    if(state.mode==='parallel')for(const host of hosts)state.parallelOpen.set(host.dataset.readingHelp,!!host.querySelector('.rh-source')?.open);
    if(active&&hosts.some(h=>h.dataset.readingHelp===active))state.active=active;state.mode=mode;state.manual=true;state.interacted=true;state.focusClosed=false;if(mode==='parallel')state.parallelOpen.set(state.active,true);applyReadingLayout(scope);
  }
  function initializeReadingLayouts(root){const scopes=new Set();for(const host of [...(root?.matches?.('[data-reading-help]')?[root]:[]),...(root?.querySelectorAll?.('[data-reading-help]')||[])])if(mounted.has(host))scopes.add(readingScope(host));for(const scope of scopes){const entry=layoutState(scope);if(!entry)continue;
      if(!entry.state.manual){const next=prefs().code==='first'?'focus':'parallel';if(next!==entry.state.mode){if(entry.state.interacted)scope._layoutRestorePending=true;if(next==='parallel'&&!entry.state.focusClosed)entry.state.parallelOpen.set(entry.state.active,true);if(next==='focus')entry.state.focusClosed=!entry.hosts.find(h=>h.dataset.readingHelp===entry.state.active)?.querySelector('.rh-source')?.open;entry.state.mode=next;}}
      for(const host of entry.hosts){const source=host.querySelector('.rh-source');if(!source||layoutBindings.has(source))continue;layoutBindings.set(source,true);source._layoutExpectedOpen=source.open;source.querySelector('summary')?.addEventListener('click',()=>{const current=layoutState(readingScope(host));if(current)current.state.interacted=true;});source.addEventListener('toggle',()=>{
          if(Object.hasOwn(source,'_layoutExpectedOpen')){const expected=source._layoutExpectedOpen;delete source._layoutExpectedOpen;if(expected===source.open)return;}
          const live=layoutState(readingScope(host));if(!live)return;if(source.open){live.state.active=host.dataset.readingHelp;live.state.focusClosed=false;if(live.state.mode==='focus')applyReadingLayout(readingScope(host),host.dataset.readingHelp);else live.state.parallelOpen.set(host.dataset.readingHelp,true);}else if(live.state.mode==='parallel')live.state.parallelOpen.set(host.dataset.readingHelp,false);else if(live.state.active===host.dataset.readingHelp)live.state.focusClosed=true;updateLayoutControls(readingScope(host),live);
        });
      }
      if(!scope._layoutContainerBound){scope._layoutContainerBound=true;scope.addEventListener?.('toggle',event=>{const detail=event.target;if(!detail.open||detail.matches?.('.rh-source,.rh-context,.learn-core-code,.learn-code-group'))return;const entry=layoutState(scope),inside=entry?.hosts.filter(host=>detail.contains?.(host))||[],target=inside.find(host=>host.dataset.readingHelp===entry.state.active)||inside[0];if(target&&entry.state.mode==='focus')activateReadingSource(target);},true);}
      applyReadingLayout(scope);
    }
  }
  let layoutSyncPending=false;
  function scheduleLayoutSync(){if(layoutSyncPending||typeof document==='undefined')return;layoutSyncPending=true;queueMicrotask(()=>{layoutSyncPending=false;initializeReadingLayouts(document);const scopes=new Set([...document.querySelectorAll('[data-reading-help]')].map(readingScope));for(const scope of scopes)if(scope?._layoutRestorePending){if(document.querySelector('.studio-assistance[open]'))continue;delete scope._layoutRestorePending;if(document.activeElement?.matches?.('textarea,input,select'))continue;if(scope.closest?.('[data-reading-viewport-owner]'))continue;const entry=layoutState(scope),host=entry?.hosts.find(h=>h.dataset.readingHelp===entry.state.active);if(host)requestAnimationFrame(()=>{if(host.isConnected)alignReadingTarget(host);});}});}
  if(typeof document!=='undefined')document.addEventListener('toggle',event=>{if(event.target.matches?.('.studio-assistance')&&!event.target.open)scheduleLayoutSync();},true);
  function layoutControls(){return '<nav class="rh-reading-layout" data-reading-layout-controls aria-label="原文の読み方"><button type="button" data-reading-previous aria-label="前の原文">← 前</button><span data-reading-position role="status"></span><button type="button" data-reading-next aria-label="次の原文">次 →</button><details class="rh-layout-options"><summary>表示・原文選択</summary><div class="rh-layout-options-body"><div class="rh-layout-modes"><button type="button" data-reading-layout-mode="focus">一つずつ読む</button><button type="button" data-reading-layout-mode="parallel">原文を並べる</button></div><label>原文を選ぶ<select data-reading-source-choice></select></label><p>前後は読む順番です。実際の呼び出しはコードの実線の下線から辿れます。</p></div></details></nav>';}
  function ensureLayoutControls(scope,entry){const host=entry.hosts.find(h=>h.dataset.readingHelp===entry.state.active)||entry.hosts[0],source=host?.querySelector('.rh-source');if(!source)return;let bar=scope._readingLayoutBar;if(!bar||!scope.contains(bar)){const shell=document.createElement('div');shell.innerHTML=layoutControls();bar=shell.firstElementChild;scope._readingLayoutBar=bar;}if(bar.parentElement!==source.parentElement||bar.nextElementSibling!==source)source.before(bar);bar.hidden=entry.hosts.length<2;}
  function revealCodeLine(host,line){const original=host.querySelector(`[data-code-line="${Number(line)}"]`),scroller=host.querySelector('.rh-code');if(!original||!scroller||scroller.clientHeight<=0)return;const comments=[...host.querySelectorAll(`[data-comment-for="${Number(line)}"]`)].filter(c=>!c.hidden),start=Math.min(original.offsetTop,...comments.map(c=>c.offsetTop)),end=Math.max(original.offsetTop+original.offsetHeight,...comments.map(c=>c.offsetTop+c.offsetHeight));scroller.dataset.readingTargetFit=end-start<=scroller.clientHeight-24?'comment-and-row':'original-only-needs-review';scroller.scrollTop=Math.max(0,end-start<=scroller.clientHeight-24?start-12:original.offsetTop-12);}
  // Height covered at the top by headers and the lesson's sticky phase bar once the target is scrolled to.
  function readingSafeTop(host){const dialog=host.closest('dialog'),header=dialog?.querySelector('.source-head');let safeTop=header?Math.max(0,header.getBoundingClientRect().bottom):0;if(!dialog){const scope=readingScope(host);for(const node of [...document.querySelectorAll('.studio-header,.studio-nav'),...(scope?.querySelectorAll?.('.learn-code-phases')||[])]){const style=getComputedStyle(node),r=node.getBoundingClientRect();if(r.height<=0)continue;// A sticky bar is measured where it will stick after the scroll, not where it sits now.
if(style.position==='fixed'&&r.top<=1&&r.bottom>0)safeTop=Math.max(safeTop,r.bottom);else if(style.position==='sticky'&&style.top!=='auto')safeTop=Math.max(safeTop,(parseFloat(style.top)||0)+r.height);}}return safeTop;}
  // A clicked row stays where it is unless it (or its adjacent comments) is cut off; then scroll the least amount.
  function keepLineVisible(host,line){const row=host.querySelector(`[data-code-line="${Number(line)}"]`);if(!row||typeof row.scrollIntoView!=='function')return;const top=readingSafeTop(host)+8;for(const el of [...host.querySelectorAll(`[data-comment-for="${Number(line)}"]`)].filter(c=>!c.hidden&&c.getClientRects().length).concat(row)){el.style.scrollMarginTop=top+'px';el.style.scrollMarginBottom='8px';el.scrollIntoView({block:'nearest'});}}
  function alignReadingTarget(host,line,preserveSelection=false){if(!host)return;const source=host.querySelector('.rh-source'),body=host.querySelector('.rh-source-body'),pre=host.querySelector('.rh-code');host.querySelector('.rh-layout-options')?.removeAttribute('open');if(!source||!body||!pre)return;const selected=line?host.querySelector(`[data-rh-source-line="${Number(line)}"]`):host.querySelector('[data-rh-source-line][aria-pressed="true"]');const row=selected||host.querySelector('[data-rh-source-line]');if(!preserveSelection&&!selected&&row)row.click();if(preserveSelection)revealCodeLine(host,line);else host._restoreSelectedSource?.();const safeTop=readingSafeTop(host);const anchor=host.querySelector('[data-reading-layout-controls]:not([hidden])')||source;anchor.style.scrollMarginTop=(safeTop+8)+'px';anchor.scrollIntoView({block:'start'});const top=pre.getBoundingClientRect().top;pre.style.maxHeight=Math.min(550,Math.max(120,innerHeight-top-18))+'px';if(preserveSelection)revealCodeLine(host,line);else host._restoreSelectedSource?.();row?.focus({preventScroll:true});}

  function render(id,commit,{openCode=true,lesson,journey,rustTopic,operation,filePath,component,area,part}={}){
    const c=topicContext(id,commit,rustTopic);if(!c)return '';
    const options=prefs();
    const annotated={...c,callLinks:callRoutes.filter(r=>r.from===id&&data().contexts[r.to]).map(r=>{const dest=data().contexts[r.to];const offset=dest.source.code.split('\n').findIndex(line=>line.match(r.kind==='macro'?/\bmacro_rules!\s+([A-Za-z_][A-Za-z_0-9]*)/:/\bfn\s+([A-Za-z_][A-Za-z_0-9]*)/)?.[1]===r.targetFn);return {...r,targetLine:offset<0?dest.source.start:dest.source.start+offset};})};
    return `<section class="rh-panel" aria-label="この箇所の読解ヒント"><details class="rh-context"><summary>読む範囲・用語を確かめる</summary><p class="rh-intro">${esc(c.intro)}</p><div class="rh-vocabulary" data-concept-hints><span>この言葉は？</span>${c.terms.map(id=>`<button type="button" data-rh-term="${esc(id)}">${esc(data().terms[id].name)}</button>`).join('')}</div><div class="rh-concept-answer" role="status" aria-live="polite" hidden></div></details><details class="rh-source"${openCode?' open':''}><summary>実コードをこの場で確かめる：${esc(c.title)} <span>L${c.source.start}–${c.source.end}</span></summary><div class="rh-source-body"><div class="rh-code-controls"><label><input type="checkbox" data-rh-basics${options.code==='first'?' checked':''}> 記号の一覧を表示</label><label><input type="checkbox" data-rh-trace${options.code!=='rust'?' checked':''}> 日本語の補助コメントを表示</label></div><div class="rh-code-navigation"><span class="rh-selection-status" role="status" aria-live="polite">行番号で選択できます。点線の下線は言葉の補助${annotated.callLinks.length?'、実線の下線は呼び出し先の実装':''}を開きます。</span><button type="button" data-rh-selected-hint hidden>この行のヒント</button><button type="button" data-reading-back hidden>元の原文へ戻る</button></div><pre class="rh-code" tabindex="0" aria-label="${esc(c.title)}の実コード。記号の意味をその場で開けます">${codeHtml(annotated)}</pre><div class="rh-symbol-answer" role="status" aria-live="polite" hidden></div><div class="rh-selection-answer" role="status" aria-live="polite" hidden></div><div class="rh-basics"${options.code==='first'?'':' hidden'}><div class="rh-basic-links" aria-label="このコードにある記号の意味">${basicLinks(c)}</div></div>${c.note?`<p class="rh-source-note">${esc(c.note)}</p>`:''}${c.relatedReadings?.length?`<div class="rh-related-sources"><p>関連する原文</p>${c.relatedReadings.map(r=>`<button type="button" data-reading-jump="${esc(r.context)}" data-reading-kind="related-source">${esc(r.title||r.purpose||data().contexts[r.context]?.title)}</button>`).join('')}<p class="learn-small">読解のための参照です。この順に関数が呼ばれることを表す矢印ではありません。</p></div>`:''}<p class="rh-evidence">原文：${esc(c.source.path)} · ${esc(commit.slice(0,12))}。行番号・コードは原文のまま、ヒントは解説者による読解です。</p></div></details></section>`;
  }
  function readingSequence(r,id,isLocal,isJourney=false,options={}){
    if(!r)return '';
    const readings=r.readings?.length?r.readings:[{context:r.context,title:r.title,purpose:r.why,connection:r.scope}];
    const picker=readings.length>=8?`<details class="learn-code-advanced" data-reading-advanced><summary>処理名から直接探す</summary><div class="learn-code-picker"><label>処理を選ぶとそのコードへ移動します<select data-reading-destination>${readings.map((reading,i)=>`<option value="${esc(reading.context)}">${i+1}. ${reading.group?esc(reading.group)+'：':''}${esc(reading.title)}</option>`).join('')}</select></label><button type="button" data-reading-select-jump>もう一度表示</button></div></details>`:'';
    const stageHtml=readings.map((reading,i)=>{
      const c=context(reading.context,data().commit),owner=data().sourceOwners?.[reading.context]||(reading.context===r.context?r:undefined);if(!c||!owner?.crate)return '';
      const source=c.source,crate=owner.crate,origin=options.origin||(isJourney?{journey:id}:{lesson:id});
      const codeUrl=isLocal?'/reader#'+new URLSearchParams({path:source.path,code:1,start:source.start,end:source.end,...origin}):source.url;
      const crateUrl=isLocal?'/reader#'+new URLSearchParams({area:owner.area,crate:crate.id,...origin}):crate.url;
      const external=isLocal?'':' target="_blank" rel="noreferrer"';
      return `<section class="learn-reading-stage" id="reading-${esc(reading.context)}" data-reading-stage="${esc(reading.context)}" data-reading-essential="${reading.essential!==false}"><h3>${i+1}. ${esc(reading.title)}${reading.essential===false?' <small>詳しく読む</small>':''}</h3>${options.omitPurpose?'':`<p class="learn-reading-purpose">${esc(reading.purpose)}</p>`}<div data-reading-help="${esc(reading.context)}" data-help-commit="${esc(data().commit)}" data-help-open="${prefs().code==='first'?i===0:reading.essential!==false&&(options.openAll||((r.phases?.length||readings.some(r=>r.group))?reading.group===readings[0].group:i===0))}" data-help-parallel-open="${reading.essential!==false&&(options.openAll||((r.phases?.length||readings.some(r=>r.group))?reading.group===readings[0].group:i===0))}" data-help-rust-topic="${esc(reading.rustTopic||options.rustTopic||'')}" data-help-lesson="${isJourney?'':esc(id)}" data-help-journey="${isJourney?esc(id):''}" data-help-operation="${esc(options.operation||'')}" data-help-file-role="${esc(options.filePath||'')}" data-help-component="${esc(options.component||'')}" data-help-area="${esc(options.area||'')}" data-help-area-part="${esc(options.part||'')}"></div>${reading.connection?`<p class="learn-code-connection">${esc(reading.connection)}</p>`:''}<div class="learn-code-navigation">${readings[i+1]?`<button type="button" data-reading-jump="${esc(readings[i+1].context)}">次に読む：${esc(readings[i+1].title)} →</button>`:''}</div><details class="learn-source-links"><summary>原文のファイル・担当クレート</summary><div class="learn-implementation-links"><a href="${esc(codeUrl)}"${external}>原文のファイルと行範囲へ${isLocal?'':' ↗'}</a><a href="${esc(crateUrl)}"${external}>担当クレート：${esc(crate.name)}${isLocal?'':' ↗'}</a></div></details></section>`;
    });
    const groups=[];readings.forEach((reading,i)=>{const label=reading.group||'';let group=groups[groups.length-1];if(!group||group.label!==label)groups.push(group={label,items:[],contexts:[]});group.items.push(stageHtml[i]);group.contexts.push(reading.context);});
    const lessonId=isJourney?undefined:r.lesson||(r.kind==='lesson'?r.key:undefined),primary=lessonId?data().primaryTrails?.find(p=>p.lesson===lessonId):undefined;
    const primaryHtml=primary?primaryOrder(primary,readings):'';
    const grouped=groups.some(g=>g.label),phases=grouped?`<nav class="learn-code-phases" aria-label="読む流れを選ぶ">${groups.map((g,i)=>`<button type="button" data-reading-phase="${i}" aria-pressed="${i===0}">${i+1}. ${esc(g.label||'関連する処理')}</button>`).join('')}</nav>`:'';
    const sections=groups.map((group,i)=>group.label?`<details class="learn-code-group" data-reading-group="${i}"${i===0?' open':''}><summary>${esc(group.label)} <span>（${group.items.length}箇所）</span></summary>${r.phases?.find(p=>p.title===group.label)?.relationship?`<p class="learn-phase-relationship">${esc(r.phases.find(p=>p.title===group.label).relationship)}</p>`:''}${group.items.join('')}</details>`:group.items.join('')).join('');
    return `${isJourney||options.header===false?'':`<span>説明をコードで確かめる</span><h2>${esc(r.title)}</h2><p>${esc(r.why)}</p>`}<details class="learn-core-code" data-reading-scope-key="${esc(options.scopeKey||((isJourney?'journey:':options.operation?'operation:':options.filePath?'role:':options.component?'component:':options.area?'area:':'reading:')+id+(options.part?':'+options.part:'')))}" open><summary>${readings.length>=8?'読む流れと処理を選ぶ':'このページで読むコード'}（${readings.length}箇所）</summary><p class="learn-code-scope">${esc(r.scope||'')}</p>${primaryHtml}${grouped?'<p class="learn-small">流れを選ぶと、必要な原文がこの下に開きます。ここでの並びは読む順番です。実行時の呼び出し・依頼と返答は、各コードの補助コメントで確認します。</p>':''}${phases}${picker}${sections}<p class="learn-small">「補助コメント」は解説者が添えた日本語です。行番号はRethの原文に対応します。担当クレートは、そのコードをまとめてビルドする単位です。</p></details>`;
  }

  // Meaning-based order over the lesson's existing sources. Each trail starts
  // from its own input; landmarks only name pinned lines and their code text.
  const landmarkLabels={input:'入力',condition:'条件',call:'呼び出し',channel:'通り道を作る',request:'依頼',reply:'返答',wait:'待ち',result:'結果',error:'失敗'};
  const viaLabels={call:'呼び出し先',macro:'マクロの定義',request:'依頼の受け手',reply:'返答の受け手',related:'読む順番（呼び出しではありません）'};
  function primaryOrder(p,readings){
    const title=id=>readings.find(r=>r.context===id)?.title||context(id,data().commit)?.title||id;
    const trails=p.trails.map((t,ti)=>`<li class="learn-primary-trail"><b>${esc(t.title)}</b><ol>${t.steps.map(step=>`<li class="learn-primary-step">${step.via?`<span class="learn-primary-via" data-reading-via="${esc(step.via.kind)}">↓ ${esc(viaLabels[step.via.kind])}${step.via.line?` · ${step.via.from?esc(title(step.via.from))+'の':''}L${step.via.line} <code>${esc(step.via.match)}</code>`:''}</span>`:''}<button type="button" class="learn-primary-source" data-reading-landmark="${esc(step.context)}" data-reading-target-line="${step.landmarks[0].line}">${esc(title(step.context))}</button><span class="learn-primary-landmarks">${step.landmarks.map(m=>`<button type="button" data-reading-landmark="${esc(step.context)}" data-reading-target-line="${m.line}" data-landmark-role="${esc(m.role)}"><small>${esc(landmarkLabels[m.role])}</small> L${m.line} <code>${esc(m.match)}</code></button>`).join('')}</span></li>`).join('')}</ol></li>`).join('');
    return `<details class="learn-primary" data-reading-primary="${esc(p.lesson)}" open><summary>主な読み順：${esc(p.question)}</summary><p class="learn-small">入力ごとに分けた順番です。別の入力の流れは矢印でつなぎません。行を押すと、その原文の行へ移動します。ほかの原文も下の一覧に残っています。</p><ol class="learn-primary-trails">${trails}</ol></details>`;
  }

  function lessonBridge(id,isLocal){return readingSequence(data()?.lessonLinks?.find(r=>r.lesson===id),id,isLocal);}
  function journeyBridge(id,isLocal,commit=data()?.commit){if(!data()||commit!==data().commit)return '';const r=data().journeyLinks?.find(r=>r.id===id);return r?readingSequence({...r,context:r.readings[0]?.context,why:r.goal},id,isLocal,true):'';}
  function operationBridge(id,isLocal,origin,commit=data()?.commit){if(!data()||commit!==data().commit)return '';const r=data().operationLinks?.find(r=>r.id===id);return r?readingSequence({...r,readings:operationReadings(id)},id,isLocal,false,{header:false,operation:id,origin:origin||{step:id,from:'#'+new URLSearchParams({lens:'flow',step:id})}}):context('tx:'+id,data()?.commit)?`<p class="reading-uncovered">この段階の説明に必要な原文が、まだ揃っていません。選択した関数の原文を表示します。</p><div data-reading-help="tx:${esc(id)}" data-help-commit="${esc(data().commit)}"></div>`:'';}
  function fileRoleBridge(path,isLocal,commit=data()?.commit){if(!data()||commit!==data().commit)return '';const r=data().fileRoleLinks?.find(r=>r.path===path);return r?readingSequence(r,path,isLocal,false,{header:false,filePath:path,origin:{from:'#'+new URLSearchParams({path})}}):'';}
  function componentBridge(area,component,isLocal,commit=data()?.commit){if(!data()||commit!==data().commit)return '';const r=data().componentLinks?.find(r=>r.area===area&&r.component===component);return r?readingSequence(r,component,isLocal,false,{header:false,component:area+':'+component,origin:{area}}):'';}
  function areaBridge(id,part,isLocal,commit=data()?.commit){if(!data()||commit!==data().commit)return '';const a=data().areaReadings?.find(r=>r.area===id),r=part==='followup'?a?.followup:a;return r?.readings?.length?readingSequence({...r,scope:'「次に読む」は原文の読解順です。実際の要求と返答は、補助コメントと接続説明で確認します。'},id,isLocal,false,{header:false,area:id,part,origin:{from:'#'+new URLSearchParams({area:id})}}):'';}
  function routeIntroduction(r){
    if(r.kind==='rust-topic'||r.kind==='rust'){
      const lesson=data()?.rustTopics?.[r.topic]?.lesson;if(!lesson)return '';
      return `<section class="rh-reading-goal"><h2>${esc(lesson.name)}</h2><p class="rh-reading-start">${r.selectedStep?`最初に読む原文：${esc(r.readings[0]?.title)}`:'このテーマの原文を、全体の並びで読みます。'}</p><p class="learn-small">このテーマで読む記号：<code>${esc(lesson.rust)}</code></p><p>${esc(lesson.problem)}</p><p>${esc(lesson.plain)}</p><details class="rh-ts-comparison"><summary>TypeScriptの例と比べる</summary><p class="learn-small">理解のための簡略例です。Rethのコードを移植したものではありません。</p><pre>${esc(lesson.ts)}</pre><p>${esc(lesson.difference)}</p></details></section>`;
    }
    const detail=r.legacy||r.annotation;
    if((r.kind==='legacy-detail'||r.kind==='legacy')&&detail){
      return `<section class="rh-reading-goal"><h2>${esc(detail.question||detail.title||r.title)}</h2><p>${esc(detail.summary||'')}</p><dl><dt>受け取るもの</dt><dd>${esc(detail.input||'')}</dd><dt>返すもの</dt><dd>${esc(detail.output||'')}</dd></dl><details data-code-detail><summary>分岐・副作用も確かめる</summary>${[detail.subtitle,detail.detail,detail.side,detail.branch].filter(Boolean).map(text=>`<p>${esc(text)}</p>`).join('')}</details><details class="rh-ts-comparison"><summary>構文と言語の補足</summary><p><code>${esc(detail.concept||'')}</code></p><p>${esc(detail.language||'')}</p><p>${esc(detail.compare||'')}</p>${detail.doc?.startsWith('https://')?`<a href="${esc(detail.doc)}" target="_blank" rel="noreferrer">言語・ライブラリの公式資料 ↗</a>`:''}</details></section>`;
    }
    return '';
  }
  function routeBridge(route,isLocal=false,origin){
    const r=typeof route==='string'?data()?.routeRegistry?.routes.find(r=>r.id===route):route;
    if(!r?.readings?.length)return '';
    return routeIntroduction(r)+readingSequence(r.kind==='legacy-detail'?{...r,scope:''}:r,r.key||r.id,isLocal,false,{header:false,origin:origin||r.origin,rustTopic:r.topic,scopeKey:'route:'+r.id,openAll:r.kind==='rust-topic'||r.kind==='rust',omitPurpose:r.kind==='legacy-detail'});
  }
  function contextBridge(id,isLocal=false,origin){
    const c=context(id,data()?.commit);if(!c)return '';
    const ids=id==='startup:network'?[id,'area:network-budget']:[id];
    return readingSequence({readings:ids.filter(key=>context(key,data().commit)).map(key=>{const c=data().contexts[key];return {context:key,title:c.title,purpose:c.intro,connection:c.note||''};}),scope:'このファイルにある解説対象の抜粋です。呼び出し先は原文の実線の下線から同じ場所で開けます。'},id,isLocal,false,{header:false,origin});
  }
  function selectFlowGroup(scope,group){
    scope.querySelectorAll('[data-reading-phase]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.readingPhase===group?.dataset.readingGroup)));
    if(!group)return;
    scope.querySelectorAll('[data-reading-group]').forEach(other=>other.open=other===group);
    const layout=layoutState(scope);if(layout&&layout.state.mode==='focus'&&!group.querySelector('[data-reading-help="'+layout.state.active+'"]')){layout.state.active=group.querySelector('[data-reading-help]')?.dataset.readingHelp||layout.state.active;layout.state.focusClosed=false;}group.querySelectorAll('[data-reading-stage]').forEach(stage=>{if(stage.dataset.readingEssential!=='false'){const host=stage.querySelector('[data-reading-help]');if(layout&&host)layout.state.parallelOpen.set(host.dataset.readingHelp,true);if(!layout||layout.state.mode==='parallel')setSourceOpen(stage.querySelector('.rh-source'),true);}});if(layout)applyReadingLayout(scope);
  }
  function resetReadingTrail(scope){scope._readingTrail=[];scope.querySelectorAll('[data-reading-back]').forEach(button=>button.hidden=true);}
  function focusContext(id,line,scope=typeof document==='undefined'?undefined:document){
    if(!scope)return false;
    const target=[...(scope.matches?.('[data-reading-stage]')?[scope]:[]),...scope.querySelectorAll('[data-reading-stage]')].find(x=>x.dataset.readingStage===id)||[...(scope.matches?.('[data-reading-help]')?[scope]:[]),...scope.querySelectorAll('[data-reading-help]')].find(x=>x.dataset.readingHelp===id);
    if(!target)return false;
    const readingScope=target.closest('.learn-core-code');if(readingScope)selectFlowGroup(readingScope,target.closest('[data-reading-group]'));
    for(let parent=target;parent;parent=parent.parentElement)if(parent.tagName==='DETAILS')parent.open=true;
    const source=target.querySelector('.rh-source');if(!source)return false;const activeHost=target.matches?.('[data-reading-help]')?target:target.querySelector('[data-reading-help]');if(activeHost)activateReadingSource(activeHost);else source.open=true;
    const row=line?target.querySelector(`[data-rh-source-line="${Number(line)}"]`):undefined;row?.click();
    target.querySelector('[data-reading-help]')?._restoreSelectedSource?.();target._restoreSelectedSource?.();
    alignReadingTarget(activeHost,line);return true;
  }
  function termHtml(id){const t=data()?.terms[id];if(!t)return '';return `<div class="rh-answer-heading"><strong>${esc(t.name)}</strong><button type="button" data-rh-close aria-label="ヒントを閉じる">閉じる</button></div><p>${esc(t.meaning)}</p><p class="rh-example">${esc(t.example)}</p>`;}
  function applyPreferences(){
    if(typeof document==='undefined')return;
    document.querySelectorAll('[data-chain-detail]').forEach(d=>{if(!d.dataset.manual)d.open=prefs().chain==='new';if(!d.dataset.bound){d.querySelector('summary')?.addEventListener('click',()=>{d.dataset.manual='true';});d.dataset.bound='true';}});
    document.querySelectorAll('[data-code-detail]').forEach(d=>{if(!d.dataset.manual)d.open=prefs().code!=='first';if(!d.dataset.bound){d.querySelector('summary')?.addEventListener('click',()=>{d.dataset.manual='true';});d.dataset.bound='true';}});
    document.querySelectorAll('[data-reading-advanced]').forEach(d=>{if(!d.dataset.manual)d.open=prefs().chain==='known'&&prefs().code!=='first';if(!d.dataset.bound){d.querySelector('summary')?.addEventListener('click',()=>{d.dataset.manual='true';});d.dataset.bound='true';}});
    document.querySelectorAll('[data-reading-help]').forEach(host=>{
      const p=prefs();host.dataset.chain=p.chain;host.dataset.code=p.code;
      for(const [selector,region,enabled] of [['[data-rh-basics]','.rh-basics',p.code==='first'],['[data-rh-trace]','.rh-inline-comment',p.code!=='rust']]){
        const control=host.querySelector(selector);if(control&&!control.dataset.manual){control.checked=enabled;host.querySelectorAll(region).forEach(node=>node.hidden=!enabled);}
      }
      host._updateSourceNavigation?.();
      host._restoreSelectedSource?.();
    });
    initializeReadingLayouts(document);
    scheduleLayoutSync();
  }
  function mount(scope=document){
    const initialFocus=[];
    const wrapperSelector='[data-reading-operation],[data-file-role-reading],[data-component-reading],[data-area-reading-path]';
    const wrappers=[...(scope.matches?.(wrapperSelector)?[scope]:[]),...scope.querySelectorAll(wrapperSelector)];
    for(const wrapper of wrappers)if(!wrapper.dataset.ready){const local=wrapper.dataset.operationLocal==='true',commit=wrapper.dataset.operationCommit||data()?.commit,origin=wrapper.dataset.operationOrigin?{from:wrapper.dataset.operationOrigin}:undefined;const html=wrapper.dataset.areaReadingPath?areaBridge(wrapper.dataset.areaReadingPath,wrapper.dataset.areaReadingPart||'main',local,commit):wrapper.dataset.fileRoleReading?fileRoleBridge(wrapper.dataset.fileRoleReading,local,commit):wrapper.dataset.componentReading?componentBridge(wrapper.dataset.componentArea,wrapper.dataset.componentReading,local,commit):operationBridge(wrapper.dataset.readingOperation,local,origin,commit);if(html){wrapper.innerHTML=html;wrapper.dataset.ready='true';const manual=wrapper.parentElement?.querySelector('.manual-source');if(manual){if(!manual.dataset.manual)manual.open=false;manual.dataset.manual='true';manual.dataset.codeDetail='true';}}}
    for(const wrapper of wrappers)if(wrapper.dataset.readingEntryContext&&wrapper.dataset.ready)initialFocus.push({id:wrapper.dataset.readingEntryContext,line:Number(wrapper.dataset.readingTargetLine)||undefined,target:wrapper.querySelector('.learn-core-code')||wrapper});
    const references=[...(scope.matches?.('[data-reading-reference]')?[scope]:[]),...scope.querySelectorAll('[data-reading-reference]')];
    for(const reference of references)if(!reference.dataset.ready){
      const id=reference.dataset.readingReference;
      const existing=[...document.querySelectorAll('[data-reading-stage]')].find(stage=>stage.dataset.readingStage===id);
      if(existing){reference.hidden=true;reference.dataset.ready='true';if(reference.dataset.readingInitialFocus==='true'&&context(id,reference.dataset.helpCommit))initialFocus.push({id,line:Number(reference.dataset.readingTargetLine)||undefined,target:existing});continue;}
      const c=context(id,reference.dataset.helpCommit);if(!c)continue;
      reference.hidden=false;reference.innerHTML=reference.dataset.referenceOperation?operationBridge(reference.dataset.referenceOperation,false,undefined,reference.dataset.helpCommit):`<section class="learn-reading-stage" id="reading-${esc(id)}" data-reading-stage="${esc(id)}"><div data-reading-help="${esc(id)}" data-help-commit="${esc(reference.dataset.helpCommit)}" data-help-open="true"></div></section>`;reference.dataset.ready='true';if(reference.dataset.readingInitialFocus==='true')initialFocus.push({id,line:Number(reference.dataset.readingTargetLine)||undefined,target:reference});
    }
    for(const bridge of scope.querySelectorAll('[data-lesson-code]'))if(!bridge.dataset.ready){const html=lessonBridge(bridge.dataset.lessonCode,bridge.dataset.lessonLocal==='true');if(html){bridge.innerHTML=html;bridge.dataset.ready='true';}}
    const hosts=[...(scope.matches?.('[data-reading-help]')?[scope]:[]),...scope.querySelectorAll('[data-reading-help]')];
    for(const host of hosts){
      if(mounted.has(host))continue;
      const commit=host.dataset.helpCommit,id=host.getAttribute('data-reading-help')||forSource(host.dataset.helpPath,Number(host.dataset.helpLine),commit),c=topicContext(id,commit,host.dataset.helpRustTopic);
      if(!c){host.hidden=true;continue;}
      // Publish the resolved identity for path/line consumers as well as explicit IDs.
      host.dataset.readingHelp=id;
      const stateKey=commit+':'+id,saved=transient.get(stateKey)||{};transient.set(stateKey,saved);
      host.hidden=false;const manual=host.parentElement?.querySelector('.manual-source');if(manual){if(!manual.dataset.manual)manual.open=false;manual.dataset.manual='true';manual.dataset.codeDetail='true';}if(host.closest?.('#files-content'))document.body.classList.add('has-guided-file');if(host.closest?.('#view'))document.body.classList.add('guided-source');host.innerHTML=render(id,commit,{openCode:typeof saved.openCode==='boolean'?saved.openCode:host.dataset.helpOpen!=='false',lesson:host.dataset.helpLesson,journey:host.dataset.helpJourney,rustTopic:host.dataset.helpRustTopic,operation:host.dataset.helpOperation,filePath:host.dataset.helpFileRole,component:host.dataset.helpComponent,area:host.dataset.helpArea,part:host.dataset.helpAreaPart});mounted.add(host);if(host.dataset.helpCompact==='true'){host.querySelector('.rh-source').hidden=true;}
      const showTerm=(termId,code,reveal=false)=>{
        const region=host.querySelector(code?'.rh-symbol-answer':'.rh-concept-answer');region.hidden=false;region.innerHTML=termHtml(termId);const sourceLine=Number(host._hintTrigger?.closest('[data-code-line]')?.dataset.codeLine)||saved.term?.sourceLine||saved.sourceLine||c.source.start;saved.term={id:termId,code,sourceLine};if(code){const anchor=host.querySelector(`[data-code-line="${sourceLine}"]`);anchor?.after(region);if(reveal)region.scrollIntoView({block:'nearest'});}
      };
      const updateNavigation=()=>{
        const available=c.lines.some(h=>h.line===saved.sourceLine);
        const traceVisible=host.querySelector('[data-rh-trace]').checked;
        host.querySelector('[data-rh-selected-hint]').hidden=!available||traceVisible;
        if(traceVisible)host.querySelector('.rh-selection-answer').hidden=true;
      };
      host._updateSourceNavigation=updateNavigation;
      const selectSourceLine=(line,scroll=true)=>{
        if(!Number.isInteger(line)||line<c.source.start||line>c.source.end)return;
        saved.sourceLine=line;
        const index=c.lines.findIndex(h=>h.line===line);
        if(index>=0)saved.line=index;else delete saved.line;
        host.querySelectorAll('[data-code-line]').forEach(row=>row.classList.toggle('is-reading',Number(row.dataset.codeLine)===line));
        host.querySelectorAll('[data-rh-source-line]').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.rhSourceLine)===line)));
        host.querySelector('.rh-selection-status').textContent=`選択中：L${line}${index<0?'（この行の解説はありません）':''}`;
        updateNavigation();
        host.querySelector('.rh-selection-answer').hidden=true;
        host.querySelectorAll('[data-comment-for]').forEach(comment=>comment.classList.toggle('is-reading',Number(comment.dataset.commentFor)===line));
        if(scroll)revealCodeLine(host,line);
      };
      const showLine=index=>{const hint=c.lines[index];if(hint)selectSourceLine(hint.line);};
      host._restoreSelectedSource=()=>{if(Number.isInteger(saved.sourceLine))selectSourceLine(saved.sourceLine);};
      host.addEventListener('click',event=>{
        const term=event.target.closest('[data-rh-term]');
        if(term){host._hintTrigger=term;const code=!!term.closest('.rh-source');showTerm(term.dataset.rhTerm,code,true);return;}
        if(event.target.closest('[data-rh-close]')){event.target.closest('.rh-symbol-answer,.rh-concept-answer').hidden=true;delete saved.term;const trigger=host._hintTrigger,line=Number(trigger?.closest('[data-code-line]')?.dataset.codeLine);if(line)alignReadingTarget(host,line,true);trigger?.focus({preventScroll:true});return;}
        const sourceLine=event.target.closest('[data-rh-source-line]');
        if(sourceLine){const entry=layoutState(readingScope(host));if(entry){entry.state.active=id;entry.state.interacted=true;}selectSourceLine(Number(sourceLine.dataset.rhSourceLine),false);keepLineVisible(host,Number(sourceLine.dataset.rhSourceLine));updateLayoutControls(readingScope(host));return;}
        if(event.target.closest('[data-rh-selected-hint]')){
          const hint=c.lines.find(h=>h.line===saved.sourceLine);if(!hint)return;
          const answer=host.querySelector('.rh-selection-answer');answer.hidden=false;
          answer.innerHTML=`<div class="rh-answer-heading"><strong>L${hint.line} · ${esc(hint.label)}</strong><button type="button" data-rh-close-line>閉じる</button></div><p>${esc(hint.explanation)}</p>`;return;
        }
        if(event.target.closest('[data-rh-close-line]')){host.querySelector('.rh-selection-answer').hidden=true;host.querySelector('[data-rh-selected-hint]').focus({preventScroll:true});return;}
      });
      host.querySelector('.rh-source').addEventListener('toggle',event=>{saved.openCode=event.currentTarget.open;if(saved.openCode)host._restoreSelectedSource?.();});
      const requestedLine=Number(host.dataset.helpLine);if(host.dataset.helpPath===c.source.path&&Number.isInteger(requestedLine)&&requestedLine>=c.source.start&&requestedLine<=c.source.end)initialFocus.push({id,line:requestedLine,target:host});
      if(Number.isInteger(saved.sourceLine))selectSourceLine(saved.sourceLine,false);else if(Number.isInteger(saved.line))showLine(saved.line);
      if(saved.term)showTerm(saved.term.id,saved.term.code);
      host.querySelectorAll('[data-rh-basics],[data-rh-trace]').forEach(input=>input.addEventListener('change',()=>{
        input.dataset.manual='true';saved[input.hasAttribute('data-rh-basics')?'basics':'trace']=input.checked;host.querySelectorAll(input.hasAttribute('data-rh-basics')?'.rh-basics':'.rh-inline-comment').forEach(node=>node.hidden=!input.checked);updateNavigation();host._restoreSelectedSource();
      }));
      for(const [key,selector,region] of [['basics','[data-rh-basics]','.rh-basics'],['trace','[data-rh-trace]','.rh-inline-comment']])if(typeof saved[key]==='boolean'){const input=host.querySelector(selector);input.checked=saved[key];input.dataset.manual='true';host.querySelectorAll(region).forEach(node=>node.hidden=!saved[key]);}
    }
    scope.querySelectorAll('[data-reading-group]').forEach(group=>{if(group.dataset.flowBound)return;group.dataset.flowBound='true';
      group.querySelector(':scope > summary')?.addEventListener('click',()=>{resetReadingTrail(group.closest('.learn-core-code'));});
      group.addEventListener('toggle',()=>{if(group.open)selectFlowGroup(group.closest('.learn-core-code'),group);});
    });
    initializeReadingLayouts(scope);
    scheduleLayoutSync();
    applyPreferences();
    for(const request of initialFocus){const c=context(request.id,data()?.commit);if(!c||request.line&&(request.line<c.source.start||request.line>c.source.end))continue;const parent=request.target.closest('.learn-core-code,[data-reading-navigation-scope]')||request.target;const state=layoutState(parent)?.state,token=request.id+':'+(request.line||'');if(state?.entryRequest===token)continue;if(state)state.entryRequest=token;resetReadingTrail(parent);focusContext(request.id,request.line,parent);parent.dataset.readingInitialFocusApplied=request.id;}
  }
  globalThis.ReadingHelp={context,forSource,render,codeHtml,termHtml,lessonBridge,journeyBridge,operationBridge,operationReadings,fileRoleBridge,componentBridge,areaBridge,mount,applyPreferences,callRoutes,topicContext,routeBridge,contextBridge,focusContext};
  if(typeof document!=='undefined'){
    document.addEventListener('click',event=>{
      const mode=event.target.closest('[data-reading-layout-mode]');if(mode){const host=mode.closest('[data-reading-help]');setReadingMode(readingScope(host),mode.dataset.readingLayoutMode,host.dataset.readingHelp);alignReadingTarget(host);return;}
      const neighbor=event.target.closest('[data-reading-previous],[data-reading-next]');if(neighbor){const host=neighbor.closest('[data-reading-help]');resetReadingTrail(readingScope(host));if(neighbor.dataset.readingDestinationContext)focusContext(neighbor.dataset.readingDestinationContext,undefined,readingScope(host));return;}
      const landmark=event.target.closest('[data-reading-landmark]');
      if(landmark){const scope=landmark.closest('.learn-core-code');if(!scope)return;resetReadingTrail(scope);scope.querySelectorAll('[data-reading-landmark][aria-current]').forEach(b=>b.removeAttribute('aria-current'));landmark.setAttribute('aria-current','true');focusContext(landmark.dataset.readingLandmark,Number(landmark.dataset.readingTargetLine)||undefined,scope);return;}
      const phase=event.target.closest('[data-reading-phase]');
      if(phase){
        const scope=phase.closest('.learn-core-code'),group=scope.querySelector(`[data-reading-group="${phase.dataset.readingPhase}"]`);if(!group)return;
        resetReadingTrail(scope);selectFlowGroup(scope,group);
        const target=group.querySelector('[data-reading-stage]');if(target)focusContext(target.dataset.readingStage,undefined,scope);return;
      }
      const reference=event.target.closest('[data-reading-ref]');
      if(reference){
        reference.closest('dialog')?.close();
        const id=reference.dataset.readingRef,target=[...document.querySelectorAll('[data-reading-stage]')].find(stage=>stage.dataset.readingStage===id);
        if(!target)return;
        const scope=target.closest('.learn-core-code');if(scope){scope._readingTrail=[];scope.querySelectorAll('[data-reading-back]').forEach(button=>button.hidden=true);const picker=scope.querySelector('[data-reading-destination]');if(picker)picker.value=id;}
        focusContext(id,Number(reference.dataset.readingTargetLine)||undefined,target);return;
      }
      const pickerJump=event.target.closest('[data-reading-select-jump]');
      const jump=pickerJump||event.target.closest('[data-reading-jump],[data-reading-back]');if(!jump)return;
      const host=jump.closest('[data-reading-help]'),scope=jump.closest('.learn-core-code,[data-reading-navigation-scope]')||host?.parentElement;if(!scope)return;
      scope.dataset.readingNavigationScope='true';
      const trail=scope._readingTrail||(scope._readingTrail=[]);let destination;
      if(pickerJump){trail.length=0;destination={context:scope.querySelector('[data-reading-destination]').value};}
      else if(jump.hasAttribute('data-reading-back'))destination=trail.pop();
      else{
        const origin=jump.closest('[data-reading-stage]'),id=origin?.dataset.readingStage||host?.dataset.readingHelp;
        if(id)trail.push({context:id,line:Number(jump.closest('[data-code-line]')?.dataset.codeLine)||undefined});
        destination={context:jump.dataset.readingJump,line:Number(jump.dataset.readingTargetLine)||undefined};
      }
      if(!destination)return;
      let target=[...scope.querySelectorAll('[data-reading-stage]')].find(x=>x.dataset.readingStage===destination.context)||[...scope.querySelectorAll('[data-reading-help]')].find(x=>x.dataset.readingHelp===destination.context);
      if(!target&&context(destination.context,data().commit)){
        const c=data().contexts[destination.context],stage=document.createElement('section');stage.className='learn-reading-stage rh-followed-source';stage.dataset.readingStage=destination.context;
        stage.innerHTML=`<h3>${esc(c.title)}</h3><p>${jump.dataset.readingKind==='related-source'?'読解の補足として開いた関連する原文です。元の原文へ戻れます。':jump.dataset.readingKind==='macro'?'実線の下線から開いたマクロの定義です。展開元のコードへ戻れます。':'実線の下線から開いた呼び出し先です。元の呼び出し行へ戻れます。'}</p><div data-reading-help="${esc(destination.context)}" data-help-commit="${esc(data().commit)}" data-help-rust-topic="${esc(host?.dataset.helpRustTopic||'')}"></div>`;scope.append(stage);mount(stage);target=stage;
      }
      if(!target)return;
      const picker=scope.querySelector('[data-reading-destination]');if(picker&&[...picker.options].some(o=>o.value===destination.context))picker.value=destination.context;
      scope.querySelectorAll('[data-reading-back]').forEach(button=>button.hidden=!trail.length);
      focusContext(destination.context,destination.line,scope);
    });
    document.addEventListener('change',event=>{if(event.target.matches('[data-reading-source-choice]')){const host=event.target.closest('[data-reading-help]');resetReadingTrail(readingScope(host));focusContext(event.target.value,undefined,readingScope(host));return;}if(event.target.matches('[data-reading-destination]'))event.target.closest('.learn-core-code')?.querySelector('[data-reading-select-jump]')?.click();});
    globalThis.addEventListener?.('pageshow',event=>{if(event.persisted){for(const scope of new Set([...document.querySelectorAll('[data-reading-help]')].map(readingScope)))if(layoutState(scope)?.state.interacted)scope._layoutRestorePending=true;scheduleLayoutSync();}});
    document.dispatchEvent(new Event('reading-help-ready'));
    mount();document.addEventListener('reading-context-change',()=>mount());document.addEventListener('reading-preferences-change',applyPreferences);
  }
})();
