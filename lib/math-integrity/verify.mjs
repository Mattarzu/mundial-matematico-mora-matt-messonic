import {
  answersEqual,
  canonicalAnswer,
  isNonFiniteNumber,
  isPlainObject,
  parseExactNumber,
  uniqueNormalized
} from './exact.mjs';
import {evaluateExpr,expectedMateaventuraAnswer,expectedMundialAnswer} from './independent.mjs';

export const EXIT_OK=0;
export const EXIT_VIOLATION=1;
export const EXIT_INVALID=2;

const SCORE_MIN=0;
const SCORE_MAX=3;
const ATTEMPTS_MIN=0;
const ATTEMPTS_MAX=3;
const HINTS_MIN=0;
const HINTS_MAX=20;
const TIMER_MIN_MS=0;
const TIMER_MAX_MS=600000;
const DIFFICULTY_MIN=1;
const DIFFICULTY_MAX=4;

function violation(code,message,extra={}){
  return {code,message,...extra};
}

function questionType(question){
  return question.type||question.kind||'';
}

function expectedFor(question,bankKind){
  if(question.expected!==undefined)return {ok:true,value:question.expected,origin:'expected'};
  if(question.expr!==undefined){
    const evaluated=evaluateExpr(question.expr);
    if(!evaluated.ok)return evaluated;
    return {ok:true,value:evaluated.value,origin:'expr'};
  }
  if(bankKind==='mundial'||question.source==='mundial'){
    const oracle=expectedMundialAnswer(question);
    if(oracle.ok)return {...oracle,origin:'mundial-oracle'};
  }
  if(bankKind==='mateaventura'||String(question.source||'').startsWith('mateaventura')){
    const oracle=expectedMateaventuraAnswer(question);
    if(oracle.ok)return {...oracle,origin:'mateaventura-oracle'};
  }
  return {ok:false,reason:'none'};
}

function storedAnswer(question){
  if(questionType(question)==='match')return question.pairs;
  return question.answer;
}

function checkNumericAnswer(question,violations){
  const type=questionType(question);
  if(type!=='number'&&type!=='ruler')return;
  if(isNonFiniteNumber(question.answer)||question.answer==null){
    violations.push(violation('NAN_ANSWER',`question ${question.id} has a non-finite numeric answer`,{questionId:question.id}));
    return;
  }
  const parsed=parseExactNumber(question.answer);
  if(!parsed.ok){
    violations.push(violation(parsed.reason==='nan'?'NAN_ANSWER':'INVALID_ANSWER',`question ${question.id} numeric answer is ${parsed.reason}`,{questionId:question.id}));
  }
}

function checkChoice(question,violations){
  const type=questionType(question);
  if(type!=='choice')return;
  const options=question.options;
  if(!Array.isArray(options)||options.length<2){
    violations.push(violation('CHOICE_OPTIONS',`question ${question.id} needs at least two options`,{questionId:question.id}));
    return;
  }
  const duplicates=uniqueNormalized(options);
  if(duplicates.length){
    violations.push(violation('DUPLICATE_OPTIONS',`question ${question.id} has duplicate options: ${duplicates.join(', ')}`,{questionId:question.id,duplicates}));
  }
  const answerKey=canonicalAnswer(question.answer);
  const matches=options.filter(opt=>canonicalAnswer(opt)===answerKey||answersEqual(opt,question.answer));
  if(matches.length===0){
    violations.push(violation('ANSWER_NOT_IN_OPTIONS',`question ${question.id} answer is not among options`,{questionId:question.id}));
  }else if(matches.length>1){
    violations.push(violation('AMBIGUOUS_ANSWER',`question ${question.id} answer matches multiple options`,{questionId:question.id}));
  }
}

function checkMatch(question,violations){
  if(questionType(question)!=='match')return;
  if(!Array.isArray(question.pairs)||question.pairs.length<2){
    violations.push(violation('MATCH_PAIRS',`question ${question.id} needs match pairs`,{questionId:question.id}));
    return;
  }
  const left=question.pairs.map(pair=>pair?.[0]);
  const right=question.pairs.map(pair=>pair?.[1]);
  if(uniqueNormalized(left).length||uniqueNormalized(right).length){
    violations.push(violation('DUPLICATE_OPTIONS',`question ${question.id} has duplicate match labels`,{questionId:question.id}));
  }
}

