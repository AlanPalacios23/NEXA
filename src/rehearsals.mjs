import { createHash, randomBytes } from 'node:crypto';
import { createCore, fail } from './core.mjs';

const digest = token => typeof token === 'string' && /^[a-f0-9]{64}$/.test(token)
  ? createHash('sha256').update(token).digest('hex') : '';

export function createRehearsals({ clock = Date.now, ttlMs = 20 * 60_000, maxActive = 32, maxStarts = 24, maxWrites = 80 } = {}) {
  const active = new Map(), open = new Set();
  let starts = [];
  function close(entry) {
    if (open.delete(entry)) entry.core.db.close();
  }
  function retire(entry) {
    active.delete(entry.key);
    if (!entry.inUse) close(entry);
  }
  function sweep() {
    const now = clock();
    for (const entry of active.values()) if (entry.expiresAt <= now) retire(entry);
  }
  function start(previous) {
    sweep();
    const now = clock();
    starts = starts.filter(at => now - at < 60_000);
    if (starts.length >= maxStarts) throw fail(429,'Hay muchos ensayos nuevos. Intenta en un minuto.');
    const old = active.get(digest(previous));
    if (open.size >= maxActive && (!old || old.inUse)) throw fail(429,'La demo está ocupada. Intenta en unos minutos.');
    if (old) retire(old);
    const token = randomBytes(32).toString('hex');
    const core = createCore(':memory:', { clock, storageMode:'demo' });
    try {
      core.addLot({name:'Conchas artesanales',price:2500,cost:1000,capacity:80,usual:100,pickup:'Mañana · 16:00'});
    } catch (error) {
      core.db.close();
      throw error;
    }
    const entry = {key:digest(token),expiresAt:now+ttlMs,core,inUse:0,writes:0};
    active.set(entry.key,entry);open.add(entry);starts.push(now);
    return {token,expiresAt:entry.expiresAt};
  }
  function acquire(token, write = false) {
    sweep();
    const entry = active.get(digest(token));
    if (!entry) throw fail(410,'Este ensayo terminó. Inicia uno nuevo para seguir.');
    if (write && entry.writes >= maxWrites) throw fail(429,'Este ensayo alcanzó su límite. Inicia uno nuevo para seguir.');
    if (write) entry.writes++;
    entry.inUse++;
    let held = true;
    return { core:entry.core, expiresAt:entry.expiresAt, release() {
      if (!held) return;
      held = false;
      if (--entry.inUse === 0 && !active.has(entry.key)) close(entry);
    }};
  }
  return {start,acquire,sweep,end(token) {
    const entry=active.get(digest(token));
    if(entry)retire(entry);
  },clear() {
    for(const entry of active.values())retire(entry);
  }};
}
