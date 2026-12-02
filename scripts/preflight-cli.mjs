import {validateDemoDeployment} from './demo-preflight.mjs';
import {statSync} from 'node:fs';
try{
 const info=validateDemoDeployment(process.env);
 if(process.platform!=='win32'&&(statSync('.env').mode&0o077))throw Error('Restringe los permisos de .env a 600');
 console.log(JSON.stringify({status:'PASS',...info}));
}catch(error){console.error('Preflight FAIL: '+error.message);process.exitCode=1}