function checkDifficulty(question,violations){
  const difficulty=question.difficulty;
  if(!Number.isInteger(difficulty)||difficulty<DIFFICULTY_MIN||difficulty>DIFFICULTY_MAX){
    violations.push(violation('DIFFICULTY_BOUNDS',`question ${question.id} difficulty ${difficulty} is outside ${DIFFICULTY_MIN}-${DIFFICULTY_MAX}`,{questionId:question.id}));
  }
}

function checkCorrectness(question,bankKind,violations){
  const expected=expectedFor(question,bankKind);
  if(!expected.ok)return {checked:false,expected:null,origin:null};
  const actual=storedAnswer(question);
  let ok=false;
  if(questionType(question)==='match'){
    const left=JSON.stringify((actual||[]).map(pair=>[String(pair[0]),canonicalAnswer(pair[1])]));
    const right=JSON.stringify((expected.value||[]).map(pair=>[String(pair[0]),canonicalAnswer(pair[1])]));
    ok=left===right;
  }else{
    ok=answersEqual(actual,expected.value);
  }
  if(!ok){
    violations.push(violation('ANSWER_MISMATCH',`question ${question.id} answer ${canonicalAnswer(actual)} != expected ${canonicalAnswer(expected.value)}`,{
      questionId:question.id,
      actual:canonicalAnswer(actual),
      expected:canonicalAnswer(expected.value)
    }));
  }
  return {checked:true,expected:canonicalAnswer(expected.value),origin:expected.origin,ok};
}

function tierBalance(questions){
  const byWorld={};
  const byTier={};
  for(const question of questions){
    const world=String(question.world??'default');
    const tier=String(question.difficulty??'missing');
    byWorld[world]??={total:0,tiers:{}};
    byWorld[world].total++;
    byWorld[world].tiers[tier]=(byWorld[world].tiers[tier]||0)+1;
    byTier[tier]=(byTier[tier]||0)+1;
  }
  return {byWorld,byTier,total:questions.length};
}

function checkBalance(bank,balance,violations){
  const policy=bank.policy||{};
  if(bank.kind==='mundial'){
    const worlds=Object.keys(balance.byWorld);
    if(worlds.length!==4)violations.push(violation('TIER_BALANCE',`mundial bank must have 4 worlds, found ${worlds.length}`));
    for(const world of worlds){
      const info=balance.byWorld[world];
      if(info.total!==12)violations.push(violation('TIER_BALANCE',`mundial world ${world} must have 12 questions, found ${info.total}`,{world}));
      for(const tier of ['1','2','3']){
        if(!info.tiers[tier])violations.push(violation('TIER_BALANCE',`mundial world ${world} is missing difficulty ${tier}`,{world,tier}));
      }
    }
  }
  if(bank.kind==='mateaventura'){
    for(const world of ['LONG','PER','TRI']){
      const info=balance.byWorld[world];
      if(!info){
        violations.push(violation('TIER_BALANCE',`mateaventura missing world ${world}`,{world}));
        continue;
      }
      for(const tier of ['1','2','3','4']){
        const count=info.tiers[tier]||0;
        if(count!==15)violations.push(violation('TIER_BALANCE',`mateaventura ${world} difficulty ${tier} must have 15 questions, found ${count}`,{world,tier,count}));
      }
    }
  }
  if(policy.expectedCounts&&isPlainObject(policy.expectedCounts)){
    for(const [key,expected] of Object.entries(policy.expectedCounts)){
      const [world,tier]=key.split('/');
      const actual=tier? (balance.byWorld[world]?.tiers[tier]||0) : (balance.byTier[world]||0);
      if(actual!==expected)violations.push(violation('TIER_BALANCE',`expected ${key}=${expected}, found ${actual}`,{key,expected,actual}));
    }
  }
  if(policy.requireAllTiers&&Array.isArray(policy.difficulties)){
    for(const world of Object.keys(balance.byWorld)){
      for(const tier of policy.difficulties){
        if(!balance.byWorld[world].tiers[String(tier)]){
          violations.push(violation('TIER_BALANCE',`world ${world} missing difficulty ${tier}`,{world,tier}));
        }
      }
    }
  }
}

function isNanLike(value){
  if(typeof value==='number')return !Number.isFinite(value);
  if(typeof value==='string'){
    const parsed=parseExactNumber(value);
    return parsed.reason==='nan'||parsed.reason==='non-finite';
  }
  return value===null;
}

