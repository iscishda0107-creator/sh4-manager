/* Watchdog and bounded session cache. No external image transmission. */
(function(root){
'use strict';
const clone=x=>JSON.parse(JSON.stringify(x));
class Timeout extends Error{constructor(label){super(label+' time limit');this.name='Timeout';}}
function bounded(p,ms,label,signal){return new Promise((resolve,reject)=>{let done=false;const finish=(fn,v)=>{if(done)return;done=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);fn(v);};const abort=()=>finish(reject,new Error('中止しました'));const timer=setTimeout(()=>finish(reject,new Timeout(label)),ms);if(signal?.aborted)abort();else signal?.addEventListener('abort',abort,{once:true});Promise.resolve(p).then(v=>finish(resolve,v),e=>finish(reject,e));});}
class Controller{
 constructor(factory,{onReset=()=>{},onAttempt=()=>{},fastMs=45000,precisionMs=60000,initMs=45000}={}){Object.assign(this,{factory,onReset,onAttempt,fastMs,precisionMs,initMs});this.worker=null;this.signal=new AbortController();this.initTotal=0;}
 get aborted(){return this.signal.signal.aborted;}
 takeInitMs(){let n=this.initTotal;this.initTotal=0;return n;}
 dispose(w){if(w)try{Promise.resolve(w.terminate()).catch(()=>{});}catch{}}
 reset(){let w=this.worker;this.worker=null;this.dispose(w);this.onReset();}
 abort(){this.signal.abort();let w=this.worker;this.worker=null;this.dispose(w);}
 async ensure(){if(this.aborted)throw Error('中止しました');if(this.worker)return this.worker;let start=performance.now(),p=Promise.resolve().then(this.factory);try{this.worker=await bounded(p,this.initMs,'初期化',this.signal.signal);return this.worker;}catch(e){p.then(w=>this.dispose(w),()=>{});throw e;}finally{this.initTotal+=performance.now()-start;}}
 async recognize(c,params,output,mode,onCall=()=>{},visibility=()=>null){const limits=mode==='precision'?[this.precisionMs]:[this.fastMs];let last;for(let i=0;i<limits.length;i++){if(this.aborted)throw Error('中止しました');let initStart=performance.now(),w=await this.ensure(),initMs=Math.round(performance.now()-initStart),start=performance.now(),recognizeStart=null,paramsMs=0,timeout=false,vis=visibility(),err=null;try{onCall();const deadline=start+limits[i];await bounded(Promise.resolve().then(()=>w.setParameters(params)),Math.max(1,deadline-performance.now()),'設定',this.signal.signal);paramsMs=performance.now()-start;recognizeStart=performance.now();let r=await bounded(Promise.resolve().then(()=>w.recognize(c,{},output)),Math.max(1,deadline-performance.now()),'OCR',this.signal.signal);return {data:r.data,timedOut:false};}catch(e){last=e;timeout=e instanceof Timeout;err=e.message;if(this.aborted)throw e;this.reset();if(!timeout)throw e;}finally{const now=performance.now();this.onAttempt({attempt:i+1,initMs,psm:params.tessedit_pageseg_mode,width:c.width,height:c.height,paramsMs:Math.round(recognizeStart===null?now-start:paramsMs),recognizeMs:recognizeStart===null?0:Math.round(now-recognizeStart),totalMs:Math.round(now-start),timeout,error:err,visibilityStart:vis});}}return {data:{text:'',tsv:''},timedOut:true,error:last?.message};}
}
class Cache{
 constructor(max=32,maxBytes=24*1024*1024){this.max=max;this.maxBytes=maxBytes;this.items=[];this.total=0;}
 get(bytes,type,mode){let i=this.items.findIndex(a=>a.type===type&&a.mode===mode&&a.bytes.length===bytes.length&&a.bytes.every((v,j)=>v===bytes[j]));if(i<0)return null;let a=this.items.splice(i,1)[0];this.items.push(a);return clone(a.data);}
 put(bytes,type,mode,data){if(bytes.length>this.maxBytes)return;let old=this.get(bytes,type,mode);if(old){let a=this.items.pop();this.total-=a.bytes.length;}let c=clone(data);delete c.url;this.items.push({bytes:bytes.slice(),type,mode,data:c});this.total+=bytes.length;while(this.items.length>this.max||this.total>this.maxBytes){this.total-=this.items.shift().bytes.length;}}
}
const api={Controller,Cache,Timeout};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.SH4Speed=api;
})(typeof globalThis!=='undefined'?globalThis:this);
