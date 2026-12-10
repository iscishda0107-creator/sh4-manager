import { pathToFileURL } from 'node:url';
import { setTimeout as wait } from 'node:timers/promises';

const models=['PP-OCRv6_medium_det.tar','PP-OCRv6_medium_rec.tar'];
const runtime=['vendor/profiled-worker.mjs','vendor/ort-wasm-simd-threaded.jsep.mjs',
 'vendor/ort-wasm-simd-threaded.jsep.wasm'];
const wasm=runtime.at(-1);

function localAssets(html,base){
 const paths=new Set();
 for(const [,link] of html.matchAll(/(?:src|href)=["']([^"']+)["']/g)){
  const url=new URL(link,base);
  if(url.origin!==base.origin||!url.pathname.startsWith(base.pathname))continue;
  if(/\.(?:css|svg|js|webmanifest|txt)$/.test(url.pathname))paths.add(url.href);
 }
 return paths;
}

export async function verifyDeployment({base,revision,channel,version,nonce}){
 const request=async (path,method='GET')=>{
  const url=new URL(path,base);
  url.searchParams.set('commit',revision);
  url.searchParams.set('check',nonce);
  const response=await fetch(url,{method,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000),
   headers:{'Cache-Control':'no-cache'}});
  if(response.status!==200){
   await response.body?.cancel();
   throw Error(path+' returned HTTP '+response.status);
  }
  return response;
 };
 const get=async path=>(await request(path)).text();
 const published=(await get('revision.txt')).trim();
 if(published!==revision)throw Error(`revision.txt reports ${published||'an empty revision'}`);
 const [root,index,importPage,worker,manifest]=await Promise.all(
  ['', 'index.html','import.html','sw.js','models/versions.json'].map(get));
 if(root!==index||!/<title>SH4/.test(index)||!/<title>SH4/.test(importPage))
  throw Error('The root, index and import pages do not match the release.');
 if(!worker.includes('addEventListener'))throw Error('The Service Worker JavaScript is missing.');
 const assets=new Set([...runtime,...models.map(name=>'models/'+name)]);
 if(channel!=='legacy'){
  const guide=await get('about.html');
  const releasePath=index.match(/src="(release\.js\?[^"]+)"/)?.[1];
  if(!releasePath||![importPage,guide,worker].every(page=>page.includes(releasePath)))
   throw Error('The pages and Service Worker reference different release metadata.');
  const source=await get(releasePath);
  const metadata=JSON.parse(source.match(/const metadata=(\{[^\n]+\});/)?.[1]??'null');
  if(metadata?.channel!==channel||metadata.version!==version)
   throw Error(`Expected ${channel} ${version} at ${releasePath}.`);
  if(channel==='production'&&(index.includes('sample-horses.js')||
    (await fetch(new URL(`sample-horses.js?check=${nonce}`,base),{method:'HEAD',
     cache:'no-store',signal:AbortSignal.timeout(15000)})).status!==404))
   throw Error('Development sample data is exposed by the production build.');
  for(const page of [index,importPage,guide]){
   for(const path of localAssets(page,base))assets.add(path);
  }
 }
 const versions=JSON.parse(manifest);
 for(const name of models){
  if(!/^[a-f0-9]+-[a-f0-9]{64}$/.test(versions[name]??''))
   throw Error('Missing model revision for '+name);
 }
 await Promise.all([...assets].map(async asset=>{
  const response=await request(asset,'HEAD');
  const type=response.headers.get('content-type')??'';
  if(type.includes('text/html')||new URL(asset,base).pathname.endsWith(wasm)&&!type.includes('application/wasm'))
   throw Error(asset+' returned the wrong content type: '+type);
  if((asset===wasm||asset.endsWith('.tar'))&&Number(response.headers.get('content-length'))<1_000_000)
   throw Error(asset+' is unexpectedly small.');
 }));
 return assets.size;
}

async function main(){
 const [address,revision,channel,version]=process.argv.slice(2);
 if(!address||! /^[a-f0-9]{40}$/.test(revision??'')||
    !['development','production','legacy'].includes(channel)||channel!=='legacy'&&!version)
  throw Error('Usage: verify-pages.mjs <site URL> <source SHA> <development|production|legacy> [version]');
 const base=new URL(address.endsWith('/')?address:address+'/');
 const nonce=`${process.env.GITHUB_RUN_ID??'local'}-${process.env.GITHUB_RUN_ATTEMPT??'1'}-${Date.now()}`;
 const deadline=Date.now()+150_000;
 for(let attempt=1;;attempt++){
  try{
   const count=await verifyDeployment({base,revision,channel,version,nonce:nonce+'-'+attempt});
   console.log(`Verified ${channel} ${version??'rollback'} at ${base.href}, source ${revision}, ${count} linked assets.`);
   return;
  }catch(error){
   console.warn(`Pages check ${attempt} at ${base.href}: ${error.message}`);
   if(Date.now()>=deadline)throw error;
   await wait(5000);
  }
 }
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 main().catch(error=>{console.error(error.message);process.exitCode=1;});
}
