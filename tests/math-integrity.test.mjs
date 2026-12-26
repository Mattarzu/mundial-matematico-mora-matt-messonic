import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {answersEqual,canonicalAnswer,exactNumericEqual,parseExactNumber} from '../lib/math-integrity/exact.mjs';
import crypto from 'node:crypto';
import {digestOf,sha256Hex} from '../lib/math-integrity/canonical.mjs';
import {escapeHtml,renderHtml,renderJson} from '../lib/math-integrity/report.mjs';
import {verifyAll,verifyBank} from '../lib/math-integrity/verify.mjs';
import {loadBankDocument} from '../lib/math-integrity/load.mjs';
import {diffBaseline} from '../lib/math-integrity/baseline.mjs';
import {readSafeFile,PathSafetyError} from '../lib/math-integrity/path-safety.mjs';

const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const FIXTURES=path.join(ROOT,'tests/fixtures/math-integrity');
const CLI=path.join(ROOT,'tools/verify-math-integrity.mjs');

function readFixture(name){
  return JSON.parse(fs.readFileSync(path.join(FIXTURES,name),'utf8'));
}

function runCli(args,{cwd=ROOT}={}){
  return spawnSync(process.execPath,[CLI,...args],{cwd,encoding:'utf8'});
}

test('exact numeric comparison rejects NaN and avoids float drift',()=>{
  assert.equal(parseExactNumber('NaN').ok,false);
  assert.equal(parseExactNumber(Number.NaN).ok,false);
  assert.equal(parseExactNumber('1,25').canonical,'1.25');
  assert.equal(exactNumericEqual('1,250','1.25'),true);
  assert.equal(exactNumericEqual('1.250','1250'),true);
  assert.equal(exactNumericEqual(0.1+0.2,0.3),false);
  assert.equal(exactNumericEqual('0.3','0.30'),true);
  assert.equal(exactNumericEqual('1.000 m','1000'),true);
  assert.equal(answersEqual('8 cm','8 cm'),true);
  assert.equal(answersEqual('8 cm','8 mm'),false);
  assert.equal(canonicalAnswer('8 cm'),'8 cm');
});

test('valid fixture bank and official banks pass verification',()=>{
  const bank=loadBankDocument(readFixture('valid-bank.json'),'valid-bank');
  const result=verifyBank(bank);
  assert.equal(result.ok,true,JSON.stringify(result.violations));
  const official=runCli(['--format','json']);
  assert.equal(official.status,0,official.stderr);
  const report=JSON.parse(official.stdout);
  assert.equal(report.ok,true);
  assert.equal(report.summary.questions,408);
  assert.match(report.digest,/^[a-f0-9]{64}$/);
});

test('wrong answers and NaN answers are violations',()=>{
  const wrong=verifyBank(loadBankDocument(readFixture('wrong-answer.json')));
  assert.equal(wrong.ok,false);
  assert.equal(wrong.violations.some(v=>v.code==='ANSWER_MISMATCH'),true);
  const nan=verifyBank(loadBankDocument(readFixture('nan-answer.json')));
  assert.equal(nan.ok,false);
  assert.equal(nan.violations.some(v=>v.code==='NAN_ANSWER'),true);
});

test('duplicate multiple-choice options are rejected',()=>{
  const result=verifyBank(loadBankDocument(readFixture('duplicate-options.json')));
  assert.equal(result.ok,false);
  assert.equal(result.violations.some(v=>v.code==='DUPLICATE_OPTIONS'),true);
});

test('NaN and out-of-bounds session scores or timers fail',()=>{
  const bank=loadBankDocument(readFixture('valid-bank.json'));
  const nan=verifyAll({banks:[bank],session:readFixture('nan-score-session.json')});
  assert.equal(nan.ok,false);
  assert.equal(nan.violations.some(v=>v.code==='NAN_SCORE'),true);
  const oob=verifyAll({banks:[bank],session:readFixture('oob-score-session.json')});
  assert.equal(oob.ok,false);
  assert.equal(oob.violations.some(v=>v.code==='SCORE_BOUNDS'),true);
  assert.equal(oob.violations.some(v=>v.code==='TIMER_BOUNDS'),true);
  const ok=verifyAll({banks:[bank],session:readFixture('valid-session.json')});
  assert.equal(ok.ok,true,JSON.stringify(ok.violations));
});

