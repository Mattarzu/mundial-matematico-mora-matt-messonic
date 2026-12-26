import fs from 'node:fs';
import path from 'node:path';

export class PathSafetyError extends Error{
  constructor(message,code='EPATH'){
    super(message);
    this.name='PathSafetyError';
    this.code=code;
  }
}

const O_RDONLY=fs.constants.O_RDONLY;
const O_WRONLY=fs.constants.O_WRONLY;
const O_CREAT=fs.constants.O_CREAT;
const O_NOFOLLOW=fs.constants.O_NOFOLLOW??0;
const O_NONBLOCK=fs.constants.O_NONBLOCK??0;

function hasNul(value){
  return String(value).includes('\0');
}

function splitSegments(input){
  return String(input).split(/[\\/]+/).filter(Boolean);
}

export function resolveRoot(rootPath){
  if(rootPath==null||rootPath==='')throw new PathSafetyError('missing root path','EINVAL');
  if(hasNul(rootPath))throw new PathSafetyError('root path contains NUL','EINVAL');
  const resolved=path.resolve(String(rootPath));
  let st;
  try{st=fs.lstatSync(resolved)}catch{
    throw new PathSafetyError(`root does not exist: ${resolved}`,'ENOENT');
  }
  if(st.isSymbolicLink())throw new PathSafetyError(`root is a symlink: ${resolved}`,'ESYMLINK');
  if(!st.isDirectory())throw new PathSafetyError(`root is not a directory: ${resolved}`,'ENOTDIR');
  const real=fs.realpathSync(resolved);
  if(real!==resolved)throw new PathSafetyError(`root canonical path mismatch: ${resolved}`,'EPATH');
  return real;
}

function assertInsideRoot(realPath,rootReal){
  const prefix=rootReal.endsWith(path.sep)?rootReal:rootReal+path.sep;
  if(realPath!==rootReal&&!realPath.startsWith(prefix)){
    throw new PathSafetyError(`path escapes allowed root: ${realPath}`,'EPATH');
  }
}

function walkNoSymlink(absolutePath,rootReal,{mustExist}){
  const relative=path.relative(rootReal,absolutePath);
  if(relative.startsWith('..')||path.isAbsolute(relative)){
    throw new PathSafetyError(`path traversal rejected: ${absolutePath}`,'EPATH');
  }
  const parts=relative===''?[]:relative.split(path.sep);
  let current=rootReal;
  for(let i=0;i<parts.length;i++){
    current=path.join(current,parts[i]);
    let st;
    try{st=fs.lstatSync(current)}catch(err){
      if(!mustExist&&i===parts.length-1&&err&&err.code==='ENOENT')return {exists:false,path:current};
      throw new PathSafetyError(`path not readable: ${current}`,'ENOENT');
    }
    if(st.isSymbolicLink())throw new PathSafetyError(`symlink rejected: ${current}`,'ESYMLINK');
  }
  return {exists:true,path:absolutePath};
}

export function assertSafeUserPath(userPath,rootReal,{mustExist=true}={}){
  if(userPath==null||String(userPath).trim()==='')throw new PathSafetyError('empty path','EINVAL');
  if(hasNul(userPath))throw new PathSafetyError('path contains NUL','EINVAL');
  const raw=String(userPath);
  if(splitSegments(raw).includes('..'))throw new PathSafetyError(`path traversal rejected: ${raw}`,'EPATH');
  const absolute=path.resolve(rootReal,raw);
  assertInsideRoot(absolute,rootReal);
  const walked=walkNoSymlink(absolute,rootReal,{mustExist});
  if(walked.exists){
    const real=fs.realpathSync(absolute);
    assertInsideRoot(real,rootReal);
    if(real!==absolute)throw new PathSafetyError(`canonical path mismatch: ${raw}`,'EPATH');
  }else{
    const parent=path.dirname(absolute);
    assertInsideRoot(parent,rootReal);
    walkNoSymlink(parent,rootReal,{mustExist:true});
    const parentReal=fs.realpathSync(parent);
    assertInsideRoot(parentReal,rootReal);
  }
  return absolute;
}

function openNoFollow(absolutePath,flags,mode){
  try{
    return fs.openSync(absolutePath,flags|(O_NOFOLLOW||0),mode);
  }catch(err){
    if(err&&(err.code==='ELOOP'||err.code==='EMLINK')){
      throw new PathSafetyError(`symlink rejected: ${absolutePath}`,'ESYMLINK');
    }
    throw err;
  }
}

export function readSafeFile(userPath,rootReal){
  const absolute=assertSafeUserPath(userPath,rootReal,{mustExist:true});
  const st=fs.lstatSync(absolute);
  if(st.isSymbolicLink())throw new PathSafetyError(`symlink rejected: ${absolute}`,'ESYMLINK');
  if(!st.isFile())throw new PathSafetyError(`not a regular file: ${absolute}`,'EINVAL');
  const fd=openNoFollow(absolute,O_RDONLY);
  try{
    const real=fs.realpathSync(absolute);
    assertInsideRoot(real,rootReal);
    if(real!==absolute)throw new PathSafetyError(`canonical path mismatch: ${absolute}`,'EPATH');
    return fs.readFileSync(fd,'utf8');
  }finally{
    fs.closeSync(fd);
  }
}

function identityKey(st){
  return `${st.dev}:${st.ino}`;
}

function identityOfProtectedFile(userPath,rootReal){
  const absolute=assertSafeUserPath(userPath,rootReal,{mustExist:true});
  const fd=openNoFollow(absolute,O_RDONLY|O_NONBLOCK);
  try{
    const st=fs.fstatSync(fd);
    if(!st.isFile())throw new PathSafetyError(`input is not a regular file: ${absolute}`,'EINVAL');
    return identityKey(st);
  }finally{
    fs.closeSync(fd);
  }
}

export function writeSafeFile(userPath,contents,rootReal,options={}){
  const protectedPaths=Array.isArray(options.protectedPaths)?options.protectedPaths:[];
  const protectedIds=new Set();
  for(const inputPath of protectedPaths)protectedIds.add(identityOfProtectedFile(inputPath,rootReal));

  const absolute=assertSafeUserPath(userPath,rootReal,{mustExist:false});
  if(fs.existsSync(absolute)){
    const lst=fs.lstatSync(absolute);
    if(lst.isSymbolicLink())throw new PathSafetyError(`symlink rejected: ${absolute}`,'ESYMLINK');
    if(!lst.isFile())throw new PathSafetyError(`not a regular file: ${absolute}`,'EINVAL');
  }
  const flags=O_WRONLY|O_CREAT|O_NONBLOCK;
  const fd=openNoFollow(absolute,flags,0o644);
  try{
    const st=fs.fstatSync(fd);
    if(!st.isFile())throw new PathSafetyError(`--out is not a regular file: ${absolute}`,'EINVAL');
    if(st.nlink>1)throw new PathSafetyError(`--out has extra hard links: ${absolute}`,'EMLINK');
    if(protectedIds.has(identityKey(st))){
      throw new PathSafetyError(`--out aliases an input file: ${absolute}`,'EPATH');
    }
    fs.ftruncateSync(fd,0);
    fs.writeFileSync(fd,contents);
  }finally{
    fs.closeSync(fd);
  }
  return absolute;
}
