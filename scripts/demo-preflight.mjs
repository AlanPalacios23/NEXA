import {paymentConfig} from '../src/payment-config.mjs';
import {resolve} from 'node:path';
export function validateDemoDeployment(env){
 if(env.PAYMENT_MODE!=='demo'||env.PUBLIC_DEMO!=='1')throw Error('La publicación requiere PAYMENT_MODE=demo y PUBLIC_DEMO=1');
 const c=paymentConfig(env);
 if(c.host!=='127.0.0.1'||(env.PORT||'18300')!=='18300')throw Error('Usa el puerto 18300 en loopback y un proxy HTTPS');
 if(resolve(c.dbPath)!==resolve('data/demo.sqlite'))throw Error('La demo pública usa únicamente data/demo.sqlite');
 if(Object.keys(env).some(k=>k.startsWith('PEY_')&&env[k]))throw Error('No mezclar credenciales de Pey con la demo pública');
 return {mode:c.mode,host:c.host,port:18300,realPaymentsEnabled:false};
}
