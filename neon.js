/* Keeps a copy of the data file in Neon (Postgres), so free hosting can't lose it. */
const fs=require('fs'),{Pool}=require('pg');
const FILE=process.env.DATA||'data.json';
const pool=new Pool({connectionString:process.env.DATABASE_URL,max:1});pool.on('error',e=>console.error('Neon:',e.message));
let last='',busy=Promise.resolve();
async function upload(){let text;try{text=fs.readFileSync(FILE,'utf8')}catch{return}if(text===last)return;
 await pool.query('insert into relay_data(id,body) values(1,$1) on conflict(id) do update set body=$1',[text]);last=text}
global.saveRemote=()=>busy=busy.then(upload).catch(e=>console.error('Neon save failed:',e.message));
(async()=>{
 await pool.query('create table if not exists relay_data(id int primary key,body text not null)');
 const{rows}=await pool.query('select body from relay_data where id=1');
 if(rows[0]){last=rows[0].body;fs.writeFileSync(FILE,last)}
 global.neonReady=true;delete require.cache[require.resolve('./server.js')];require('./server.js');
 setInterval(global.saveRemote,3000);
})().catch(e=>{console.error('Could not load data from Neon, so Relay did not start:',e.message);process.exit(1)});
