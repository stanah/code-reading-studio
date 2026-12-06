import{test,after}from'node:test';import assert from'node:assert/strict';import http from'node:http';
import{createServer,builtCommit}from'../server.mjs';
const {server,commit}=await createServer({port:0});
after(()=>server.close());
const port=server.address().port;
const get=(p,{method='GET',host=`127.0.0.1:${port}`}={})=>new Promise((ok,no)=>{const r=http.request({host:'127.0.0.1',port,path:p,method,headers:{host}},res=>{let b='';res.on('data',c=>b+=c);res.on('end',()=>ok({status:res.statusCode,headers:res.headers,body:b}));});r.on('error',no);r.end();});

test('serves the built page with a strict content policy',async()=>{
 assert.equal(commit,await builtCommit());
 const r=await get('/');
 assert.equal(r.status,200);assert.match(r.headers['content-type'],/text\/html/);
 assert.match(r.headers['content-security-policy'],/script-src 'self'/);
 assert.match(r.body,/path-data\.js\?v=[0-9a-f]{12}/);
 assert.equal((await get('/path-data.js')).status,200);
 assert.equal((await get('/reth-LICENSE-MIT.txt')).status,200);
});

test('rejects other hosts, methods, paths outside dist and unknown types',async()=>{
 assert.equal((await get('/',{host:'evil.example'})).status,403);
 assert.equal((await get('/',{method:'POST'})).status,405);
 assert.equal((await get('/../reading-target.json')).status,404);
 assert.equal((await get('/%2e%2e/local-app/server.mjs')).status,404);
 assert.equal((await get('/missing.html')).status,404);
 assert.equal((await get('/api/index')).status,404);
});