test('baseline diff detects newly broken questions, answer mismatches and tier regressions',()=>{
  const valid=verifyAll({banks:[loadBankDocument(readFixture('valid-bank.json'))]});
  const baseline=JSON.parse(renderJson(valid));
  const broken=verifyAll({banks:[loadBankDocument(readFixture('wrong-answer.json'))]});
  const brokenDiff=diffBaseline(JSON.parse(renderJson(broken)),baseline);
  assert.equal(brokenDiff.ok,false);
  assert.equal(brokenDiff.regressions.some(r=>r.code==='NEWLY_BROKEN'),true);
  assert.equal(brokenDiff.regressions.some(r=>r.code==='ANSWER_REGRESSION'),true);

  const changed=readFixture('valid-bank.json');
  changed.questions[0].answer=4;
  changed.questions[0].expected=4;
  const same=JSON.parse(renderJson(verifyAll({banks:[loadBankDocument(changed)]})));
  assert.equal(diffBaseline(same,baseline).ok,true);

  const mutated=readFixture('valid-bank.json');
  mutated.questions[0].answer=8;
  mutated.questions[0].expected=8;
  const mutatedReport=JSON.parse(renderJson(verifyAll({banks:[loadBankDocument(mutated)]})));
  const answerDiff=diffBaseline(mutatedReport,baseline);
  assert.equal(answerDiff.regressions.some(r=>r.code==='ANSWER_REGRESSION'),true);

  const unbalanced=JSON.parse(renderJson(verifyAll({banks:[loadBankDocument(readFixture('unbalanced-bank.json'))]})));
  const tierDiff=diffBaseline(unbalanced,baseline);
  assert.equal(tierDiff.regressions.some(r=>r.code==='TIER_BALANCE_REGRESSION'),true);
});

test('symlink and path-traversal inputs are rejected',()=>{
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'math-integrity-'));
  try{
    const realFile=path.join(tmp,'bank.json');
    fs.writeFileSync(realFile,fs.readFileSync(path.join(FIXTURES,'valid-bank.json')));
    const link=path.join(tmp,'bank-link.json');
    fs.symlinkSync(realFile,link);
    assert.throws(()=>readSafeFile('bank-link.json',tmp),PathSafetyError);
    const traversal=runCli(['--root',tmp,'--bank','../valid-bank.json']);
    assert.equal(traversal.status,2);
    const symlinkCli=runCli(['--root',tmp,'--bank','bank-link.json']);
    assert.equal(symlinkCli.status,2);
    const ok=runCli(['--root',tmp,'--bank','bank.json']);
    assert.equal(ok.status,0,ok.stderr+ok.stdout);
  }finally{
    fs.rmSync(tmp,{recursive:true,force:true});
  }
});