function finiteBound(value,min,max){
  if(typeof value==='number'){
    if(!Number.isFinite(value))return false;
    if(!Number.isInteger(value))return false;
    return value>=min&&value<=max;
  }
  const parsed=parseExactNumber(value);
  if(!parsed.ok||!parsed.integer)return false;
  const n=Number(parsed.canonical);
  return Number.isFinite(n)&&n>=min&&n<=max;
}

function collectRecords(session){
  if(Array.isArray(session.records))return session.records;
  if(isPlainObject(session.records)){
    return Object.entries(session.records).map(([id,record])=>({id,...(isPlainObject(record)?record:{score:record})}));
  }
  return [];
}

export function verifyBank(bank){
  const violations=[];
  const questions=Array.isArray(bank.questions)?bank.questions:[];
  const seen=new Map();
  const questionResults=[];
  if(!questions.length)violations.push(violation('EMPTY_BANK',`bank ${bank.id||''} has no questions`));
  for(const question of questions){
    const id=question?.id;
    if(typeof id!=='string'||!id.trim()){
      violations.push(violation('MISSING_ID','question is missing a unique id'));
      continue;
    }
    if(seen.has(id))violations.push(violation('DUPLICATE_ID',`duplicate question id ${id}`,{questionId:id}));
    seen.set(id,true);
    const local=[];
    checkDifficulty(question,local);
    checkNumericAnswer(question,local);
    checkChoice(question,local);
    checkMatch(question,local);
    const correctness=checkCorrectness(question,bank.kind,local);
    if(question.scoreMax!==undefined&&!finiteBound(question.scoreMax,SCORE_MIN,SCORE_MAX)){
      local.push(violation('SCORE_BOUNDS',`question ${id} scoreMax is out of bounds`,{questionId:id}));
    }
    violations.push(...local);
    questionResults.push({
      id,
      world:question.world??null,
      difficulty:question.difficulty??null,
      type:questionType(question),
      answer:canonicalAnswer(storedAnswer(question)),
      expected:correctness.expected,
      checked:correctness.checked,
      ok:local.length===0
    });
  }
  const balance=tierBalance(questions);
  checkBalance(bank,balance,violations);
  questionResults.sort((a,b)=>a.id.localeCompare(b.id));
  violations.sort((a,b)=>`${a.code}:${a.questionId||''}:${a.message}`.localeCompare(`${b.code}:${b.questionId||''}:${b.message}`));
  return {
    id:bank.id||'bank',
    kind:bank.kind||'generic',
    questionCount:questions.length,
    questionResults,
    tierBalance:balance,
    violations,
    ok:violations.length===0
  };
}

