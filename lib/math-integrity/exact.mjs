const UNIT_RE=/(mm|cm|km|hm|dam|dm|ml|cl|dl|kl|hl|dal|kg|hg|dag|dg|cg|mg|pesos|vasos|bolsitas|m|g|l|°)$/i;

export function isPlainObject(value){
  return value!==null&&typeof value==='object'&&!Array.isArray(value);
}

export function isNonFiniteNumber(value){
  return typeof value==='number'&&!Number.isFinite(value);
}

function stripThousands(raw){
  return raw.replace(/\.(?=\d{3}(?:\D|$))/g,'');
}

export function parseExactNumber(value){
  if(value===null||value===undefined)return {ok:false,reason:'missing'};
  if(typeof value==='boolean'||typeof value==='object')return {ok:false,reason:'non-numeric'};
  if(typeof value==='number'){
    if(!Number.isFinite(value))return {ok:false,reason:Number.isNaN(value)?'nan':'non-finite'};
    if(Object.is(value,-0))value=0;
    const asString=String(value);
    if(/e/i.test(asString))return parseExactNumber(asString);
    return parseExactNumber(asString);
  }
  let text=String(value).trim();
  if(!text)return {ok:false,reason:'empty'};
  const lowered=text.toLowerCase();
  if(lowered==='nan'||lowered==='+nan'||lowered==='-nan')return {ok:false,reason:'nan'};
  if(lowered==='infinity'||lowered==='+infinity'||lowered==='-infinity'||lowered==='inf'||lowered==='+inf'||lowered==='-inf'){
    return {ok:false,reason:'non-finite'};
  }
  text=text.replace(/\s+/g,'');
  text=stripThousands(text);
  text=text.replace(UNIT_RE,'');
  text=text.replace(',','.');
  if(!/^[-+]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(text))return {ok:false,reason:'non-numeric'};
  const negative=text.startsWith('-');
  const unsigned=text.replace(/^[-+]/,'');
  const [wholeRaw,fracRaw='']=unsigned.split('.');
  const whole=wholeRaw.replace(/^0+(?=\d)/,'')||'0';
  const frac=fracRaw.replace(/0+$/,'');
  const digits=(whole+frac).replace(/^0+/,'')||'0';
  const scale=frac.length;
  const signed=negative&&digits!=='0'?`-${digits}`:digits;
  return {
    ok:true,
    canonical:scale?`${negative&&digits!=='0'?'-':''}${whole}${frac?`.${frac}`:''}`:`${negative&&digits!=='0'?'-':''}${whole}`,
    digits:signed,
    scale,
    integer:scale===0
  };
}

function align(parsed){
  return {digits:BigInt(parsed.digits),scale:parsed.scale};
}

export function exactNumericEqual(left,right){
  const a=parseExactNumber(left);
  const b=parseExactNumber(right);
  if(!a.ok||!b.ok)return false;
  const aa=align(a);
  const bb=align(b);
  if(aa.scale===bb.scale)return aa.digits===bb.digits;
  if(aa.scale>bb.scale)return aa.digits===bb.digits*10n**BigInt(aa.scale-bb.scale);
  return aa.digits*10n**BigInt(bb.scale-aa.scale)===bb.digits;
}

export function parseQuantity(value){
  const numeric=parseExactNumber(value);
  if(!numeric.ok)return numeric;
  let unit='';
  if(typeof value==='string'){
    const compact=String(value).trim().replace(/\s+/g,'');
    const match=compact.match(UNIT_RE);
    if(match)unit=match[1].toLowerCase();
  }
  return {
    ...numeric,
    unit,
    canonical:unit?`${numeric.canonical} ${unit}`:numeric.canonical
  };
}

export function canonicalAnswer(value){
  const quantity=parseQuantity(value);
  if(quantity.ok)return quantity.canonical;
  if(value===null||value===undefined)return '';
  if(typeof value==='object')return stableStringify(value);
  return String(value);
}

export function answersEqual(left,right){
  const aQty=parseQuantity(left);
  const bQty=parseQuantity(right);
  if(aQty.ok&&bQty.ok){
    if(aQty.unit&&bQty.unit&&aQty.unit!==bQty.unit)return false;
    return exactNumericEqual(left,right);
  }
  if(Array.isArray(left)&&Array.isArray(right)){
    if(left.length!==right.length)return false;
    return left.every((item,i)=>answersEqual(item,right[i]));
  }
  if(isPlainObject(left)&&isPlainObject(right)){
    const keys=new Set([...Object.keys(left),...Object.keys(right)]);
    for(const key of keys){
      if(!answersEqual(left[key],right[key]))return false;
    }
    return true;
  }
  return String(left??'')===String(right??'');
}

export function stableStringify(value){
  return JSON.stringify(sortValue(value));
}

export function sortValue(value){
  if(Array.isArray(value))return value.map(sortValue);
  if(!isPlainObject(value)){
    if(typeof value==='number'&&!Number.isFinite(value))return String(value);
    return value;
  }
  const out={};
  for(const key of Object.keys(value).sort())out[key]=sortValue(value[key]);
  return out;
}

export function uniqueNormalized(values){
  const seen=new Set();
  const duplicates=[];
  for(const value of values){
    const key=String(value??'').trim();
    if(seen.has(key))duplicates.push(String(value));
    else seen.add(key);
  }
  return duplicates;
}
