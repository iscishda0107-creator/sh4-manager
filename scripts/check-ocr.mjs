import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const names = new Set(['list','detail','titles','apt','hallStats','hallApt','crown','other']);
const counts = () => ({ exact:0, review:0, missing:0, different:0 });
const screenCounts = () => ({ exact:0, different:0, missing:0 });
const rowCounts = () => ({ exact:0, short:0, extra:0, missing:0, missingRows:0, extraRows:0 });
const validIndex = n => Number.isSafeInteger(n)&&n>0;
const number = n => Number.isFinite(n)&&n>=0?n:null;
const type = s => names.has(s)?s:'other';
const size = (width,height) => validIndex(width)&&validIndex(height)?{width,height}:null;
const compact = s => s.normalize('NFKC').replace(/[^\S\n]+/gu,'').trim();
const platforms = new Set(['android','iphone','desktop','unknown']);
const engines = new Set(['medium','tesseract']);
const modes = new Set(['fast','precision']);
const providers = new Set(['webgpu','wasm']);
const critical = new Set(['馬名','状態','獲得賞金','脚質']);
const raceSummary = new Set(['出走回数','勝利数','勝率','連対率']);
const derivedRaceNote='詳細戦績から補完（画像の総合値は未認識・要確認）：';
const reviewSuffix=/\[(?:要確認|(?:位置)?候補・要確認|位置と不一致・要確認)\]$|\((?:要確認|候補・要確認)\)$/;

function imageProviders(image) {
  const profiles=Array.isArray(image?.profile?.paddle)?image.profile.paddle:[];
  const detection=new Set(),recognition=new Set();
  let direct=0;
  for(const profile of profiles){
    const runtime=profile?.runtime;
    if(providers.has(runtime?.detProvider))detection.add(runtime.detProvider);
    if(providers.has(runtime?.recProvider))recognition.add(runtime.recProvider);
    if(runtime?.directRecognition===true)direct++;
  }
  const label=(values,unknown)=>values.size>1?'mixed':values.values().next().value??unknown;
  return {
    detectionProvider:label(detection,direct>0&&direct===profiles.length?'none':'unknown'),
    recognitionProvider:label(recognition,'unknown'),
  };
}

function cacheUse(initializations,key,cacheSource) {
  if(!initializations.length)return 'unknown';
  const sources=new Set();
  for(const initialization of initializations){
    const assets=initialization?.[key];
    if(!Array.isArray(assets)||!assets.length)return 'unknown';
    for(const asset of assets){
      if(asset?.source===cacheSource)sources.add('cache-storage');
      else if(asset?.source==='fetch')sources.add('fetch');
      else return 'unknown';
    }
  }
  return sources.size>1?'mixed':sources.values().next().value;
}

function workerConditions(timing,seconds) {
  const initializations=Array.isArray(timing?.initializations)?timing.initializations:[];
  let worker='unknown';
  if(initializations.length||seconds>0)worker='initialized';
  else if(timing?.ocrCalls===0)worker='no-ocr';
  else if(timing?.workerReused===true)worker='reused';
  return {worker,mode:modes.has(timing?.mode)?timing.mode:'unknown',models:cacheUse(initializations,'modelCache','model-cache'),
    wasm:cacheUse(initializations,'runtimeCache','runtime-cache')};
}

function fieldAt(entry,path) {
  return path.reduce((value,key) => {
    // Multiline OCR fields can be checked one line at a time.
    if(typeof value==='string'&&Number.isInteger(key))return value.split('\n')[key];
    return value!=null&&typeof value==='object'&&Object.hasOwn(value,key)?value[key]:undefined;
  },entry);
}

function requiresReview(image,entry,field) {
  const total=raceSummary.has(field);
  if((field!=='馬名'&&field!=='獲得賞金'&&!total)||!Array.isArray(image?.notes))return false;
  const prefix=field==='馬名'&&image.type==='list'?`一覧${entry} 馬名：`:`${field}：`;
  return image.notes.some(note=>{
    if(typeof note!=='string'||!note.includes('要確認'))return false;
    if(total)return note.startsWith(derivedRaceNote)&&note.slice(derivedRaceNote.length).split('、').includes(field);
    return note.startsWith(prefix);
  });
}

function compare(expected,actual,review) {
  if(typeof actual!=='string')return 'missing';
  const text=compact(actual), reference=compact(expected);
  if(text===reference)return review?'review':'exact';
  if(text===''||text==='未認識(要確認)'||text==='[未認識・要確認]')return 'missing';
  const raw=text.replace(reviewSuffix,'');
  return raw!==text&&raw===reference?'review':'different';
}

