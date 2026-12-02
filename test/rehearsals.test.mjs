import test from 'node:test';
import assert from 'node:assert/strict';
import { createRehearsals } from '../src/rehearsals.mjs';

test('los ensayos tienen inventario independiente y un reinicio invalida el anterior', t => {
  const pool=createRehearsals();t.after(()=>pool.clear());
  const a=pool.start(),b=pool.start();
  const one=pool.acquire(a.token),two=pool.acquire(b.token);
  try{
    const lot=one.core.lots()[0];
    assert.notEqual(lot.id,two.core.lots()[0].id);
    one.core.reserve(lot.id,2,'demo');
    assert.equal(one.core.lots()[0].available,78);
    assert.equal(two.core.lots()[0].available,80);
  }finally{one.release();two.release()}
  const renewed=pool.start(a.token);
  assert.throws(()=>pool.acquire(a.token),{status:410});
  const next=pool.acquire(renewed.token);
  try{assert.equal(next.core.lots()[0].available,80)}finally{next.release()}
});

test('la expiración rechaza solicitudes nuevas y deja terminar una escritura en curso', t => {
  let now=0;
  const pool=createRehearsals({clock:()=>now,ttlMs:100,maxActive:1,maxWrites:1});t.after(()=>pool.clear());
  const a=pool.start();const handle=pool.acquire(a.token,true);
  assert.throws(()=>pool.acquire(a.token,true),{status:429});
  now=100;pool.sweep();
  assert.throws(()=>pool.acquire(a.token),{status:410});
  assert.throws(()=>pool.start(),{status:429});
  assert.equal(handle.core.lots()[0].available,80);
  handle.release();
  assert.throws(()=>handle.core.lots(),/not open/);
  assert.doesNotThrow(()=>pool.start());
});

test('el límite global cuenta solo los arranques recientes', t => {
  let now=0;
  const pool=createRehearsals({clock:()=>now,maxStarts:1});t.after(()=>pool.clear());
  const a=pool.start();pool.end(a.token);
  assert.throws(()=>pool.start(),{status:429});
  now=60_000;assert.doesNotThrow(()=>pool.start());
});
