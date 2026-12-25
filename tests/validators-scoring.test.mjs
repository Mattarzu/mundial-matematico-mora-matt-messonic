import test from 'node:test';
import assert from 'node:assert/strict';
import {loadGame} from './load-game.mjs';

test('normalizeNumber acepta coma decimal, miles argentinos y unidad',()=>{
  const {game}=loadGame();
  assert.equal(game.normalizeNumber('1,5'),1.5);
  assert.equal(game.normalizeNumber('1.470'),1470);
  assert.equal(game.normalizeNumber('1.250'),1250);
  assert.equal(game.normalizeNumber('69.600'),69600);
  assert.equal(game.normalizeNumber('6 cm'),6);
  assert.equal(game.normalizeNumber('58 m'),58);
  assert.equal(game.normalizeNumber('70°'),70);
  assert.equal(game.normalizeNumber('69600 pesos'),69600);
  assert.equal(Number.isNaN(game.normalizeNumber('abc')),true);
});

test('el puntaje respeta intentos, pistas e intento guiado',()=>{
  const {game}=loadGame();
  game.state=game.makeState('Martina Gonzalez',false);
  game.state.world=0;
  game.state.progress=[0,0,0,0];
  const q=game.QUESTIONS[0][0];
  let c=game.ensureCurrent();
  game.document.querySelector('#answer-field').value='6';
  game.checkAnswer();
  assert.equal(game.state.records.L01.score,3);
  game.nextQuestion();
  game.document.querySelector('#answer-field').value='8';
  game.checkAnswer();
  game.document.querySelector('#answer-field').value='6';
  game.checkAnswer();
  assert.equal(game.state.records.L02.score,2);
  game.nextQuestion();
  c=game.ensureCurrent();
  c.hintUsed=true;c.hints=1;
  game.document.querySelector('#answer-field').value='10';
  game.checkAnswer();
  assert.equal(game.state.records.L03.score,1);
  assert.equal(game.score(),6);
  assert.equal(q.id,'L01');
});

test('errorsCount y hintCount no duplican el desafío ya registrado',()=>{
  const {game}=loadGame();
  game.state=game.makeState('Martina Gonzalez',false);
  game.state.records.L01={id:'L01',world:0,question:'q',answer:'6 cm',correct:true,score:2,attempts:2,mistakes:['5'],hints:1};
  game.state.current={id:'L01',attempts:2,errors:[{answer:'5'}],hints:1,solved:true};
  assert.equal(game.errorsCount(),1);
  assert.equal(game.hintCount(),1);
  game.state.current={id:'L02',attempts:1,errors:[{answer:'8'}],hints:1,solved:false};
  assert.equal(game.errorsCount(),2);
  assert.equal(game.hintCount(),2);
});

test('el desbloqueo exige completar el mundo anterior',()=>{
  const {game}=loadGame();
  game.state=game.makeState('Martina Gonzalez',false);
  game.screen='map';
  game.render();
  assert.match(game.document.querySelector('#app').innerHTML,/Mundo bloqueado/);
  for(const q of game.QUESTIONS[0]){
    game.state.records[q.id]={id:q.id,world:0,question:q.prompt,answer:'x',correct:true,score:3,attempts:1,mistakes:[],hints:0};
  }
  const restored=game.restoreState(game.state);
  assert.equal(restored.progress[0],12);
  assert.equal(restored.completed[0],true);
  assert.equal(restored.completed[1],false);
});
