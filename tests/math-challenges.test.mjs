import test from 'node:test';
import assert from 'node:assert/strict';
import {loadGame} from './load-game.mjs';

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
  const ranked=[['C',ab],['A',bc],['B',ac]].sort((x,y)=>y[1]-x[1]);
  return 'Ángulo '+ranked[0][0];
}

const independent={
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

test('hay exactamente 48 desafíos en 4 mundos',()=>{
  const {game}=loadGame();
  assert.equal(game.QUESTIONS.length,4);
  assert.deepEqual(JSON.parse(JSON.stringify(game.QUESTIONS.map(w=>w.length))),[12,12,12,12]);
  assert.equal(game.allQuestions().length,48);
});

test('las 48 respuestas coinciden con el cálculo independiente',()=>{
  const {game}=loadGame();
  for(const q of game.allQuestions()){
    if(q.type==='match')continue;
    assert.equal(q.answer,independent[q.id],q.id);
    if(q.type==='choice')assert.ok(q.options.includes(q.answer),q.id);
    assert.equal(game.answerCorrect(q,q.type==='choice'?q.answer:String(q.answer).replace('.',',')),true,q.id);
  }
  const L07=game.allQuestions().find(q=>q.id==='L07');
  const C01=game.allQuestions().find(q=>q.id==='C01');
  assert.deepEqual(JSON.parse(JSON.stringify(L07.pairs)),[['1 km','1.000 m'],['1 hm','100 m'],['1 dam','10 m']]);
  assert.deepEqual(JSON.parse(JSON.stringify(C01.pairs)),[['1 L','1.000 ml'],['1/2 L','500 ml'],['1/4 L','250 ml']]);
  assert.equal(game.answerCorrect(L07,{'1 km':'1.000 m','1 hm':'100 m','1 dam':'10 m'}),true);
  assert.equal(game.answerCorrect(C01,{'1 L':'1.000 ml','1/2 L':'500 ml','1/4 L':'250 ml'}),true);
});

test('T12 solo admite 8 cm entre las opciones',()=>{
  const valid=[4,5,8,17].filter(x=>triangleOk(6,11,x));
  assert.deepEqual(valid,[8]);
});

test('los diagramas de T04 y T10 coinciden con la consigna',()=>{
  const {game}=loadGame();
  const t04=game.allQuestions().find(q=>q.id==='T04');
  const t10=game.allQuestions().find(q=>q.id==='T10');
  const t07=game.allQuestions().find(q=>q.id==='T07');
  assert.equal(t04.visual,'angles90');
  assert.match(game.visual(t04.visual),/30°/);
  assert.match(game.visual(t04.visual),/90°/);
  assert.doesNotMatch(game.visual(t04.visual),/45° \+ 65° \+ 70°/);
  assert.equal(t10.visual,'oppositeB');
  assert.match(game.visual(t10.visual),/BC: 8 cm/);
  assert.match(game.visual(t10.visual),/AB: 5/);
  assert.equal(t07.visual,'angles');
  assert.match(game.visual('angles'),/45° \+ 65° \+ 70° = 180°/);
});
