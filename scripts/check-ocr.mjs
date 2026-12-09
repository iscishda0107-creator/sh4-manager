import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const names = new Set(['list','detail','titles','apt','hallStats','hallApt','crown','other']);
const counts = () => ({ exact:0, review:0, missing:0, different:0 });
const validIndex = n => Number.isSafeInteger(n)&&n>0;
const number = n => Number.isFinite(n)&&n>=0?n:null;
const type = s => names.has(s)?s:'other';
const size = (width,height) => validIndex(width)&&validIndex(height)?{width,height}:null;
const compact = s => s.normalize('NFKC').replace(/[^\S\n]+/gu,'').trim();

function fieldAt(entry,path) {
  return path.reduce((value,key) => {
    // Multiline OCR fields can be checked one line at a time.
    if(typeof value==='string'&&Number.isInteger(key))return value.split('\n')[key];
    return value!=null&&typeof value==='object'&&Object.hasOwn(value,key)?value[key]:undefined;
  },entry);
}

function compare(expected,actual) {
  if(typeof actual!=='string')return 'missing';
  const text=compact(actual), reference=compact(expected);
  if(text===reference)return 'exact';
  if(text==='')return 'missing';
  const raw=text.replace(/\[(?:要確認|(?:位置)?候補・要確認)\]/g,'');
  return raw!==text&&raw===reference?'review':'different';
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
  const screens={exact:0,different:0,missing:0};
  const entryCounts={exact:0,short:0,extra:0,missing:0,missingRows:0,extraRows:0};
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
    if(expected){
      if(observedType===null)screens.missing++;
      else if(observedType===expected.type)screens.exact++;
      else screens.different++;
    }
    if(expectedEntryCount!==null&&observedEntryCount===null){
      entryCounts.missing++;
      entryCounts.missingRows+=expectedEntryCount;
    }else if(expectedEntryCount!==null){
      const delta=observedEntryCount-expectedEntryCount;
      if(delta===0)entryCounts.exact++;
      else if(delta<0){entryCounts.short++;entryCounts.missingRows-=delta;}
      else{entryCounts.extra++;entryCounts.extraRows+=delta;}
    }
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
      const status=compare(value,fieldAt(entries?.[entry-1],path));
      score[status]++;
      totals[status]++;
      comparisons.push({entry,path,status});
    }
    const category=expected?.type??type(image?.type);
    byType[category]??=counts();
    for(const [key,value] of Object.entries(score))byType[category][key]+=value;
    results.push({
      index,type:observedType,expectedType:expected?.type??null,observedEntryCount,expectedEntryCount,
      originalSize:size(image?.diagnostics?.sourceWidth,image?.diagnostics?.sourceHeight),
      normalizedSize:size(image?.diagnostics?.width,image?.diagnostics?.height),
      seconds:number(image?.elapsedSeconds),ocrCalls:number(image?.ocrCalls),
      source:image?(original?'ocr':'legacy'):null,score,comparisons,
    });
  }
  return {
    pipeline:typeof diagnostic.pipeline==='string'&&/^v\d+$/.test(diagnostic.pipeline)?diagnostic.pipeline:null,
    imageCount:diagnostic.results.length,
    initialSeconds:number(diagnostic.timing?.initializationSeconds),
    elapsedSeconds:number(diagnostic.timing?.elapsedSeconds),
    totals,byType,screens,entryCounts,results,
  };
}

async function readJson(file,label) {
  try{return JSON.parse(await readFile(file,'utf8'));}
  catch{throw Error(`${label}を読み取れません。`);}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    const files=process.argv.slice(2);
    if(files.length<1||files.length>2)throw Error('npm run check:ocr -- 診断.json [照合.json]');
    const diagnostic=await readJson(files[0],'診断JSON');
    const reference=files[1]?await readJson(files[1],'照合JSON'):undefined;
    console.log(JSON.stringify(checkOcr(diagnostic,reference),null,2));
  }catch(error){
    console.error(error.message);
    process.exitCode=1;
  }
}
