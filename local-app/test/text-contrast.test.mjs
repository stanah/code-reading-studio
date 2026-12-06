import{test}from'node:test';import assert from'node:assert/strict';import fs from'node:fs';import path from'node:path';import{createRequire}from'node:module';import{fileURLToPath}from'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..'),require=createRequire(import.meta.url);
const contrast=require(root+'/scripts/text-contrast.cjs');
const known=JSON.parse(fs.readFileSync(root+'/local-app/test/known-low-contrast.json','utf8'));
const show=list=>list.map(x=>`${x.selector}${x.context?' '+x.context:''} ${x.color} on ${x.background} = ${x.ratio}:1 (${x.pages.join(', ')})`).join('\n');

test('colour model matches the WCAG reference values',()=>{
 assert.equal(Math.round(contrast.contrastRatio([0,0,0],[255,255,255])*100)/100,21);
 assert.equal(contrast.contrastRatio([36,125,104],[36,125,104]),1);
 assert.deepEqual(contrast.parseColor('var(--g)',{'--g':'#247d68'}),[36,125,104]);
 assert.deepEqual(contrast.parseColor('#fff'),[255,255,255]);
 assert.equal(contrast.parseColor('rgba(0,0,0,.4)'),'transparent');
 assert.equal(contrast.parseColor('linear-gradient(#fff,#000)'),null);
});

test('no served page gives a class text and background colours below 3:1, other than recorded pre-existing ones',()=>{
 assert.equal(known.minimumRatio,contrast.MINIMUM_RATIO);
 assert.deepEqual(contrast.servedPages(root),['dist/index.html']);
 const result=contrast.checkStaticContrast(root,{known:known.static});
 assert.ok(contrast.staticClassPairs(root,'dist/index.html').length>=5,'the page stylesheet is read');
 assert.equal(result.failures.length,0,'new low-contrast text:\n'+show(result.failures));
 assert.equal(result.stale.length,0,'recorded problems that no longer occur must be removed from the record:\n'+show(result.stale.map(x=>({...x,pages:x.pages||[]}))));
});

test('a later rule that reuses a class name for another component is caught before a browser is involved',()=>{
 // Regression: the old reading order reused the white-on-green button class `.learn-primary` for a panel
 // and its later rule replaced the button background with an off-white colour. Same mutation on the new button.
 const result=contrast.checkStaticContrast(root,{known:known.static,extraCss:'.cp-btn-main{margin:14px 0;background:#fbfcf9}'});
 assert.deepEqual(result.failures.map(x=>[x.selector,x.ratio]),[['.cp-btn-main',1.03]]);
 assert.deepEqual(result.failures[0].pages,['dist/index.html']);
});

test('the navigation buttons keep readable text',()=>{
 const pairs=contrast.staticClassPairs(root,'dist/index.html').filter(p=>/^\.cp-btn(-main)?(:|$)/.test(p.selector)&&!/:disabled/.test(p.selector));
 assert.ok(pairs.length>=2);
 for(const pair of pairs)assert.ok(pair.ratio>=4.5,`${pair.selector} ${pair.color} on ${pair.background} = ${pair.ratio}:1`);
});
