import {randomBytes,createHash,timingSafeEqual} from 'node:crypto';
import {fail} from './core.mjs';
const hash=value=>createHash('sha256').update(value).digest('hex');
export function createMerchantSessions(secret,{clock=Date.now,ttl=8*60*60*1000,maxSessions=32}={}){
 const expected=Buffer.from(hash(secret),'hex'),sessions=new Map();let failures=0,windowStart=clock();
 function sweep(){const now=clock();for(const [key,end] of sessions)if(end<=now)sessions.delete(key)}
 function login(credential){
  const now=clock();if(now-windowStart>=60000){failures=0;windowStart=now}
  if(failures>=10)throw fail(429,'Demasiados intentos. Espera un minuto.');
  if(typeof credential!=='string'||credential.length>1024||!timingSafeEqual(Buffer.from(hash(credential),'hex'),expected)){failures++;throw fail(401,'Credencial comercial incorrecta')}
  sweep();if(sessions.size>=maxSessions)throw fail(429,'Límite de sesiones comerciales activas');
  const token=randomBytes(32).toString('hex'),expires=now+ttl;sessions.set(hash(token),expires);return {token,expires};
 }
 function keyFor(token){return typeof token==='string'&&/^[a-f0-9]{64}$/.test(token)?hash(token):null}
 function valid(token){sweep();const k=keyFor(token);return !!k&&sessions.has(k)}
 function logout(token){const k=keyFor(token);if(k)sessions.delete(k)}
 return {login,valid,logout};
}
