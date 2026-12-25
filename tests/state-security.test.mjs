import test from 'node:test';
import assert from 'node:assert/strict';
import {loadGame} from './load-game.mjs';

test('un guardado corrupto no tumba el mapa ni el entrenamiento',()=>{
  const {game}=loadGame({storage:{mora_matt_messonic_5grado_v3:JSON.stringify({
    version:3,name:'Ana Perez',progress:[0,0,0,0],records:{}
  })}});
  assert.ok(game.state);
  assert.deepEqual(JSON.parse(JSON.stringify(game.state.completed)),[false,false,false,false]);
  assert.deepEqual(JSON.parse(JSON.stringify(game.state.visitedLessons)),[[],[],[],[]]);
  game.screen='map';
  assert.doesNotThrow(()=>game.render());
  game.state.world=0;
  game.screen='training';
  assert.doesNotThrow(()=>game.render());
});

test('JSON inválido se ignora y deja iniciar una partida nueva',()=>{
  const {game}=loadGame({storage:{mora_matt_messonic_5grado_v3:'{nope'}});
  assert.equal(game.state,null);
  assert.match(game.document.querySelector('#app').innerHTML,/Comenzar aventura/);
});

test('un nombre no textual no rompe el informe final',()=>{
  const {game}=loadGame();
  const records={};
  for(const q of game.allQuestions())records[q.id]={id:q.id,score:3,mistakes:[],hints:0,correct:true,attempts:1};
  game.state=game.restoreState({version:3,name:12345,progress:[12,12,12,12],completed:[true,true,true,true],records,visitedLessons:[[],[],[],[]]});
  assert.equal(typeof game.state.name,'string');
  game.screen='final';
  assert.doesNotThrow(()=>game.render());
  assert.match(game.document.querySelector('#app').innerHTML,/Gran final/);
});

test('reportStatus sending se recupera para permitir reintentar',()=>{
  const {game}=loadGame();
  const records={};
  for(const q of game.allQuestions())records[q.id]={id:q.id,score:3,mistakes:[],hints:0,correct:true,attempts:1};
  const restored=game.restoreState({
    version:3,name:'Martina Gonzalez',consent:true,progress:[12,12,12,12],
    completed:[true,true,true,true],records,reportStatus:'sending',visitedLessons:[[],[],[],[]]
  });
  assert.equal(restored.reportStatus,'failed');
  game.state=restored;
  game.localStorage.setItem('mora_matt_messonic_endpoint_local','https://formspree.io/f/abcdef');
  game.screen='final';
  game.render();
  assert.match(game.document.querySelector('#app').innerHTML,/Enviar informe al docente/);
  assert.doesNotMatch(game.document.querySelector('#app').innerHTML,/data-action="send-report" disabled/);
});

test('el progreso se reconstruye desde los registros y no deja mundos trabados',()=>{
  const {game}=loadGame();
  const restored=game.restoreState({
    version:3,name:'Ana Perez',progress:[12,0,0,0],completed:[false,false,false,false],
    records:{},visitedLessons:[[],[],[],[]]
  });
  assert.deepEqual(JSON.parse(JSON.stringify(restored.progress)),[0,0,0,0]);
  assert.equal(restored.completed[0],false);
});

test('escapa HTML en nombre, errores y reporte impreso',()=>{
  const {game}=loadGame();
  const payload='<img src=x onerror=alert(1)>';
  assert.equal(game.esc(payload),'&lt;img src=x onerror=alert(1)&gt;');
  const records={};
  for(const q of game.allQuestions())records[q.id]={id:q.id,world:0,question:q.prompt,answer:'x',correct:false,score:0,attempts:3,mistakes:q.id==='L01'?[payload]:[],hints:0};
  game.state=game.restoreState({version:3,name:'Ana Perez',progress:[12,12,12,12],completed:[true,true,true,true],records,visitedLessons:[[],[],[],[]]});
  game.state.name=payload+' Perez';
  game.screen='map';
  game.render();
  const map=game.document.querySelector('#app').innerHTML;
  assert.equal(map.includes('<img src=x'),false);
  assert.equal(map.includes('&lt;img'),true);
  game.printReport();
  const printed=game.document.querySelector('#print-report').innerHTML;
  assert.equal(printed.includes('<img src=x'),false);
  assert.equal(printed.includes('&lt;img'),true);
});

test('claves extra en records no inflan el puntaje',()=>{
  const {game}=loadGame();
  game.state=game.makeState('Ana Perez',false);
  game.state.records.EXTRA={score:99,mistakes:['x'],hints:4};
  assert.equal(game.answeredCount(),0);
  assert.equal(game.score(),0);
  assert.equal(game.errorsCount(),0);
});