function countImage(screens,rows,{type,expectedType,observedEntryCount,expectedEntryCount}) {
  screens[type===expectedType?'exact':type===null?'missing':'different']++;
  if(expectedEntryCount===null)return;
  const delta=(observedEntryCount??0)-expectedEntryCount;
  rows[observedEntryCount===null?'missing':delta<0?'short':delta>0?'extra':'exact']++;
  if(delta<0)rows.missingRows-=delta;
  else rows.extraRows+=delta;
}

export function checkOcr(diagnostic,reference) {
  if(diagnostic?.version!=='sh4-import-medium-v01'||!Array.isArray(diagnostic.results)){
    throw Error('対応するOCR診断JSONではありません。');
  }
  if(reference!==undefined&&!Array.isArray(reference?.images))throw Error('照合JSONにimages配列が必要です。');
  const expectedImages=new Map();
  for(const image of reference?.images??[]){
    if(!validIndex(image?.index)||!names.has(image.type)||!Array.isArray(image.checks)||expectedImages.has(image.index)){
      throw Error('照合対象の番号、画面種別、項目を確認してください。');
    }
    if(Object.hasOwn(image,'entryCount')&&!(Number.isSafeInteger(image.entryCount)&&image.entryCount>=0)){
      throw Error(`画像${image.index}の照合件数が不正です。`);
    }
    expectedImages.set(image.index,image);
  }
  const totals=counts(), byType={};
  const screens=screenCounts(),entryCounts=rowCounts();
  const results=[];
  const indexes=[...new Set([...diagnostic.results.keys()].map(i=>i+1).concat([...expectedImages.keys()]))].sort((a,b)=>a-b);
  for(const index of indexes){
    const image=diagnostic.results[index-1];
    const expected=expectedImages.get(index);
    const original=Array.isArray(image?.ocrEntries);
    const entries=original?image.ocrEntries:image?.entries;
    const observedType=image?type(image.type):null;
    const observedEntryCount=Array.isArray(entries)?entries.length:null;
    const expectedEntryCount=expected?.entryCount??null;
    const score=counts(), comparisons=[];
    const seen=new Set();
    for(const check of expected?.checks??[]){
      const {entry=1,path,expected:value}=check??{};
      if(!validIndex(entry)||!Array.isArray(path)||!path.length||typeof value!=='string'||
         (expectedEntryCount!==null&&entry>expectedEntryCount)||
         path.some(key=>typeof key!=='string'&&!(Number.isSafeInteger(key)&&key>=0))){
        throw Error(`画像${index}の照合項目が不正です。`);
      }
      const identity=JSON.stringify([entry,path]);
      if(seen.has(identity))throw Error(`画像${index}に同じ照合項目があります。`);
      seen.add(identity);
      const status=compare(value,fieldAt(entries?.[entry-1],path),requiresReview(image,entry,path[0]));
      score[status]++;
      totals[status]++;
      comparisons.push({entry,path,status});
    }
    const category=expected?.type??type(image?.type);
    byType[category]??=counts();
    for(const [key,value] of Object.entries(score))byType[category][key]+=value;
    const result={
      index,type:observedType,expectedType:expected?.type??null,observedEntryCount,expectedEntryCount,
      originalSize:size(image?.diagnostics?.sourceWidth,image?.diagnostics?.sourceHeight),
      normalizedSize:size(image?.diagnostics?.width,image?.diagnostics?.height),
      seconds:number(image?.elapsedSeconds),ocrCalls:number(image?.ocrCalls),
      ...imageProviders(image),
      source:image?(original?'ocr':'legacy'):null,score,comparisons,
    };
    if(expected)countImage(screens,entryCounts,result);
    results.push(result);
  }
  return {
    pipeline:typeof diagnostic.pipeline==='string'&&/^v\d+$/.test(diagnostic.pipeline)?diagnostic.pipeline:null,
    imageCount:diagnostic.results.length,
    initialSeconds:number(diagnostic.timing?.initializationSeconds),
    elapsedSeconds:number(diagnostic.timing?.elapsedSeconds),
    totals,byType,screens,entryCounts,results,
  };
}

