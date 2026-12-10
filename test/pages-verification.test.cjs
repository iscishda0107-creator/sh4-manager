const test=require('node:test');
const assert=require('node:assert/strict');
const http=require('node:http');

test('Pages verification requires both the exact revision and the assets to be available', async t=>{
 const {verifyDeployment}=await import('../scripts/verify-pages.mjs');
 const revision='a'.repeat(40);
 let servedRevision='b'.repeat(40), indexAvailable=false, samplePresent=true;
 const server=http.createServer((request,response)=>{
  const path=new URL(request.url,'http://localhost').pathname;
  if(path==='/revision.txt')return response.end(servedRevision);
  if(path==='/index.html'&&!indexAvailable)return response.writeHead(404).end();
  if(path==='/'||path==='/index.html'||path==='/import.html')
   return response.end('<title>SH4</title><script src="release.js?v=v1.0.0"></script>');
  if(path==='/about.html')return response.end('<script src="release.js?v=v1.0.0"></script>');
  if(path==='/sw.js')return response.end('importScripts("release.js?v=v1.0.0"); addEventListener();');
  if(path==='/release.js')return response.end('const metadata={"channel":"production","version":"1.0.0"};');
  if(path==='/sample-horses.js')return response.writeHead(samplePresent?200:404).end();
  if(path==='/models/versions.json')return response.end(JSON.stringify({
   'PP-OCRv6_medium_det.tar':'d-'+revision+'0'.repeat(24),
   'PP-OCRv6_medium_rec.tar':'e-'+revision+'0'.repeat(24),
  }));
  response.writeHead(200,{'content-length':'2000000',
   'content-type':path.endsWith('.wasm')?'application/wasm':'application/octet-stream'}).end();
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>server.close());
 const params={base:new URL('http://127.0.0.1:'+server.address().port+'/'),
  revision,channel:'production',version:'1.0.0',nonce:'test'};
 await assert.rejects(verifyDeployment(params),/revision.txt reports b+/);
 servedRevision=revision;
 await assert.rejects(verifyDeployment(params),/index.html returned HTTP 404/);
 indexAvailable=true;
 await assert.rejects(verifyDeployment(params),/sample data/);
 samplePresent=false;
 assert.ok(await verifyDeployment(params)>=5);
});
