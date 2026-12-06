import {createRequire} from 'node:module';const require=createRequire(import.meta.url);const {chromium}=require('playwright');
const [mod,fn,base,code='first']=process.argv.slice(2);const m=await import(mod);
const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1190,height:1169}});const page=await ctx.newPage();
await page.addInitScript(code=>{localStorage.setItem('reading-studio-learning-v1',JSON.stringify({preferences:{chain:'new',code},read:[]}));},code);
const tab={playwright:page,url:async()=>page.url(),goto:async u=>{await page.goto(u);await page.waitForSelector('[data-reading-help] .rh-code');}};
try{console.log(JSON.stringify(await m[fn](tab,base)));}catch(e){console.log('FAIL',e.message);process.exitCode=1;}await b.close();