test('HTML reports escape XSS payloads and include no external assets or scripts',()=>{
  const report=verifyAll({banks:[loadBankDocument(readFixture('xss-bank.json'))]});
  const html=renderHtml(report);
  assert.equal(html.includes('<script>alert(1)</script>'),false);
  assert.equal(html.includes('<img src=x'),false);
  assert.equal(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'),true);
  assert.equal(html.includes('&lt;img src=x onerror=alert(1)&gt;'),true);
  assert.equal(/<script[\s>]/i.test(html),false);
  assert.equal(/https?:\/\//i.test(html),false);
  assert.equal(/<img[\s>]/i.test(html),false);
  assert.equal(escapeHtml(`&<>"'`), '&amp;&lt;&gt;&quot;&#39;');
});

test('canonical SHA-256 digests are deterministic',()=>{
  const first=runCli(['--bank','tests/fixtures/math-integrity/valid-bank.json','--format','json']);
  const second=runCli(['--bank','tests/fixtures/math-integrity/valid-bank.json','--format','json']);
  assert.equal(first.status,0,first.stderr);
  assert.equal(second.status,0,second.stderr);
  const a=JSON.parse(first.stdout);
  const b=JSON.parse(second.stdout);
  assert.equal(a.digest,b.digest);
  const body={...a};
  delete body.digest;
  assert.equal(digestOf(body),a.digest);
  assert.equal(sha256Hex(first.stdout),sha256Hex(second.stdout));
});

test('CLI exit codes distinguish pass, violation and invalid input',()=>{
  const pass=runCli(['--bank','tests/fixtures/math-integrity/valid-bank.json','--session','tests/fixtures/math-integrity/valid-session.json']);
  assert.equal(pass.status,0,pass.stderr);
  const violation=runCli(['--bank','tests/fixtures/math-integrity/wrong-answer.json']);
  assert.equal(violation.status,1);
  const invalid=runCli(['--format','xml']);
  assert.equal(invalid.status,2);
  const missing=runCli(['--bank','tests/fixtures/math-integrity/does-not-exist.json']);
  assert.equal(missing.status,2);

  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'math-integrity-cli-'));
  try{
    fs.writeFileSync(path.join(tmp,'valid-bank.json'),fs.readFileSync(path.join(FIXTURES,'valid-bank.json')));
    fs.writeFileSync(path.join(tmp,'wrong-answer.json'),fs.readFileSync(path.join(FIXTURES,'wrong-answer.json')));
    const made=runCli(['--root',tmp,'--bank','valid-bank.json','--format','json','--out','baseline.json']);
    assert.equal(made.status,0,made.stderr);
    const clean=runCli(['--root',tmp,'--bank','valid-bank.json','--baseline','baseline.json','--fail-on-regression']);
    assert.equal(clean.status,0,clean.stderr+clean.stdout);
    const drifted=runCli(['--root',tmp,'--bank','wrong-answer.json','--baseline','baseline.json','--fail-on-regression','--format','markdown']);
    assert.equal(drifted.status,1);
    assert.match(drifted.stdout,/ANSWER_REGRESSION|NEWLY_BROKEN|MISSING_QUESTION|FAIL/);
  }finally{
    fs.rmSync(tmp,{recursive:true,force:true});
  }
});

function fileSha256(filePath){
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

test('--out refuses to overwrite bank, session, or baseline via same path or hard link',()=>{
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'math-integrity-out-'));
  try{
    const bankPath=path.join(tmp,'valid-bank.json');
    const sessionPath=path.join(tmp,'valid-session.json');
    fs.writeFileSync(bankPath,fs.readFileSync(path.join(FIXTURES,'valid-bank.json')));
    fs.writeFileSync(sessionPath,fs.readFileSync(path.join(FIXTURES,'valid-session.json')));
    const made=runCli(['--root',tmp,'--bank','valid-bank.json','--format','json','--out','baseline.json']);
    assert.equal(made.status,0,made.stderr);
    const baselinePath=path.join(tmp,'baseline.json');

    const cases=[
      {label:'bank-same-path',args:['--root',tmp,'--bank','valid-bank.json','--out','valid-bank.json'],file:bankPath},
      {label:'session-same-path',args:['--root',tmp,'--bank','valid-bank.json','--session','valid-session.json','--out','valid-session.json'],file:sessionPath},
      {label:'baseline-same-path',args:['--root',tmp,'--bank','valid-bank.json','--baseline','baseline.json','--out','baseline.json'],file:baselinePath}
    ];

    fs.linkSync(bankPath,path.join(tmp,'bank-hardlink.json'));
    fs.linkSync(sessionPath,path.join(tmp,'session-hardlink.json'));
    fs.linkSync(baselinePath,path.join(tmp,'baseline-hardlink.json'));
    cases.push(
      {label:'bank-hardlink',args:['--root',tmp,'--bank','valid-bank.json','--out','bank-hardlink.json'],file:bankPath},
      {label:'session-hardlink',args:['--root',tmp,'--bank','valid-bank.json','--session','valid-session.json','--out','session-hardlink.json'],file:sessionPath},
      {label:'baseline-hardlink',args:['--root',tmp,'--bank','valid-bank.json','--baseline','baseline.json','--out','baseline-hardlink.json'],file:baselinePath}
    );

    for(const item of cases){
      const before=fileSha256(item.file);
      const result=runCli(item.args);
      assert.equal(result.status,2,`${item.label}: ${result.stderr||result.stdout}`);
      assert.equal(fileSha256(item.file),before,`${item.label} input was modified`);
    }
  }finally{
    fs.rmSync(tmp,{recursive:true,force:true});
  }
});