function distribution(values) {
  values.sort((a,b)=>a-b);
  const {length}=values;
  if(!length)return {count:0,min:null,median:null,p95:null,max:null};
  const middle=Math.floor(length/2);
  const median=length%2?values[middle]:(values[middle-1]+values[middle])/2;
  return {count:length,min:values[0],median:+median.toFixed(3),p95:values[Math.ceil(length*.95)-1],max:values.at(-1)};
}

function coverage(observations) {
  const fields=counts(), screens=screenCounts(), rows=rowCounts();
  const sources={ocr:0,legacy:0,missing:0};
  const criticalFields={};
  for(const result of observations){
    for(const key of Object.keys(fields))fields[key]+=result.score[key];
    countImage(screens,rows,result);
    sources[result.source??'missing']++;
    for(const {path:[field],status} of result.comparisons){
      const label=raceSummary.has(field)||field==='詳細戦績'?'戦績':field;
      if(label==='戦績'||critical.has(label))(criticalFields[label]??=counts())[status]++;
    }
  }
  return {images:observations.length,fields,criticalFields,screens,rows,sources};
}

export function checkOcrBatch(runs) {
  if(!Array.isArray(runs)||!runs.length)throw Error('一括設定に1件以上の診断が必要です。');
  const groups=new Map();
  for(const {diagnostic,reference,platform='unknown',captureIds={}} of runs){
    const report=checkOcr(diagnostic,reference);
    if(!platforms.has(platform)||!captureIds||Array.isArray(captureIds)||typeof captureIds!=='object'){
      throw Error('一括設定の端末区分と画像IDを確認してください。');
    }
    const indexes=new Set(report.results.map(result=>result.index));
    const ids=new Map();
    for(const [index,id] of Object.entries(captureIds)){
      if(!/^[1-9]\d*$/.test(index)||!indexes.has(Number(index))||typeof id!=='string'||!id.trim()){
        throw Error('一括設定の画像番号と画像IDを確認してください。');
      }
      ids.set(Number(index),id.trim());
    }
    const engine=engines.has(diagnostic.engine)?diagnostic.engine:'unknown';
    const key=JSON.stringify([report.pipeline,platform,engine]);
    if(!groups.has(key))groups.set(key,{
      pipeline:report.pipeline,platform,engine,runs:0,initialization:[],elapsed:[],
      timings:new Map(),performance:new Map(),verified:new Map(),anonymous:[],duplicateReferences:0,
    });
    const group=groups.get(key);
    group.runs++;
    if(report.initialSeconds!==null)group.initialization.push(report.initialSeconds);
    if(report.elapsedSeconds!==null)group.elapsed.push(report.elapsedSeconds);
    const timing=diagnostic.timing;
    const processed=Array.isArray(timing?.resultIndices)?new Set(timing.resultIndices):null;
    if(report.initialSeconds!==null){
      const conditions=workerConditions(timing,report.initialSeconds);
      const timingKey=JSON.stringify(conditions);
      if(!group.timings.has(timingKey))group.timings.set(timingKey,{...conditions,initialization:[],singleImage:[]});
      const bucket=group.timings.get(timingKey);
      bucket.initialization.push(report.initialSeconds);
      const requested=timing?.requestedImages??(!timing?.retry?report.imageCount:null);
      const index=processed?(processed.size===1?processed.values().next().value:null):(report.imageCount===1?1:null);
      const image=Number.isSafeInteger(index)?diagnostic.results[index-1]:null;
      if(requested===1&&report.elapsedSeconds!==null&&image&&type(image.type)!=='other'&&
          image.diagnostics?.cacheHit!==true&&image.ocrCalls>0){
        bucket.singleImage.push(report.elapsedSeconds);
      }
    }
    for(const result of report.results){
      const id=ids.get(result.index);
      const image=diagnostic.results[result.index-1];
      const rawMode=image?.mode??(processed?.has(result.index)||!timing?.retry?timing?.mode:null)??image?.diagnostics?.mode;
      const mode=modes.has(rawMode)?rawMode:'unknown';
      result.mode=mode;
      if(result.expectedType!==null){
        if(!id)group.anonymous.push(result);
        else{
          const identity=JSON.stringify([mode,id]);
          const previous=group.verified.get(identity);
          if(previous&&previous.expectedType!==result.expectedType)throw Error('同じ画像IDに異なる照合画面種別があります。');
          if(previous)group.duplicateReferences++;
          group.verified.set(identity,result);
        }
      }
      if(!image||processed&&!processed.has(result.index))continue;
      const bucketKey=JSON.stringify([result.type,mode]);
      if(!group.performance.has(bucketKey))group.performance.set(bucketKey,{
        screen:result.type,mode,captures:new Set(),widths:new Set(),unknownCapture:0,reused:0,measured:[],calls:[],providers:new Map(),
      });
      const bucket=group.performance.get(bucketKey);
      if(id)bucket.captures.add(id);else bucket.unknownCapture++;
      if(result.originalSize)bucket.widths.add(result.originalSize.width);
      if(image.diagnostics?.cacheHit===true)bucket.reused++;
      else{
        if(result.seconds!==null)bucket.measured.push(result.seconds);
        if(result.ocrCalls!==null)bucket.calls.push(result.ocrCalls);
        const {detectionProvider,recognitionProvider}=result;
        const providersKey=JSON.stringify([detectionProvider,recognitionProvider]);
        if(!bucket.providers.has(providersKey))bucket.providers.set(providersKey,{detectionProvider,recognitionProvider,measured:[]});
        if(result.seconds!==null)bucket.providers.get(providersKey).measured.push(result.seconds);
      }
    }
  }
  return {runs:runs.length,groups:[...groups.values()].map(group=>({
    pipeline:group.pipeline,platform:group.platform,engine:group.engine,runs:group.runs,
    initializationSeconds:distribution(group.initialization),elapsedSeconds:distribution(group.elapsed),
    timingByCache:[...group.timings.values()].map(({worker,mode,models,wasm,initialization,singleImage})=>({
      worker,mode,models,wasm,initializationSeconds:distribution(initialization),singleImageElapsedSeconds:distribution(singleImage),
    })),
    performance:[...group.performance.values()].map(bucket=>({
      screen:bucket.screen,mode:bucket.mode,knownCaptures:bucket.captures.size,
      originalWidths:[...bucket.widths].sort((a,b)=>a-b),unknownCaptureObservations:bucket.unknownCapture,
      reused:bucket.reused,imageSeconds:distribution(bucket.measured),ocrCalls:distribution(bucket.calls),
      byProvider:[...bucket.providers.values()].map(({detectionProvider,recognitionProvider,measured})=>({
        detectionProvider,recognitionProvider,imageSeconds:distribution(measured),
      })),
    })),
    duplicateReferences:group.duplicateReferences,
    coverage:[...names].flatMap(screen=>[...modes,'unknown'].flatMap(mode=>{
      const matches=result=>result.expectedType===screen&&result.mode===mode;
      const known=[...group.verified.values()].filter(matches);
      const unidentified=group.anonymous.filter(matches);
      return known.length||unidentified.length?[{screen,mode,identified:coverage(known),unidentified:coverage(unidentified)}]:[];
    })),
  }))};
}

