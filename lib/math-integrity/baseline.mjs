import {isPlainObject} from './exact.mjs';

function questionIndex(report){
  const map=new Map();
  for(const bank of report.banks||[]){
    for(const question of bank.questionResults||[]){
      map.set(`${bank.id}:${question.id}`,{bank:bank.id,...question});
    }
  }
  return map;
}

function balanceSignature(report){
  const out={};
  for(const bank of report.banks||[]){
    out[bank.id]=bank.tierBalance||null;
  }
  return out;
}

export function diffBaseline(current,baseline){
  if(!isPlainObject(baseline)){
    return {ok:false,invalid:true,regressions:[{code:'INVALID_BASELINE',message:'baseline is not an object'}]};
  }
  const regressions=[];
  const currentQuestions=questionIndex(current);
  const baselineQuestions=questionIndex(baseline);
  for(const [key,prev] of baselineQuestions){
    const now=currentQuestions.get(key);
    if(!now){
      regressions.push({code:'MISSING_QUESTION',message:`question ${key} present in baseline is missing`,questionId:prev.id,bank:prev.bank});
      continue;
    }
    if(prev.ok&&!now.ok){
      regressions.push({code:'NEWLY_BROKEN',message:`question ${key} was valid in baseline and is now broken`,questionId:prev.id,bank:prev.bank});
    }
    if(String(prev.answer??'')!==String(now.answer??'')){
      regressions.push({code:'ANSWER_REGRESSION',message:`question ${key} answer changed from ${prev.answer} to ${now.answer}`,questionId:prev.id,bank:prev.bank,baseline:prev.answer,current:now.answer});
    }
  }
  const prevBalance=JSON.stringify(balanceSignature(baseline));
  const nowBalance=JSON.stringify(balanceSignature(current));
  if(prevBalance!==nowBalance){
    const prevOk=(baseline.banks||[]).every(bank=>!(bank.violations||[]).some(v=>v.code==='TIER_BALANCE'));
    const nowBad=(current.banks||[]).some(bank=>(bank.violations||[]).some(v=>v.code==='TIER_BALANCE'));
    if(prevOk&&nowBad){
      regressions.push({code:'TIER_BALANCE_REGRESSION',message:'difficulty-tier balance regressed versus baseline'});
    }else if(prevBalance!==nowBalance&&(baseline.summary?.ok||baseline.ok)){
      regressions.push({code:'TIER_BALANCE_REGRESSION',message:'difficulty-tier balance changed versus a clean baseline'});
    }
  }
  if(baseline.digest&&current.digest&&baseline.digest===current.digest&&regressions.length===0){
    return {ok:true,identical:true,regressions:[]};
  }
  regressions.sort((a,b)=>`${a.code}:${a.bank||''}:${a.questionId||''}:${a.message}`.localeCompare(`${b.code}:${b.bank||''}:${b.questionId||''}:${b.message}`));
  return {ok:regressions.length===0,identical:false,regressions};
}
