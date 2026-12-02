const path=require('node:path');
module.exports={apps:[{name:'nexa-hackaton',cwd:__dirname,script:'src/server.mjs',interpreter:'node',node_args:'--env-file=.env',instances:1,exec_mode:'fork',autorestart:true,kill_timeout:36000,max_memory_restart:'256M',time:true,env:{HOST:'127.0.0.1',PORT:'18300',PAYMENT_MODE:'demo'}}]};
