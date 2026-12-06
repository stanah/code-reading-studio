// Real UI regression: a primary-order landmark far below the lesson's sticky phase bar
// must show its pinned row and adjacent comments inside the code pane and the viewport.
export async function checkPrimaryOrderNavigation(tab,base){
 const assert=(ok,message)=>{if(!ok)throw Error(message);};
 await tab.goto(base+'/#lesson=send');
 const landmark='[data-reading-primary="send"] [data-reading-landmark="area:send-stateful"][data-reading-target-line="671"][data-landmark-role]';
 const host='[data-reading-stage="area:send-stateful"]';
 const url=await tab.url();
 const original=await tab.playwright.locator(host+' .rh-code-line code').allTextContents({});
 await tab.playwright.locator(landmark).click();
 assert(await tab.playwright.locator(host+' [data-rh-source-line="671"]').getAttribute('aria-pressed')==='true','目印の行を選択すること');
 assert(await tab.playwright.locator(landmark).getAttribute('aria-current')==='true','押した目印を現在地として示すこと');
 const fit=await tab.playwright.evaluate(selector=>{
  const h=document.querySelector(selector),pre=h.querySelector('.rh-code'),p=pre.getBoundingClientRect();
  const top=Math.max(0,p.top+pre.clientTop),bottom=Math.min(innerHeight,p.top+pre.clientTop+pre.clientHeight);
  const parts=[h.querySelector('[data-code-line="671"]'),...h.querySelectorAll('[data-comment-for="671"]')].filter(e=>!e.hidden&&e.getClientRects().length);
  return parts.length&&parts.every(e=>{const r=e.getBoundingClientRect();return r.top>=top-1&&r.bottom<=bottom+1;});
 },host);
 assert(fit,'原文の行と隣の補助コメントがコード欄と画面の中に見えること');
 assert(await tab.url()===url,'同じページを保つこと');
 assert(JSON.stringify(await tab.playwright.locator(host+' .rh-code-line code').allTextContents({}))===JSON.stringify(original),'原文を変えないこと');
 return {result:'PASS',landmarkRow:true,visibleWithComments:true,samePage:true};
}

// Real UI regression: clicking a row that is only partly visible at the viewport edge
// must leave that row and its adjacent comments fully visible, without changing the source.
export async function checkClickedRowStaysVisible(tab,url){
 const assert=(ok,message)=>{if(!ok)throw Error(message);};
 await tab.goto(url);
 const id=await tab.playwright.evaluate(()=>[...document.querySelectorAll('[data-reading-help]')].find(h=>h.querySelector('.rh-source[open] .rh-code')&&h.getClientRects().length)?.dataset.readingHelp);
 assert(id,'開いた原文があること');
 const host=`[data-reading-help="${id}"]`;
 const line=await tab.playwright.evaluate(selector=>Number(document.querySelector(selector+' [data-comment-for]')?.dataset.commentFor),host);
 const original=await tab.playwright.locator(host+' .rh-code-line code').allTextContents({});
 await tab.playwright.locator(`${host} [data-rh-source-line="${line}"]`).first().click();
 assert(await tab.playwright.locator(`${host} [data-rh-source-line="${line}"]`).first().getAttribute('aria-pressed')==='true','押した行を選択すること');
 const fit=await tab.playwright.evaluate(([selector,line])=>{
  const h=document.querySelector(selector),pre=h.querySelector('.rh-code'),p=pre.getBoundingClientRect();
  const top=Math.max(0,p.top+pre.clientTop),bottom=Math.min(innerHeight,p.top+pre.clientTop+pre.clientHeight);
  return [h.querySelector(`[data-code-line="${line}"]`),...h.querySelectorAll(`[data-comment-for="${line}"]`)].filter(e=>!e.hidden&&e.getClientRects().length).every(e=>{const r=e.getBoundingClientRect();return r.top>=top-1&&r.bottom<=bottom+1;});
 },[host,line]);
 assert(fit,'押した行と隣の補助コメントが、コード欄と画面の中に見えること');
 assert(JSON.stringify(await tab.playwright.locator(host+' .rh-code-line code').allTextContents({}))===JSON.stringify(original),'原文を変えないこと');
 return {result:'PASS',selected:true,visibleWithComments:true};
}