async function readJson(file,label) {
  try{return JSON.parse(await readFile(file,'utf8'));}
  catch{throw Error(`${label}を読み取れません。`);}
}

async function readBatch(file) {
  const manifest=await readJson(file,'一括設定JSON');
  if(!Array.isArray(manifest?.runs)||!manifest.runs.length)throw Error('一括設定に1件以上の診断が必要です。');
  const folder=dirname(resolve(file));
  const runs=[];
  for(const run of manifest.runs){
    if(typeof run?.diagnostic!=='string'||!run.diagnostic.trim()||
      (run.reference!==undefined&&(typeof run.reference!=='string'||!run.reference.trim()))){
      throw Error('一括設定の診断と照合のファイルを確認してください。');
    }
    const [diagnostic,reference]=await Promise.all([
      readJson(resolve(folder,run.diagnostic),'診断JSON'),
      run.reference===undefined?undefined:readJson(resolve(folder,run.reference),'照合JSON'),
    ]);
    runs.push({...run,diagnostic,reference});
  }
  return checkOcrBatch(runs);
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    const files=process.argv.slice(2);
    if(files[0]==='--batch'&&files.length===2)console.log(JSON.stringify(await readBatch(files[1]),null,2));
    else{
      if(!files.length||files.length>2||files[0]==='--batch'){
        throw Error('npm run check:ocr -- 診断.json [照合.json]\nnpm run check:ocr -- --batch 一括設定.json');
      }
      const diagnostic=await readJson(files[0],'診断JSON');
      const reference=files[1]?await readJson(files[1],'照合JSON'):undefined;
      console.log(JSON.stringify(checkOcr(diagnostic,reference),null,2));
    }
  }catch(error){
    console.error(error.message);
    process.exitCode=1;
  }
}
