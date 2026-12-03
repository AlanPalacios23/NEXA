import {DatabaseSync} from 'node:sqlite';
import {existsSync,mkdirSync,chmodSync} from 'node:fs';
import {resolve} from 'node:path';
const source=resolve('data/demo.sqlite');
if(!existsSync(source))throw Error('No existe la base demo');
const target=resolve('backups','demo-'+new Date().toISOString().replace(/[:.]/g,'-')+'.sqlite');
process.umask(0o077);mkdirSync('backups',{recursive:true,mode:0o700});
const db=new DatabaseSync(source);
try{
 db.exec('PRAGMA busy_timeout=5000');
 const mode=db.prepare('SELECT mode FROM instance_identity WHERE slot=1').get()?.mode;
 if(mode!=='demo')throw Error('La base no está identificada como demo');
 db.prepare('VACUUM INTO ?').run(target);
 if(process.platform!=='win32')chmodSync(target,0o600);
 const copy=new DatabaseSync(target,{readOnly:true});try{const row=copy.prepare('PRAGMA quick_check').get();if(row.quick_check!=='ok')throw Error('Verificación de respaldo fallida')}finally{copy.close()}
 console.log('Respaldo demo verificado: '+target);
}finally{db.close()}