export function verifySession(session,bankResult=null){
  const violations=[];
  const records=collectRecords(session);
  const known=new Set((bankResult?.questionResults||[]).map(q=>q.id));
  if(session.timerMs!==undefined&&!finiteBound(session.timerMs,TIMER_MIN_MS,session.timerLimitMs??TIMER_MAX_MS)){
    violations.push(violation('TIMER_BOUNDS',`session timerMs ${session.timerMs} is out of bounds`));
  }
  if(session.timerLimitMs!==undefined&&!finiteBound(session.timerLimitMs,1,TIMER_MAX_MS)){
    violations.push(violation('TIMER_BOUNDS',`session timerLimitMs ${session.timerLimitMs} is out of bounds`));
  }
  if(session.score!==undefined){
    const maxScore=SCORE_MAX*Math.max(records.length,1);
    if(isNanLike(session.score))violations.push(violation('NAN_SCORE','session score is NaN or non-finite'));
    else if(!finiteBound(session.score,0,maxScore))violations.push(violation('SCORE_BOUNDS',`session score ${session.score} is out of bounds`));
  }
  const seen=new Set();
  for(const record of records){
    const id=record?.id;
    if(typeof id!=='string'||!id){
      violations.push(violation('MISSING_ID','session record is missing id'));
      continue;
    }
    if(seen.has(id))violations.push(violation('DUPLICATE_ID',`duplicate session record ${id}`,{questionId:id}));
    seen.add(id);
    if(known.size&&!known.has(id))violations.push(violation('UNKNOWN_QUESTION',`session record ${id} is not in the bank`,{questionId:id}));
    if(record.score!==undefined){
      if(isNanLike(record.score))violations.push(violation('NAN_SCORE',`record ${id} score is NaN or non-finite`,{questionId:id}));
      else if(!finiteBound(record.score,SCORE_MIN,SCORE_MAX)){
        violations.push(violation('SCORE_BOUNDS',`record ${id} score ${record.score} is outside ${SCORE_MIN}-${SCORE_MAX}`,{questionId:id}));
      }
    }
    if(record.attempts!==undefined&&!finiteBound(record.attempts,ATTEMPTS_MIN,ATTEMPTS_MAX)){
      violations.push(violation('ATTEMPT_BOUNDS',`record ${id} attempts ${record.attempts} is outside ${ATTEMPTS_MIN}-${ATTEMPTS_MAX}`,{questionId:id}));
    }
    if(record.hints!==undefined&&!finiteBound(record.hints,HINTS_MIN,HINTS_MAX)){
      violations.push(violation('HINT_BOUNDS',`record ${id} hints ${record.hints} is outside ${HINTS_MIN}-${HINTS_MAX}`,{questionId:id}));
    }
    if(record.elapsedMs!==undefined&&!finiteBound(record.elapsedMs,TIMER_MIN_MS,session.timerLimitMs??TIMER_MAX_MS)){
      violations.push(violation('TIMER_BOUNDS',`record ${id} elapsedMs ${record.elapsedMs} is out of bounds`,{questionId:id}));
    }
  }
  violations.sort((a,b)=>`${a.code}:${a.questionId||''}:${a.message}`.localeCompare(`${b.code}:${b.questionId||''}:${b.message}`));
  return {recordCount:records.length,violations,ok:violations.length===0};
}

export function compareMateaventuraBanks(htmlBank,gsBank){
  const violations=[];
  const htmlIds=htmlBank.questions.map(q=>q.id);
  const gsIds=gsBank.questions.map(q=>q.id);
  if(htmlIds.join('\n')!==gsIds.join('\n')){
    violations.push(violation('BANK_DRIFT','MateAventura HTML bank IDs differ from Code.gs MP_BANK'));
  }
  const gsById=new Map(gsBank.questions.map(q=>[q.id,q]));
  for(const question of htmlBank.questions){
    const other=gsById.get(question.id);
    if(!other){
      violations.push(violation('BANK_DRIFT',`question ${question.id} missing from Code.gs`,{questionId:question.id}));
      continue;
    }
    if(!answersEqual(question.answer,other.answer)){
      violations.push(violation('BANK_DRIFT',`question ${question.id} answer differs between HTML and Code.gs`,{questionId:question.id}));
    }
    const left=JSON.stringify(question.options||[]);
    const right=JSON.stringify(other.options||[]);
    if(left!==right)violations.push(violation('BANK_DRIFT',`question ${question.id} options differ between HTML and Code.gs`,{questionId:question.id}));
  }
  return violations;
}

export function verifyAll({banks,session}){
  const bankResults=banks.map(verifyBank);
  const violations=bankResults.flatMap(result=>result.violations.map(v=>({...v,bank:result.id})));
  const html=banks.find(b=>b.id==='mateaventura-html');
  const gs=banks.find(b=>b.id==='mateaventura-gs');
  if(html&&gs){
    const drift=compareMateaventuraBanks(
      {questions:html.questions},
      {questions:gs.questions}
    );
    violations.push(...drift.map(v=>({...v,bank:'mateaventura'})));
  }
  let sessionResult=null;
  if(session){
    const combined={questionResults:bankResults.flatMap(r=>r.questionResults)};
    sessionResult=verifySession(session,combined.questionResults.length?combined:null);
    violations.push(...sessionResult.violations.map(v=>({...v,bank:'session'})));
  }
  violations.sort((a,b)=>`${a.code}:${a.bank||''}:${a.questionId||''}:${a.message}`.localeCompare(`${b.code}:${b.bank||''}:${b.questionId||''}:${b.message}`));
  return {
    schema:'math-integrity-report/v1',
    banks:bankResults,
    session:sessionResult,
    violations,
    summary:{
      banks:bankResults.length,
      questions:bankResults.reduce((n,r)=>n+r.questionCount,0),
      violations:violations.length,
      ok:violations.length===0
    },
    ok:violations.length===0
  };
}
