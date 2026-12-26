import vm from 'node:vm';
import {isPlainObject} from './exact.mjs';
import {readSafeFile} from './path-safety.mjs';

export class LoadError extends Error{
  constructor(message,code='EINVAL'){
    super(message);
    this.name='LoadError';
    this.code=code;
  }
}

function extractAssignedJson(source,marker){
  const index=source.indexOf(marker);
  if(index<0)throw new LoadError(`marker not found: ${marker}`);
  const start=source.indexOf('[',index);
  if(start<0)throw new LoadError(`array not found after ${marker}`);
  let depth=0;
  let inString=false;
  let escape=false;
  for(let i=start;i<source.length;i++){
    const ch=source[i];
    if(inString){
      if(escape)escape=false;
      else if(ch==='\\')escape=true;
      else if(ch==='"')inString=false;
      continue;
    }
    if(ch==='"'){inString=true;continue}
    if(ch==='[')depth++;
    else if(ch===']'){
      depth--;
      if(depth===0)return JSON.parse(source.slice(start,i+1));
    }
  }
  throw new LoadError(`unterminated array after ${marker}`);
}

export function extractMundialQuestions(html){
  const start=html.indexOf('const QUESTIONS=');
  const end=html.indexOf('function rulerSVG');
  if(start<0||end<0||end<=start)throw new LoadError('QUESTIONS block not found in index.html');
  const questions=vm.runInNewContext(`${html.slice(start,end)}\n;QUESTIONS;`,Object.create(null),{timeout:1000});
  if(!Array.isArray(questions))throw new LoadError('QUESTIONS is not an array');
  return questions;
}

export function flattenMundial(worlds){
  const out=[];
  worlds.forEach((world,worldIndex)=>{
    if(!Array.isArray(world))throw new LoadError(`mundial world ${worldIndex} is not an array`);
    for(const question of world){
      out.push({
        ...question,
        source:'mundial',
        world:worldIndex,
        type:question.type,
        prompt:question.prompt
      });
    }
  });
  return out;
}

export function normalizeMateaventura(bank,source){
  if(!Array.isArray(bank))throw new LoadError(`${source} bank is not an array`);
  return bank.map(question=>({
    ...question,
    source,
    type:question.kind||question.type||'choice',
    prompt:question.question||question.prompt
  }));
}

export function parseJsonDocument(text,label){
  let data;
  try{data=JSON.parse(text)}catch{
    throw new LoadError(`invalid JSON in ${label}`);
  }
  return data;
}

export function loadBankDocument(data,label='bank'){
  if(Array.isArray(data)){
    return {id:label,kind:'generic',questions:data.map((q,i)=>({...q,source:q.source||label,id:q.id??`idx-${i}`}))};
  }
  if(!isPlainObject(data))throw new LoadError(`${label} must be an object or array`);
  if(Array.isArray(data.questions)){
    return {
      id:data.id||label,
      kind:data.kind||'generic',
      policy:data.policy||data.meta||null,
      questions:data.questions.map((q,i)=>({...q,source:q.source||data.id||label,id:q.id??`idx-${i}`}))
    };
  }
  if(Array.isArray(data.worlds)){
    return {id:data.id||label,kind:'mundial',policy:data.policy||null,questions:flattenMundial(data.worlds)};
  }
  throw new LoadError(`${label} does not contain questions`);
}

export function loadSessionDocument(data,label='session'){
  if(!isPlainObject(data))throw new LoadError(`${label} must be an object`);
  return data;
}

export function loadOfficialBanks(rootReal){
  const mundialHtml=readSafeFile('index.html',rootReal);
  const mateHtml=readSafeFile('mateaventura-cordoba/Index.html',rootReal);
  const mateGs=readSafeFile('mateaventura-cordoba/Code.gs',rootReal);
  const mundial=flattenMundial(extractMundialQuestions(mundialHtml));
  const htmlBank=normalizeMateaventura(extractAssignedJson(mateHtml,'window.BANK='),'mateaventura-html');
  const gsBank=normalizeMateaventura(extractAssignedJson(mateGs,'const MP_BANK='),'mateaventura-gs');
  return {
    mundial:{id:'mundial',kind:'mundial',questions:mundial},
    mateaventuraHtml:{id:'mateaventura-html',kind:'mateaventura',questions:htmlBank},
    mateaventuraGs:{id:'mateaventura-gs',kind:'mateaventura',questions:gsBank}
  };
}

export function loadBankFile(userPath,rootReal){
  const text=readSafeFile(userPath,rootReal);
  if(userPath.endsWith('.html')||text.includes('const QUESTIONS=')){
    return {id:userPath,kind:'mundial',questions:flattenMundial(extractMundialQuestions(text))};
  }
  if(text.includes('window.BANK=')){
    return {id:userPath,kind:'mateaventura',questions:normalizeMateaventura(extractAssignedJson(text,'window.BANK='),'mateaventura-html')};
  }
  if(text.includes('const MP_BANK=')){
    return {id:userPath,kind:'mateaventura',questions:normalizeMateaventura(extractAssignedJson(text,'const MP_BANK='),'mateaventura-gs')};
  }
  return loadBankDocument(parseJsonDocument(text,userPath),userPath);
}

export function loadSessionFile(userPath,rootReal){
  return loadSessionDocument(parseJsonDocument(readSafeFile(userPath,rootReal),userPath),userPath);
}

export function loadBaselineFile(userPath,rootReal){
  const data=parseJsonDocument(readSafeFile(userPath,rootReal),userPath);
  if(!isPlainObject(data))throw new LoadError('baseline must be a JSON object');
  return data;
}
