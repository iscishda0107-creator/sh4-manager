const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

const site=path.join(__dirname,'../site');

test('all downloadable license notices are reachable from the distributed guide',()=>{
 const about=fs.readFileSync(path.join(site,'about.html'),'utf8');
 const links=[...about.matchAll(/href="((?:licenses\/|rapidai-model-license)[^"]+)"/g)].map(match=>match[1]);
 const stored=fs.readdirSync(path.join(site,'licenses')).map(file=>'licenses/'+file);
 assert.deepEqual(links.sort(),[...stored,'rapidai-model-license.txt'].sort());
 for(const link of links)assert.ok(fs.readFileSync(path.join(site,link),'utf8').length>500,link);
 assert.match(fs.readFileSync(path.join(site,'app.js'),'utf8'),/guide.href='about\.html'/);
 for(const page of ['index.html','import.html','about.html']){
  assert.match(fs.readFileSync(path.join(site,page),'utf8'),/src="navigation\.js\?v=\d+"/);
 }
});
