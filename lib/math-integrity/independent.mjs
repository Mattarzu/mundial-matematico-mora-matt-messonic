function triangleOk(a,b,c){return a+b>c&&a+c>b&&b+c>a}

function classifySides(a,b,c){
  if(!triangleOk(a,b,c))return 'No existe';
  const n=new Set([a,b,c]).size;
  return n===1?'Equilátero':n===2?'Isósceles':'Escaleno';
}

function classifyAngles(values){
  if(values.reduce((s,n)=>s+n,0)!==180)return 'No existe';
  if(values.some(n=>n>90))return 'Obtusángulo';
  if(values.some(n=>n===90))return 'Rectángulo';
  return 'Acutángulo';
}

function largestAngle(ab,bc,ac){
  const ranked=[['C',ab],['A',bc],['B',ac]].sort((x,y)=>y[1]-x[1]||x[0].localeCompare(y[0]));
  return 'Ángulo '+ranked[0][0];
}

export const MUNDIAL_INDEPENDENT={
  L01:6,L02:8-2,L03:10,L04:4*10+5,L05:2*100+35,L06:'8 cm',
  L08:0.75*1000,L09:1.5*100,L10:'3 hm y 50 m',L11:0.75*1000+600+1.2*100,L12:4*1.25,
  C02:1000-3*250,C03:1000/200,C04:1.5*1000-4*300,C05:'0,25 L',C06:2.5*1000,C07:3*100,C08:0.75*1000,
  C09:(1250+750)/1000,C10:3000/200,C11:750/6*10,C12:2500/5,
  P01:7*4,P02:6+8+10,P03:2*(8+5),P04:2*(80+50),P05:34/2-7,P06:30-8-10,P07:50/2-9,
  P08:'Solamente los bordes exteriores',P09:12+4+5+3+7+7,P10:2*(11+5),P11:2*(18+12)-2,P12:58*1200,
  T01:classifySides(5,5,5),T02:classifySides(6,6,9),T03:classifySides(4,6,7),
  T04:classifyAngles([30,60,90]),T05:classifyAngles([50,60,70]),T06:classifyAngles([20,30,130]),
  T07:180-45-65,T08:180-80-35,T09:largestAngle(7,5,6),T10:largestAngle(5,8,6),
  T11:'No, 3 + 4 es menor que 8',T12:'8 cm'
};

export const MUNDIAL_MATCH={
  L07:[['1 km','1.000 m'],['1 hm','100 m'],['1 dam','10 m']],
  C01:[['1 L','1.000 ml'],['1/2 L','500 ml'],['1/4 L','250 ml']]
};

export function expectedMundialAnswer(question){
  if(question.type==='ruler'){
    if(!Number.isInteger(question.from)||!Number.isInteger(question.to))return {ok:false,reason:'ruler bounds'};
    return {ok:true,value:question.to-question.from};
  }
  if(question.type==='match'){
    const pairs=MUNDIAL_MATCH[question.id];
    if(!pairs)return {ok:false,reason:'unknown match'};
    return {ok:true,value:pairs};
  }
  if(Object.prototype.hasOwnProperty.call(MUNDIAL_INDEPENDENT,question.id)){
    return {ok:true,value:MUNDIAL_INDEPENDENT[question.id]};
  }
  return {ok:false,reason:'no independent oracle'};
}

function asNumber(value){
  if(typeof value==='number'&&Number.isFinite(value))return value;
  const text=String(value??'').trim().replace(/\s/g,'').replace(/\.(?=\d{3}(?:\D|$))/g,'').replace(',','.');
  const match=text.match(/^[-+]?\d+(?:\.\d+)?/);
  if(!match)return null;
  const n=Number(match[0]);
  return Number.isFinite(n)?n:null;
}

function unitOf(value){
  const text=String(value??'').toLowerCase();
  const match=text.match(/(mm|cm|km|hm|dam|dm|ml|kg|g|m|l)\b/);
  return match?match[1]:'';
}

function toMeters(value){
  const n=asNumber(value);
  if(n===null)return null;
  const unit=unitOf(value);
  const factor={km:1000,hm:100,dam:10,m:1,dm:0.1,cm:0.01,mm:0.001}[unit];
  return factor?n*factor:null;
}

export function expectedMateaventuraAnswer(question){
  const text=String(question.question||'');
  const options=Array.isArray(question.options)?question.options:[];
  const meters=text.match(/¿A cuántos centímetros equivale 1 m\?/i);
  if(meters)return {ok:true,value:'100 cm'};
  const greater=text.match(/longitud mayor/i);
  if(greater&&options.length){
    const ranked=options.map(opt=>({opt,m:toMeters(opt)})).filter(x=>x.m!==null);
    if(ranked.length>=2){
      ranked.sort((a,b)=>b.m-a.m||String(a.opt).localeCompare(String(b.opt)));
      if(ranked[0].m!==ranked[1].m)return {ok:true,value:ranked[0].opt};
    }
  }
  return {ok:false,reason:'no independent oracle'};
}

export function evaluateExpr(expr){
  if(expr==null)return {ok:false,reason:'missing expr'};
  if(typeof expr==='number'||typeof expr==='string')return {ok:true,value:expr};
  if(typeof expr!=='object')return {ok:false,reason:'invalid expr'};
  const op=expr.op;
  const args=Array.isArray(expr.args)?expr.args.map(evaluateExpr):[];
  if(args.some(a=>!a.ok))return {ok:false,reason:'invalid expr args'};
  const nums=args.map(a=>Number(a.value));
  switch(op){
    case'add':return {ok:true,value:nums.reduce((s,n)=>s+n,0)};
    case'sub':return {ok:true,value:nums.slice(1).reduce((s,n)=>s-n,nums[0]??0)};
    case'mul':return {ok:true,value:nums.reduce((s,n)=>s*n,1)};
    case'div':{
      if(nums.length<2||nums.slice(1).some(n=>n===0))return {ok:false,reason:'division by zero'};
      return {ok:true,value:nums.slice(1).reduce((s,n)=>s/n,nums[0])};
    }
    case'eq':return {ok:true,value:expr.value};
    default:{
      const exhaustive=op;
      return {ok:false,reason:`unsupported expr ${exhaustive}`};
    }
  }
}
