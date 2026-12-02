// Production payment access is opt-in, restricted to a one-cent isolated pilot.
export function paymentConfig(env){
 const mode=env.PAYMENT_MODE||'demo',host=env.HOST||'127.0.0.1',merchant=env.MERCHANT_TOKEN||'local-demo-only';
 if(!['demo','pey'].includes(mode))throw Error('PAYMENT_MODE inválido');
 if((mode==='pey'||env.PUBLIC_DEMO==='1'||!['127.0.0.1','::1','localhost'].includes(host))&&merchant.length<32)throw Error('Configura MERCHANT_TOKEN aleatorio de 32+ caracteres');
 if(mode==='demo')return {mode,host,merchant,pilot:null,dbPath:env.DB_PATH||'data/demo.sqlite'};
 const pilot=env.PEY_PILOT_TOKEN||'';
 if(env.PEY_PILOT_APPROVAL!=='I_AUTHORIZE_ONE_CENT_PILOT'||pilot.length<32||pilot===merchant||!env.PEY_API_KEY||!env.PEY_API_KEY_ID||!env.PEY_WEBHOOK_SECRET||!env.PEY_BANK_ACCOUNT_ID||env.DB_PATH)throw Error('Cobros reales bloqueados: requiere aprobación explícita, cuenta autorizada, credenciales, token piloto distinto y BD aislada');
 return {mode,host,merchant,pilot,dbPath:'data/pey-pilot.sqlite'};
}
