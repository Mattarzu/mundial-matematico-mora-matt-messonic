import crypto from 'node:crypto';
import {sortValue,stableStringify} from './exact.mjs';

export function canonicalJson(value){
  return `${stableStringify(value)}\n`;
}

export function sha256Hex(text){
  return crypto.createHash('sha256').update(text,'utf8').digest('hex');
}

export function digestOf(value){
  return sha256Hex(canonicalJson(value));
}

export function withDigest(report){
  const body=sortValue({...report});
  delete body.digest;
  const digest=digestOf(body);
  return {...body,digest};
}
