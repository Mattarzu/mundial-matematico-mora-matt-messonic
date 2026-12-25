import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');

function makeEl(id=''){
  const el={
    id,
    innerHTML:'',
    textContent:'',
    value:'',
    disabled:false,
    style:{setProperty(){}},
    dataset:{},
    children:[],
    classList:{add(){},remove(){},toggle(){},contains(){return false}},
    addEventListener(){},
    focus(){},
    closest(){return null},
    querySelector(){return null},
    appendChild(child){this.children.push(child);return child},
    setAttribute(){},
    removeAttribute(){},
    requestSubmit(){}
  };
  return el;
}

export function loadGame({storage={}}={}){
  const store={...storage};
  const elements=new Map();
  const getEl=sel=>{
    const id=String(sel).replace(/^#/,'');
    if(!elements.has(id))elements.set(id,makeEl(id));
    return elements.get(id);
  };
  const localStorage={
    getItem:k=>Object.prototype.hasOwnProperty.call(store,k)?store[k]:null,
    setItem:(k,v)=>{store[k]=String(v)},
    removeItem:k=>{delete store[k]},
    clear:()=>{for(const k of Object.keys(store))delete store[k]}
  };
  const document={
    querySelector:getEl,
    createElement:()=>makeEl('i'),
    body:makeEl('body'),
    addEventListener(){}
  };
  const sandbox={
    console,
    document,
    localStorage,
    window:null,
    AudioContext:class{constructor(){this.state='running';this.currentTime=0;this.destination={}}createOscillator(){return {type:'sine',frequency:{setValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){return this},start(){},stop(){}}}createGain(){return {gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){return this}}}resume(){}},
    Intl,
    Date,
    Math,
    Number,
    String,
    Array,
    Object,
    JSON,
    Map,
    Set,
    Promise,
    setTimeout,
    clearTimeout,
    fetch:async()=>({ok:true,json:async()=>({})}),
    confirm:()=>true
  };
  sandbox.window=sandbox;
  sandbox.window.scrollTo=()=>{};
  sandbox.window.print=()=>{};
  sandbox.window.AudioContext=sandbox.AudioContext;
  sandbox.globalThis=sandbox;
  const html=fs.readFileSync(path.join(ROOT,'index.html'),'utf8');
  const match=html.match(/<script>([\s\S]*)<\/script>/);
  if(!match)throw new Error('No se encontró el script del juego');
  vm.createContext(sandbox);
  vm.runInContext(match[1],sandbox,{filename:'index.html'});
  const game=new Proxy(sandbox,{
    get(target,prop){
      if(prop in target)return target[prop];
      try{return vm.runInContext(String(prop),target)}catch{return undefined}
    },
    set(target,prop,value){
      target.__assign=value;
      vm.runInContext(`${String(prop)}=__assign`,target);
      delete target.__assign;
      return true;
    }
  });
  return {game,storage:store,html};
}

export function extractQuestions(html){
  const start=html.indexOf('const QUESTIONS=');
  const end=html.indexOf('function rulerSVG');
  const src=html.slice(start,end)+'\n;QUESTIONS;';
  return vm.runInNewContext(src);
}
