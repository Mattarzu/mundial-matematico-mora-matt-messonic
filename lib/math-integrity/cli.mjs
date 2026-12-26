import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {diffBaseline} from './baseline.mjs';
import {LoadError,loadBankFile,loadBaselineFile,loadOfficialBanks,loadSessionFile} from './load.mjs';
import {PathSafetyError,resolveRoot,writeSafeFile} from './path-safety.mjs';
import {finalizeReport,renderReport} from './report.mjs';
import {EXIT_INVALID,EXIT_OK,EXIT_VIOLATION,verifyAll} from './verify.mjs';

const FORMATS=new Set(['json','markdown','md','html']);

export function defaultRepoRoot(){
  return path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
}

function usage(){
  return `Usage: node tools/verify-math-integrity.mjs [options]

Verify math challenge banks and tournament sessions offline.

Options:
  --root <dir>              Allowed filesystem root (default: repository root)
  --bank <file>             JSON/HTML bank to verify (repeatable). Default: official repo banks
  --session <file>          Tournament/session JSON with scores and timers
  --baseline <file>         Previous JSON report used for regression diff
  --fail-on-regression      Exit 1 when baseline regressions are found
  --format json|markdown|html
  --out <file>              Write the report instead of stdout
  --help                    Show this help

Exit codes: 0 clean/pass, 1 violation/regression, 2 invalid input
`;
}

export function parseArgs(argv){
  const opts={
    root:null,
    banks:[],
    session:null,
    baseline:null,
    failOnRegression:false,
    format:'json',
    out:null,
    help:false
  };
  for(let i=0;i<argv.length;i++){
    const arg=argv[i];
    const need=()=>{
      const value=argv[++i];
      if(value==null||value.startsWith('--'))throw new Error(`missing value for ${arg}`);
      return value;
    };
    switch(arg){
      case '--root':opts.root=need();break;
      case '--bank':opts.banks.push(need());break;
      case '--session':opts.session=need();break;
      case '--baseline':opts.baseline=need();break;
      case '--fail-on-regression':opts.failOnRegression=true;break;
      case '--format':opts.format=need();break;
      case '--out':opts.out=need();break;
      case '--help':
      case '-h':opts.help=true;break;
      default:
        throw new Error(`unknown argument: ${arg}`);
    }
  }
  if(!FORMATS.has(opts.format))throw new Error(`invalid format: ${opts.format}`);
  return opts;
}

function invalid(message,stderr=process.stderr){
  stderr.write(`${message}\n`);
  return EXIT_INVALID;
}

export function runCli(argv,{stdout=process.stdout,stderr=process.stderr}={}){
  let opts;
  try{opts=parseArgs(argv)}catch(err){
    return invalid(err.message,stderr);
  }
  if(opts.help){
    stdout.write(usage());
    return EXIT_OK;
  }
  let rootReal;
  try{
    rootReal=resolveRoot(opts.root||defaultRepoRoot());
  }catch(err){
    return invalid(err.message,stderr);
  }
  try{
    const banks=[];
    const protectedPaths=[];
    if(opts.banks.length){
      for(const bankPath of opts.banks){
        banks.push(loadBankFile(bankPath,rootReal));
        protectedPaths.push(bankPath);
      }
    }else{
      const official=loadOfficialBanks(rootReal);
      banks.push(official.mundial,official.mateaventuraHtml,official.mateaventuraGs);
      protectedPaths.push('index.html','mateaventura-cordoba/Index.html','mateaventura-cordoba/Code.gs');
    }
    const session=opts.session?loadSessionFile(opts.session,rootReal):null;
    if(opts.session)protectedPaths.push(opts.session);
    const report=verifyAll({banks,session});
    if(opts.baseline){
      const baseline=loadBaselineFile(opts.baseline,rootReal);
      report.baselineDiff=diffBaseline(finalizeReport(report),baseline);
      protectedPaths.push(opts.baseline);
    }
    const rendered=renderReport(report,opts.format);
    if(opts.out)writeSafeFile(opts.out,rendered,rootReal,{protectedPaths});
    else stdout.write(rendered);
    if(!report.ok)return EXIT_VIOLATION;
    if(opts.failOnRegression&&report.baselineDiff&&!report.baselineDiff.ok)return EXIT_VIOLATION;
    return EXIT_OK;
  }catch(err){
    if(err instanceof PathSafetyError||err instanceof LoadError)return invalid(err.message,stderr);
    if(err&&(err.code==='ENOENT'||err.code==='EACCES'))return invalid(err.message,stderr);
    stderr.write(`${err&&err.stack?err.stack:err}\n`);
    return EXIT_INVALID;
  }
}

export function main(){
  const code=runCli(process.argv.slice(2));
  process.exitCode=code;
}
