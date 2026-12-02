import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,rmSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import {createCore} from '../src/core.mjs';
const script=fileURLToPath(new URL('../scripts/backup-demo.mjs',import.meta.url));
function setup(t,mode){const dir=mkdtempSync(join(tmpdir(),'nexa-backup-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));mkdirSync(join(dir,'data'));const c=createCore(join(dir,'data','demo.sqlite'),{storageMode:mode,pilotOnly:mode==='pey'});t.after(()=>c.db.close());return {dir,c}}
test('backup consistente conserva escrituras WAL y supera quick_check',t=>{const {dir,c}=setup(t,'demo');const id=c.addLot({name:'Pan',price:100,cost:40,capacity:10,usual:10,pickup:'16:00'});const o=c.reserve(id,2,'demo');c.attach(o.id,'demo-qr');const run=spawnSync(process.execPath,[script],{cwd:dir,encoding:'utf8'});assert.equal(run.status,0,run.stderr);const files=readdirSync(join(dir,'backups'));assert.equal(files.length,1);const copy=new DatabaseSync(join(dir,'backups',files[0]),{readOnly:true});try{assert.equal(copy.prepare('PRAGMA quick_check').get().quick_check,'ok');assert.equal(copy.prepare('SELECT qty FROM orders WHERE id=?').get(o.id).qty,2)}finally{copy.close()}});
test('backup demo rechaza una base marcada Pey',t=>{const {dir}=setup(t,'pey');const run=spawnSync(process.execPath,[script],{cwd:dir,encoding:'utf8'});assert.notEqual(run.status,0);assert.match(run.stderr,/no está identificada como demo/);assert.deepEqual(readdirSync(join(dir,'backups')),[])});
