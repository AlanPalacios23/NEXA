import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createCore } from '../src/core.mjs';

test('publicar con la misma clave después de reiniciar recupera un lote único', () => {
  const folder = mkdtempSync(join(tmpdir(),'nexa-publish-'));
  const path = join(folder,'demo.sqlite');
  const payload = {name:'Bollos',price:2500,cost:1000,capacity:30,usual:35,pickup:'17:00',requestKey:'c'.repeat(64)};
  let core;
  try {
    core=createCore(path,{storageMode:'demo'});
    const original=core.addLot(payload);
    core.db.close();core=undefined;
    core=createCore(path,{storageMode:'demo'});
    assert.equal(core.addLot({...payload,name:' Bollos '}),original);
    assert.throws(()=>core.addLot({...payload,cost:1100}),{status:409});
    assert.equal(core.lots().length,1);
    core.closeLot(original,{produced:0,walkin:0,waste:0});
    assert.equal(core.addLot(payload),original);
    assert.equal(core.lots()[0].closed,true);
    assert.notEqual(core.addLot({...payload,requestKey:'d'.repeat(64)}),original);
  } finally {
    core?.db.close();
    rmSync(folder,{recursive:true,force:true});
  }
});

test('una base existente recibe la tabla nueva sin perder registros previos', () => {
  const folder=mkdtempSync(join(tmpdir(),'nexa-publish-upgrade-'));
  const path=join(folder,'demo.sqlite');
  const seed={name:'Lote anterior',price:2000,cost:1000,capacity:10,usual:10,pickup:'16:00'};
  let core;
  try {
    core=createCore(path,{storageMode:'demo'});
    const id=core.addLot(seed);
    core.db.exec('DROP TABLE lot_creation_requests');
    core.db.close();core=undefined;
    core=createCore(path,{storageMode:'demo'});
    assert.deepEqual(core.lots().map(lot=>lot.id),[id]);
    const next={...seed,name:'Lote nuevo',requestKey:'e'.repeat(64)};
    assert.equal(core.addLot(next),core.addLot(next));
    assert.equal(core.lots().length,2);
  } finally {
    core?.db.close();
    rmSync(folder,{recursive:true,force:true});
  }
});
