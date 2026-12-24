const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto'),{WebSocketServer}=require('ws'),unfurl=require('./unfurl');
if(process.env.DATABASE_URL&&!global.neonReady){require('./neon.js');return}
const FILE=process.env.DATA||'data.json';
const PERMS=['admin','manageServer','manageRoles','manageChannels','manageMessages','manageNicknames','kick','ban','invite','send','attach','react','mentionEveryone','connect','speak','video','moveVoice'];
const BASE=['invite','send','attach','react','connect','speak','video'];

/* ---------- data (old data.json files are upgraded in place) ---------- */
let db={users:{},servers:{},msgs:[]};
try{db=JSON.parse(fs.readFileSync(FILE))}catch(e){if(e.code!=='ENOENT')throw e}
const own=(o,k)=>!!o&&Object.prototype.hasOwnProperty.call(o,k);
function upgradeServer(s){s.voice||=['Lounge'];s.roles||=[];s.memberRoles||={};s.everyone||=[...BASE];s.meta||={};s.bans||=[];s.timeouts||={};s.muted||=[];s.deafened||=[];s.nicks||={}}
function upgradeUser(u){u.friends||=[];u.requests||=[];u.blocked||=[];u.read||={};u.status||='online';u.since||=Date.now();u.favs||=[];u.tokens||=[]}
Object.values(db.servers).forEach(upgradeServer);Object.values(db.users).forEach(upgradeUser);
const hashPass=(p,salt)=>crypto.scryptSync(p,salt,32).toString('hex');
/* The old built-in Home server is gone. Every server people made is kept. A backup is saved first. */
let changed=false;
if(db.servers.home){
 if(fs.existsSync(FILE))fs.copyFileSync(FILE,FILE+'.before-relay');
 delete db.servers.home;db.msgs=db.msgs.filter(m=>!m.room.startsWith('home/'));changed=true}
/* forgot a password? start once with RESET=username:newpassword, then remove it */
if(process.env.RESET){const i=process.env.RESET.indexOf(':'),n=process.env.RESET.slice(0,i).toLowerCase(),p=process.env.RESET.slice(i+1);
 if(i>0&&own(db.users,n)&&p.length>=6){const u=db.users[n];u.salt=crypto.randomBytes(16).toString('hex');u.hash=hashPass(p,u.salt);u.tokens=[];changed=true;console.log('Password reset for '+n+'. Now remove the RESET setting.')}
 else console.log('RESET ignored. Use RESET=username:newpassword (6+ characters).')}
let timer=null;
const flush=()=>{clearTimeout(timer);timer=null;fs.writeFileSync(FILE+'.tmp',JSON.stringify(db));fs.renameSync(FILE+'.tmp',FILE)};
const save=()=>{timer||=setTimeout(flush,400)};
if(changed)flush();
for(const sig of['SIGINT','SIGTERM'])process.on(sig,async()=>{if(timer)flush();await global.saveRemote?.();process.exit(0)});

/* ---------- helpers ---------- */
const str=(v,n)=>String(v??'').trim().slice(0,n);
const hex=v=>/^#[0-9a-f]{6}$/i.test(v)?v:'';
const rid=(n=4)=>crypto.randomBytes(n).toString('hex');
const isImg=v=>typeof v==='string'&&/^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+\/]+=*$/.test(v);
const pic=v=>isImg(v)&&v.length<200000?v:'';
const slug=v=>str(v,24).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');
const vname=v=>str(v,24).replace(/[\/:]+/g,' ').trim();

/* ---------- permissions ---------- */
const isMember=(s,u)=>!s.bans.includes(u)&&(!s.members||s.members.includes(u));
const can=(id,u)=>own(db.servers,id)&&isMember(db.servers[id],u);
const rolesOf=(s,u)=>own(s.memberRoles,u)?s.roles.filter(r=>s.memberRoles[u].includes(r.id)):[];
function perms(s,u){
 if(s.owner===u)return new Set(PERMS);
 const p=new Set(s.everyone);rolesOf(s,u).forEach(r=>r.perms.forEach(x=>p.add(x)));
 return p.has('admin')?new Set(PERMS):p}
const has=(s,u,p)=>perms(s,u).has(p);
/* lower number = higher up. Owner is -1, people without roles are last. */
const rank=(s,u)=>{if(s.owner===u)return -1;const i=s.roles.findIndex(r=>own(s.memberRoles,u)&&s.memberRoles[u].includes(r.id));return i<0?s.roles.length:i};
const above=(s,a,b)=>rank(s,a)<rank(s,b);
const metaOf=(s,key)=>own(s.meta,key)?s.meta[key]:{};
function sees(s,u,key){const a=metaOf(s,key).allow;if(!a||!a.length||has(s,u,'admin'))return true;return rolesOf(s,u).some(r=>a.includes(r.id))}
const dmParts=room=>room.split(':').slice(1);
const dmName=(a,b)=>'dm:'+[a,b].sort().join(':');
function parse(room){const i=room.indexOf('/');if(i<0)return null;const id=room.slice(0,i),key=room.slice(i+1);return{id,key}}
function roomOk(room,u){
 if(room.startsWith('dm:')){const p=dmParts(room);if(p.length!==2||!p.includes(u))return false;const o=p[0]===u?p[1]:p[0];return db.users[u].friends.includes(o)}
 const r=parse(room);if(!r||!can(r.id,u))return false;const s=db.servers[r.id];
 const exists=r.key.startsWith('v:')?s.voice.includes(r.key.slice(2)):s.channels.includes(r.key);
 return exists&&sees(s,u,r.key)}
function canSend(room,u){
 if(!roomOk(room,u))return 'You cannot post there.';
 if(room.startsWith('dm:'))return '';
 const{id,key}=parse(room),s=db.servers[id];
 if(s.timeouts[u]>Date.now())return 'You are timed out for '+Math.ceil((s.timeouts[u]-Date.now())/60000)+' more min.';
 if(!has(s,u,'send'))return 'You do not have permission to send messages.';
 if(metaOf(s,key).readonly&&!has(s,u,'manageMessages'))return 'This channel is read-only.';
 return ''}

/* ---------- web server ---------- */
const TYPES={'download.html':'text/html','index.html':'text/html','style.css':'text/css','app.js':'text/javascript','call.js':'text/javascript','icons.js':'text/javascript','extras.js':'text/javascript','holiday.js':'text/javascript','emoji.js':'text/javascript','manifest.json':'application/manifest+json','logo.png':'image/png','icon-64.png':'image/png','icon-180.png':'image/png','icon-512.png':'image/png'};
const web=http.createServer((q,r)=>{
 const path0=q.url.split('?')[0];
 if(path0==='/download'){r.writeHead(302,{location:'/download.html'});return r.end()}
 if(path0==='/Relay-Setup.exe'){const u=process.env.EXE_URL;if(!u){r.writeHead(404,{'content-type':'text/plain'});return r.end('The installer is not uploaded yet.')}r.writeHead(302,{location:u});return r.end()}
 let name=q.url.split('?')[0].slice(1)||'index.html';if(!own(TYPES,name))name='index.html';
 r.setHeader('content-type',TYPES[name]+(TYPES[name].startsWith('image')?'':'; charset=utf-8'));r.setHeader('cache-control','no-cache');r.setHeader('x-content-type-options','nosniff');
 fs.createReadStream(path.join(__dirname,'public',name)).pipe(r)});
const wss=new WebSocketServer({server:web,maxPayload:1.6e6});
const live=()=>[...wss.clients].filter(c=>c.user&&c.readyState===1);
const send=(c,o)=>c.send(JSON.stringify(o));
const statusOf=(name,onlineSet)=>{const s=db.users[name].status;return !onlineSet.has(name)||s==='invisible'?'offline':s};

function unreadFor(u){
 const me=db.users[u],out={},ok=new Map();
 for(const m of db.msgs){
  if(m.by===u||me.blocked.includes(m.by)||m.ts<=(me.read[m.room]||me.since))continue;
  if(!ok.has(m.room))ok.set(m.room,roomOk(m.room,u));if(!ok.get(m.room))continue;
  const x=out[m.room]||={n:0,at:0};x.n++;if(m.room.startsWith('dm:')||m.mentions?.includes(u))x.at++}
 return out}

function viewServer(id,s,u){
 const p=perms(s,u),members=s.members||Object.keys(db.users).filter(n=>!s.bans.includes(n));
 return{name:s.name,icon:s.icon||'',owner:s.owner||'',open:!s.members,
  channels:s.channels.filter(c=>sees(s,u,c)),voice:s.voice.filter(c=>sees(s,u,'v:'+c)),
  meta:Object.fromEntries(Object.entries(s.meta).filter(([k])=>sees(s,u,k))),
  group:!!s.group,autorole:s.autorole||'',onstage:s.onstage||{},hands:s.hands||{},verified:!!s.verified,cats:s.cats||{},catlist:s.catlist||[],public:!!s.public,stages:s.stages||[],emojis:s.emojis||{},roles:s.roles,everyone:s.everyone,members,memberRoles:s.memberRoles,muted:s.muted,deafened:s.deafened,nicks:s.nicks,
  timeouts:Object.fromEntries(Object.entries(s.timeouts).filter(([,t])=>t>Date.now())),
  perms:[...p],rank:rank(s,u),code:p.has('invite')?s.code||'':'',bans:p.has('ban')?s.bans:[]}}

function callInfo(x){
 let speak=true,video=true,hear=true;
 if(!x.call.startsWith('dm:')){const s=db.servers[parse(x.call).id];speak=has(s,x.user,'speak')&&!s.muted.includes(x.user);video=has(s,x.user,'video');hear=!s.deafened.includes(x.user);speak&&=hear;const{id,key}=parse(x.call);if((s.stages||[]).includes(key.slice(2)))speak&&=has(s,x.user,'moveVoice')||!!s.onstage?.[key.slice(2)]?.includes(x.user)}
 return{room:x.call,user:x.user,id:x.id,cam:video&&!!x.cam,screen:video&&!!x.screen,mute:!!x.mute,deaf:!!x.deaf,speak,video,hear}}

function sync(){
 for(const[id,s]of Object.entries(db.servers))for(const list of[s.onstage,s.hands])for(const n in list||{})list[n]=list[n].filter(u=>live().some(c=>c.user===u&&c.call===id+'/v:'+n));
 for(const c of live())if(c.call&&!roomOk(c.call,c.user)){c.call='';send(c,{t:'refused',text:'You no longer have access to that call.'})}
 const online=new Set(live().map(c=>c.user));
 for(const c of live()){
  const u=c.user,me=db.users[u];
  const servers=Object.fromEntries(Object.entries(db.servers).filter(([id])=>can(id,u)).map(([id,s])=>[id,viewServer(id,s,u)]));
  const calls=live().filter(x=>x.call&&roomOk(x.call,u)).map(callInfo);
  const outgoing=Object.keys(db.users).filter(n=>db.users[n].requests.includes(u));
  const names=new Set([u,...me.friends,...me.requests,...outgoing,...me.blocked,...calls.map(x=>x.user),...Object.values(servers).flatMap(s=>[...s.members,...s.bans])]);
  for(const m of db.msgs)if(!names.has(m.by))names.add(m.by);
  const users=Object.fromEntries([...names].filter(n=>own(db.users,n)).map(n=>{const x=db.users[n];return[n,{av:x.av||'',emoji:x.emoji||'',links:x.links||{},activity:x.status==='invisible'?'':[...live()].find(y=>y.user===n&&y.activity)?.activity||'',badges:ADMINS.includes(n)?['verified','dev','admin']:x.verified||n===BOT?['verified']:[],color:x.color||'',bio:x.bio||'',note:x.note||'',display:x.display||'',pronouns:x.pronouns||'',banner:x.banner||'',hasBanner:x.bannerVer||0,effect:x.effect||'',deco:x.deco||'',status:statusOf(n,online),since:x.since}]}));
  send(c,{t:'state',spotify:process.env.SPOTIFY_CLIENT_ID||'',me:u,myStatus:me.status,servers,users,calls,friends:me.friends,requests:me.requests,outgoing,blocked:me.blocked,unread:unreadFor(u)})}
}
function toRoom(room,o){for(const c of live())if(roomOk(room,c.user))send(c,o)}
/* quoted text is looked up at send time, so deleted originals disappear */
function view(m){if(!m.reply)return m;const o=db.msgs.find(x=>x.id===m.reply&&x.room===m.room);return{...m,quote:o?{by:o.by,text:o.text.slice(0,120)||(o.poll?o.poll.q:'Image')}:{by:'',text:'Original message was deleted'}}}

/* ---------- actions ---------- */
const logins=new Map();
const sha=t=>crypto.createHash('sha256').update(t).digest('hex');
function limited(map,key,max,ms){const now=Date.now(),hits=(map.get(key)||[]).filter(t=>now-t<ms);if(hits.length>=max)return true;hits.push(now);map.set(key,hits);return false}
function login(c,d,fail){
 if(limited(logins,c.ip,30,60000))return fail('Too many tries. Wait a minute.');
 const n=str(d.name,24).toLowerCase(),u=own(db.users,n)?db.users[n]:null;
 let token='';
 if(d.token){
  if(!u||!u.tokens.includes(sha(str(d.token,80))))return send(c,{t:'expired'});
  token=str(d.token,80);
 }else{
  const p=str(d.pass,100);
  if(!/^[a-z0-9_]{2,24}$/.test(n)||n in {}||n==='everyone'||p.length<6)return fail('Use 2-24 letters, numbers or _ for your name, and 6+ characters for your password.');
  const salt=u?u.salt:rid(16),hash=hashPass(p,salt);
  if(u&&u.hash!==hash)return fail('Wrong password, or that name is taken.');
  if(!u){db.users[n]={salt,hash};upgradeUser(db.users[n])}
  token=rid(32);db.users[n].tokens=[...db.users[n].tokens,sha(token)].slice(-10);save()}
 if(db.users[n].banned)return fail('This account is banned.');if(n!==BOT&&db.users[n].news!==NEWS.v){db.users[n].news=NEWS.v;botSay(n,NEWS.text)}c.user=n;c.token=sha(token);send(c,{t:'id',id:c.id,name:n,token});send(c,{t:'favs',favs:db.users[n].favs});sync()}
const passOk=(u,p)=>hashPass(str(p,100),u.salt)===u.hash;

/* change a username everywhere it is stored */
function renameUser(a,b){
 const swap=v=>v===a?b:v,list=l=>l.map(swap);
 const room=r=>r.startsWith('dm:')?dmName(...dmParts(r).map(swap)):r;
 const key=o=>{if(own(o,a)){o[b]=o[a];delete o[a]}};
 db.users[b]=db.users[a];delete db.users[a];
 for(const u of Object.values(db.users)){u.friends=list(u.friends);u.requests=list(u.requests);u.blocked=list(u.blocked);u.read=Object.fromEntries(Object.entries(u.read).map(([r,t])=>[room(r),t]))}
 for(const s of Object.values(db.servers)){s.owner=swap(s.owner);if(s.members)s.members=list(s.members);s.bans=list(s.bans);s.muted=list(s.muted);s.deafened=list(s.deafened);key(s.memberRoles);key(s.nicks);key(s.timeouts)}
 for(const m of db.msgs){m.by=swap(m.by);m.room=room(m.room);if(m.mentions)m.mentions=list(m.mentions);for(const e in m.reacts||{})m.reacts[e]=list(m.reacts[e]);if(m.poll)m.poll.votes=m.poll.votes.map(list)}
 for(const c of live())if(c.user===a||c.user===b){c.user=b}
 for(const c of wss.clients)if(c.call)c.call=room(c.call)}

/* ---------- links and GIFs ---------- */
const acts=new Map(),BOT='relay_bot',ADMINS=['j3ster','misty'];
if(!own(db.users,BOT)){db.users[BOT]={bot:true,salt:crypto.randomBytes(16).toString('hex'),display:'Relay Bot \u2714',emoji:'\u{1F916}',bio:'Official Relay bot',hash:'',tokens:[]};db.users[BOT].hash=hashPass(crypto.randomBytes(32).toString('hex'),db.users[BOT].salt);upgradeUser(db.users[BOT]);save()}
Object.assign(db.users[BOT],{display:'Relay',emoji:'',av:'data:image/png;base64,'+fs.readFileSync(path.join(__dirname,'public','icon-64.png')).toString('base64')});
const NEWS={v:'8',text:'New in Relay: verified servers, auto roles (/autorole), reaction roles (/reactrole) and update messages from me.'};
function botSay(n,text){const u=db.users[n],b=db.users[BOT];if(!u.friends.includes(BOT))u.friends.push(BOT);b.friends||=[];if(!b.friends.includes(n))b.friends.push(n);
 const m={id:crypto.randomUUID(),room:dmName(BOT,n),by:BOT,text,ts:Date.now()};db.msgs.push(m);toRoom(m.room,{t:'msg',msg:m});save()}
function autoRole(s,u){if(s.autorole&&s.roles.some(r=>r.id===s.autorole)){const l=own(s.memberRoles,u)?s.memberRoles[u]:[];if(!l.includes(s.autorole))s.memberRoles[u]=[...l,s.autorole]}}
const unfurls=new Map(),gifCache=new Map(),gifHits=new Map(),linkHits=new Map();
const URLS=/https?:\/\/[^\s<>|]+[^\s<>|.,:;!?)\]'"]/gi;
const MEDIA=/\.(png|jpe?g|gif|webp|mp4|webm|mov|mp3|ogg|wav)(\?|$)/i;
async function preview(m,user){
 const text=m.text.replace(/```[\s\S]*?```|`[^`\n]*`|<https?:[^>]*>/g,' ');
 const urls=[...new Set(text.match(URLS)||[])].filter(u=>u.length<1000&&!MEDIA.test(u)).slice(0,3);
 const found=[];
 for(const url of urls){
  if(!unfurls.has(url)){if(limited(linkHits,user,15,60000))continue;if(unfurls.size>500)unfurls.clear();unfurls.set(url,unfurl(url).catch(()=>null))}
  const e=await unfurls.get(url);if(e)found.push(e)}
 if(!db.msgs.includes(m)||(!found.length&&!m.embeds))return;
 if(found.length)m.embeds=found;else delete m.embeds;
 save();toRoom(m.room,{t:'update',msg:view(m)})}
const webUrl=v=>{v=str(v,600);return /^https?:\/\/[^\s<>"]+$/.test(v)?v:''};
async function gifSearch(c,d){
 const key=process.env.KLIPY_KEY||(fs.existsSync(path.join(__dirname,'klipy.key'))?fs.readFileSync(path.join(__dirname,'klipy.key'),'utf8').trim():''),seq=+d.seq||0;
 if(!key)return send(c,{t:'gifs',seq,off:true,results:[]});
 if(limited(gifHits,c.user,40,60000))return send(c,{t:'gifs',seq,error:'Slow down a little.',results:[]});
 const q=str(d.q,80),url=new URL((process.env.KLIPY_BASE||'https://api.klipy.com/v2')+(q?'/search':'/featured'));
 for(const[k,v]of Object.entries({key,q,limit:'30',contentfilter:'medium',media_filter:'gif,tinygif,mediumgif,nanogif',client_key:'relay',pos:str(d.pos,100)}))if(v)url.searchParams.set(k,v);
 const cached=gifCache.get(url.href);if(cached&&Date.now()-cached.at<300000)return send(c,{...cached.data,seq});
 try{
  const res=await fetch(url,{signal:AbortSignal.timeout(8000)});if(!res.ok)throw new Error('HTTP '+res.status);
  const j=await res.json();
  const results=(j.results||[]).map(r=>{const f=r.media_formats||{},big=f.mediumgif||f.gif||f.tinygif,small=f.tinygif||f.nanogif||big;
   return big&&{url:webUrl(big.url),preview:webUrl(small.url),title:str(r.content_description||r.title,100)}}).filter(r=>r&&r.url&&r.preview);
  const data={t:'gifs',results,next:str(j.next,100),more:!!d.pos};
  if(gifCache.size>200)gifCache.clear();gifCache.set(url.href,{at:Date.now(),data});send(c,{...data,seq})
 }catch(e){console.error('GIF search failed:',e.message);send(c,{t:'gifs',seq,error:'GIF search is not working right now. Check your KLIPY_KEY.',results:[]})}}
/* "/poll Question | first | second" and friends */
function command(text){
 const[,name,rest='']=text.match(/^\/(\w+)\s*([\s\S]*)$/)||[];
 if(name==='shrug')return{text:(rest+' \u00af\\_(\u30c4)_/\u00af').trim()};
 if(name==='tableflip')return{text:(rest+' (\u256f\u00b0\u25a1\u00b0)\u256f\ufe35 \u253b\u2501\u253b').trim()};
 if(name==='me')return{text:rest?'*'+rest+'*':''};
 if(name==='spoiler')return{text:rest?'||'+rest+'||':''};
 if(name==='roll'){const max=Math.max(2,Math.min(1e6,parseInt(rest)||100));return{text:'\u{1F3B2} rolled **'+crypto.randomInt(1,max+1)+'** (1-'+max+')'}}
 if(name==='flip')return{text:'\u{1FA99} **'+(crypto.randomInt(2)?'Heads':'Tails')+'**'};
 if(name==='poll'){const[q,...o]=rest.split('|').map(x=>x.trim().slice(0,120)).filter(Boolean);
  if(!q||o.length<2)return{error:'Use: /poll Question | first answer | second answer'};
  return{text:'',poll:{q,options:o.slice(0,8),votes:o.slice(0,8).map(()=>[])}}}
 return{text}}

const ACT={
 msg(c,d,me,fail){
  const room=str(d.room,80),img=isImg(d.img)?d.img:'';
  const cmd=command(str(d.text,2000));if(cmd.error)return fail(cmd.error);
  const{text,poll}=cmd;
  if(!text&&!img&&!poll)return;
  const no=canSend(room,c.user);if(no)return fail(no);
  const now=Date.now();c.sent=(c.sent||[]).filter(t=>now-t<5000);if(c.sent.length>=8)return fail('Slow down a little.');
  const dm=room.startsWith('dm:'),s=dm?null:db.servers[parse(room).id];
  if(img&&s&&!has(s,c.user,'attach'))return fail('You do not have permission to send images.');
  if(s){const slow=metaOf(s,parse(room).key).slow;if(slow&&!has(s,c.user,'manageMessages')){const last=[...db.msgs].reverse().find(m=>m.room===room&&m.by===c.user);if(last&&now-last.ts<slow*1000)return fail('Slowmode: wait '+Math.ceil(slow-(now-last.ts)/1000)+'s.')}}
  c.sent.push(now);
  const m={id:crypto.randomUUID(),room,by:c.user,text,img,ts:now};if(poll)m.poll=poll;
  const words=new Set((text.toLowerCase().match(/@[a-z0-9_-]+/g)||[]).map(w=>w.slice(1)));
  const hit=new Set();
  if(s){
   const all=has(s,c.user,'mentionEveryone');
   for(const n of s.members||Object.keys(db.users))if(n!==c.user&&roomOk(room,n)&&(words.has(n)||(all&&words.has('everyone'))||(all&&rolesOf(s,n).some(r=>words.has(slug(r.name))))))hit.add(n);
  }
  const orig=typeof d.reply==='string'&&db.msgs.find(x=>x.id===d.reply&&x.room===room);
  if(orig){m.reply=orig.id;if(orig.by!==c.user)hit.add(orig.by)}
  if(hit.size)m.mentions=[...hit];
  db.msgs.push(m);if(db.msgs.length>5000)db.msgs=db.msgs.slice(-5000);
  me.read[room]=now;save();toRoom(room,{t:'msg',msg:view(m)});preview(m,c.user)},
 history(c,d){
  const room=str(d.room,80);if(!roomOk(room,c.user))return;
  let list=db.msgs.filter(m=>m.room===room);
  if(d.before)list=list.filter(m=>m.ts<+d.before);
  send(c,{t:'history',room,before:+d.before||0,msgs:list.slice(-60).map(view),more:list.length>60})},
 pins(c,d){const room=str(d.room,80);if(roomOk(room,c.user))send(c,{t:'pins',room,msgs:db.msgs.filter(m=>m.room===room&&m.pinned).map(view)})},
 search(c,d){const room=str(d.room,80),q=str(d.q,80).toLowerCase();if(!q||!roomOk(room,c.user))return;send(c,{t:'search',room,q,msgs:db.msgs.filter(m=>m.room===room&&(m.text.toLowerCase().includes(q)||m.by===q)).slice(-50).reverse().map(view)})},
 read(c,d,me){const room=str(d.room,80);if(!roomOk(room,c.user))return;me.read[room]=Date.now();save()},
 typing(c,d){const room=str(d.room,80);if(canSend(room,c.user))return;const now=Date.now();if(now-(c.typed||0)<1500)return;c.typed=now;for(const x of live())if(x.user!==c.user&&roomOk(room,x.user))send(x,{t:'typing',room,user:c.user})},
 edit(c,d){const m=db.msgs.find(m=>m.id===d.id),text=str(d.text,2000);if(!m||m.by!==c.user||canSend(m.room,c.user)||(!text&&!m.img))return;m.text=text;m.edited=Date.now();save();toRoom(m.room,{t:'update',msg:view(m)});preview(m,c.user)},
 del(c,d){
  const m=db.msgs.find(m=>m.id===d.id);if(!m||!roomOk(m.room,c.user))return;
  if(m.by!==c.user){if(m.room.startsWith('dm:'))return;const s=db.servers[parse(m.room).id];if(!has(s,c.user,'manageMessages'))return}
  db.msgs=db.msgs.filter(x=>x!==m);save();toRoom(m.room,{t:'gone',room:m.room,id:m.id})},
 pin(c,d,me,fail){
  const m=db.msgs.find(m=>m.id===d.id);if(!m||!roomOk(m.room,c.user))return;
  if(!m.room.startsWith('dm:')&&!has(db.servers[parse(m.room).id],c.user,'manageMessages'))return fail('You cannot pin messages here.');
  if(!m.pinned&&db.msgs.filter(x=>x.room===m.room&&x.pinned).length>=50)return fail('This channel already has 50 pins.');
  m.pinned=!m.pinned;save();toRoom(m.room,{t:'update',msg:view(m)});
  if(m.rr&&m.rr.emoji===e){const s=db.servers[parse(m.room).id];if(s.roles.some(r=>r.id===m.rr.role)){const l=(own(s.memberRoles,c.user)?s.memberRoles[c.user]:[]).filter(x=>x!==m.rr.role);if(m.reacts[e]?.includes(c.user))l.push(m.rr.role);s.memberRoles[c.user]=l;save();sync()}}},
 react(c,d){
  const m=db.msgs.find(m=>m.id===d.id),e=str(d.emoji,8);if(!m||!e||!roomOk(m.room,c.user)||e in {})return;
  m.reacts||={};const list=own(m.reacts,e)?m.reacts[e]:null;
  if(list?.includes(c.user)){m.reacts[e]=list.filter(x=>x!==c.user);if(!m.reacts[e].length)delete m.reacts[e]}
  else{if(!m.room.startsWith('dm:')&&(!has(db.servers[parse(m.room).id],c.user,'react')||db.servers[parse(m.room).id].timeouts[c.user]>Date.now()))return;
   if(!list&&Object.keys(m.reacts).length>=20)return;m.reacts[e]=[...(list||[]),c.user]}
  save();toRoom(m.room,{t:'update',msg:view(m)})},

 vote(c,d){
  const m=db.msgs.find(m=>m.id===d.id),i=+d.i;if(!m?.poll||!Number.isInteger(i)||i<0||i>=m.poll.options.length||canSend(m.room,c.user))return;
  const had=m.poll.votes[i].includes(c.user);m.poll.votes=m.poll.votes.map(l=>l.filter(x=>x!==c.user));if(!had)m.poll.votes[i].push(c.user);
  save();toRoom(m.room,{t:'update',msg:view(m)})},
 gifs(c,d){gifSearch(c,d)},
 discover(c){send(c,{t:'discover',list:Object.entries(db.servers).filter(([,s])=>s.public&&!s.bans.includes(c.user)).slice(0,100).map(([id,s])=>({id,name:s.name,icon:s.icon||'',verified:!!s.verified,count:(s.members||Object.keys(db.users)).length}))})},
 discjoin(c,d,me,fail){const id=str(d.id,80),s=Object.hasOwn(db.servers,id)&&db.servers[id];if(!s||!s.public||s.bans.includes(c.user))return fail('That server is not open to join.');if(s.members&&!s.members.includes(c.user))s.members.push(c.user);autoRole(s,c.user);save();send(c,{t:'goto',server:id});return 'sync'},
 siteadmin(c,d,me,fail){if(!ADMINS.includes(c.user))return fail('Only Relay admins can do that.');if(d.op==='verifyserver'){const s=Object.hasOwn(db.servers,str(d.server,80))&&db.servers[d.server];if(c.user!=='misty'||!s)return fail('Only misty can verify servers.');s.verified=!!d.on;save();return 'sync'}
  const n=str(d.name,24).toLowerCase(),u=own(db.users,n)&&db.users[n];
  if(!u||n===BOT||ADMINS.includes(n))return fail('You cannot do that to this account.');
  if(d.op==='verify')u.verified=true;else if(d.op==='unverify')u.verified=false;else if(d.op==='siteunban')u.banned=false;else if(d.op==='siteban'){u.banned=true;u.tokens=[];for(const x of live())if(x.user===n){send(x,{t:'expired'});x.close()}}else return;
  save();fail('Done: '+d.op+' '+n+'.',true);return 'sync'},
 activity(c,d){const v=str(d.text,100);if(v!==(c.activity||'')&&!limited(acts,c.user,12,60000)){c.activity=v;sync()}},
 group(c,d,me,fail){
  const friend=n=>typeof n==='string'&&n!==BOT&&me.friends.includes(n),name=str(d.name,40);
  if(d.action==='create'){const l=(Array.isArray(d.members)?d.members:[]).filter(friend).slice(0,19);if(!l.length)return fail('Pick at least one friend.');
   const id=rid(8),s={name:name||'Group chat',icon:'',owner:c.user,members:[c.user,...new Set(l)],channels:['chat'],voice:['Call'],code:rid(8),group:true};upgradeServer(s);db.servers[id]=s;save();send(c,{t:'goto',server:id});return 'sync'}
  const id=str(d.id,80),s=Object.hasOwn(db.servers,id)&&db.servers[id];if(!s||!s.group||!s.members.includes(c.user))return;
  if(d.action==='edit'){if(name)s.name=name;if(isImg(d.icon)&&d.icon.length<200000)s.icon=d.icon}
  else if(d.action==='add'){const n=str(d.member,24).toLowerCase();if(!friend(n)||s.members.length>=20)return fail('You can only add friends, up to 20 people.');if(!s.members.includes(n))s.members.push(n)}
  else if(d.action==='leave'){s.members=s.members.filter(x=>x!==c.user);if(!s.members.length){delete db.servers[id];db.msgs=db.msgs.filter(m=>!m.room.startsWith(id+'/'))}else if(s.owner===c.user)s.owner=s.members[0]}
  save();return 'sync'},
 stagectl(c,d){const id=str(d.id,80),s=Object.hasOwn(db.servers,id)&&db.servers[id],n=str(d.name,24);if(!s||!(s.stages||[]).includes(n)||c.call!==id+'/v:'+n)return;
  s.onstage||={};s.hands||={};const on=new Set(Object.hasOwn(s.onstage,n)?s.onstage[n]:[]),up=new Set(Object.hasOwn(s.hands,n)?s.hands[n]:[]),mod=has(s,c.user,'moveVoice'),who=str(d.user,24)||c.user;
  if(d.action==='hand')up.has(c.user)?up.delete(c.user):up.add(c.user);else if(d.action==='up'&&mod){on.add(who);up.delete(who)}else if(d.action==='down'&&(mod||who===c.user))on.delete(who);else return;
  s.onstage[n]=[...on];s.hands[n]=[...up];save();return 'sync'},
 link(c,d,me){const hosts={youtube:'youtube.com',roblox:'roblox.com',spotify:'open.spotify.com'},k=str(d.kind,10);if(!Object.hasOwn(hosts,k))return;me.links||={};const v=str(d.url,200);
  if(!v)delete me.links[k];else{let u;try{u=new URL(v)}catch{}if(!u||u.protocol!=='https:'||u.hostname.replace(/^www\./,'')!==hosts[k])return send(c,{t:'notice',text:'Use an https://'+hosts[k]+' link.'});me.links[k]=u.href}save();sync()},
 report(c,d,me){const n=str(d.name,24).toLowerCase();if(!own(db.users,n)||n===c.user||n===BOT)return send(c,{t:'notice',text:'No one to report by that name.'});
  const u=db.users[n],now=Date.now();u.reports=(u.reports||[]).filter(r=>now-r.ts<6048e5&&r.by!==c.user);u.reports.push({by:c.user,why:str(d.why,200),ts:now});
  send(c,{t:'notice',text:'Report saved. Thank you.',ok:true});
  if(u.reports.length>=2&&!(now-u.warned<864e5)){u.warned=now;botSay(n,'Warning: '+u.reports.length+' people reported you this week. You are close to being banned. Please follow the rules.')}save();sync()},
 fav(c,d,me){
  const url=webUrl(d.url);if(!url)return;me.favs=me.favs.filter(f=>f.url!==url);
  if(d.on){if(me.favs.length>=200)return;me.favs.unshift({url,preview:webUrl(d.preview)||url})}
  save();for(const x of live())if(x.user===c.user)send(x,{t:'favs',favs:me.favs})},
 userinfo(c,d){if(own(db.users,d.name))send(c,{t:'userinfo',name:d.name,banimg:db.users[d.name].banimg||''})},
 account(c,d,me,fail){
  if(limited(logins,'acct:'+c.user,8,60000))return fail('Too many tries. Wait a minute.');
  if(!passOk(me,d.pass))return fail('Your current password is wrong.');
  const old=c.user,next=str(d.name,24).toLowerCase(),np=String(d.next??'').trim();
  if(next&&next!==old){
   if(!/^[a-z0-9_]{2,24}$/.test(next)||next in {}||ADMINS.includes(next)||next==='everyone')return fail('Use 2-24 letters, numbers or _ for your name.');
   if(own(db.users,next))return fail('That name is taken.')}
  if(np&&(np.length<6||np.length>100))return fail('New password needs 6 to 100 characters.');
  if(np){me.salt=rid(16);me.hash=hashPass(np,me.salt);me.tokens=[c.token];for(const x of live())if(x!==c&&x.user===old){send(x,{t:'expired'});x.close()}}
  if(next&&next!==old){renameUser(old,next);for(const x of live())if(x.user===next)send(x,{t:'renamed',name:next})}
  fail('Account updated.',true);return 'sync'},
 logout(c,d,me){me.tokens=me.tokens.filter(t=>t!==c.token);save();send(c,{t:'expired'})},

 friend(c,d,me,fail){
  const n=str(d.name,24).toLowerCase().replace(/^@/,'');
  if(n===c.user||!own(db.users,n))return fail('No one else has that name.');
  const o=db.users[n];
  if(me.friends.includes(n))return fail('You are already friends.');
  if(me.blocked.includes(n))return fail('Unblock '+n+' first.');
  if(me.requests.includes(n)){me.requests=me.requests.filter(x=>x!==n);o.requests=o.requests.filter(x=>x!==c.user);me.friends.push(n);o.friends.push(c.user);fail('You and '+n+' are now friends.',true)}
  else{if(!o.blocked.includes(c.user)&&!o.requests.includes(c.user))o.requests.push(c.user);fail('Request sent to '+n+'.',true)}
  return 'sync'},
 unfriend(c,d,me){
  const o=own(db.users,d.name)&&db.users[d.name];if(!o)return;
  me.friends=me.friends.filter(x=>x!==d.name);o.friends=o.friends.filter(x=>x!==c.user);
  me.requests=me.requests.filter(x=>x!==d.name);o.requests=o.requests.filter(x=>x!==c.user);return 'sync'},
 block(c,d,me){if(!own(db.users,d.name)||d.name===c.user||me.blocked.includes(d.name))return;ACT.unfriend(c,d,me);me.blocked.push(d.name);return 'sync'},
 unblock(c,d,me){me.blocked=me.blocked.filter(x=>x!==d.name);return 'sync'},
 profile(c,d,me){
  me.av=pic(d.av);me.emoji=str(d.emoji,8);me.color=hex(d.color);me.bio=str(d.bio,190);me.display=str(d.display,32);me.pronouns=str(d.pronouns,30);me.banner=hex(d.banner);
  me.effect=['sparkles','snow','hearts','fire','bubbles','confetti','stars','rain','christmas'].includes(d.effect)?d.effect:'';
  me.deco=['gold','neon','rainbow','fire','ice','cats','dogs','foxes','pandas','penguins','bunnies','frogs','reindeer','relay'].includes(d.deco)?d.deco:'';
  if(typeof d.banimg==='string'){const img=isImg(d.banimg)&&d.banimg.length<400000?d.banimg:'';if(img!==(me.banimg||'')){me.banimg=img;me.bannerVer=img?Date.now():0}}
  return 'sync'},
 status(c,d,me){if(['online','idle','dnd','invisible'].includes(d.status))me.status=d.status;if(typeof d.note==='string')me.note=str(d.note,60);return 'sync'},

 server(c,d){
  const name=str(d.name,32);if(!name)return;
  if(Object.values(db.servers).filter(s=>s.owner===c.user).length>=20)return;
  const id=rid(4),s={name,icon:pic(d.icon),channels:['general'],voice:['Lounge'],owner:c.user,members:[c.user],code:rid(5)};
  upgradeServer(s);db.servers[id]=s;send(c,{t:'goto',server:id});return 'sync'},
 join(c,d,me,fail){
  const code=str(d.code,200).split('=').pop(),e=code&&Object.entries(db.servers).find(([,s])=>s.code===code);
  if(!e||e[1].bans.includes(c.user))return fail('That invite does not work.');
  const[id,s]=e;if(s.members&&!s.members.includes(c.user))s.members.push(c.user);autoRole(s,c.user);
  send(c,{t:'goto',server:id});fail('You joined '+s.name+'.',true);return 'sync'},

 call(c,d,me,fail){
  const room=str(d.room,80),was=c.call||'';
  /* refusing a switch must not end the call you are already in */
  const no=text=>{if(was&&was!==room)return send(c,{t:'notice',text});c.call='';send(c,{t:'refused',text});return was?'sync':undefined};
  if(room){
   if(!roomOk(room,c.user))return no('You cannot join that call.');
   if(!room.startsWith('dm:')){const{id,key}=parse(room);if(!key.startsWith('v:'))return;if(!has(db.servers[id],c.user,'connect'))return no('You do not have permission to join voice.')}}
  if(room&&room!==was&&(was||live().some(x=>x!==c&&x.user===c.user&&x.call))){return no(was?'You are already in a call. Leave it first.':'You are already in a call on another tab or device.')}
  c.call=room;c.cam=!!d.cam;c.screen=!!d.screen;c.mute=!!d.mute;c.deaf=!!d.deaf;
  if(room!==was&&room.startsWith('dm:'))for(const x of live())if(x.user!==c.user&&roomOk(room,x.user)&&x.call!==room)send(x,{t:'ring',from:c.user,room});
  return 'sync'},
 signal(c,d){const x=live().find(x=>x.id===d.to);if(x&&c.call&&x.call===c.call)send(x,{t:'signal',from:c.id,data:d.data})}
};

/* every server management action goes through here */
const MANAGE={
 catorder:['manageChannels',(s,d)=>{if(Array.isArray(d.list))s.catlist=[...new Set(d.list.map(n=>str(n,24)).filter(Boolean))].slice(0,20)}],
 autorole:['manageRoles',(s,d,id,c,fail)=>{if(d.role==='off'){delete s.autorole;return}const i=s.roles.findIndex(r=>r.name.toLowerCase()===str(d.role,40).toLowerCase());if(i<0||i<=rank(s,c.user))return fail('Pick a role below your own.');s.autorole=s.roles[i].id;fail('New members now get '+s.roles[i].name+'.',true)}],
 reactrole:['manageRoles',(s,d,id,c,fail)=>{const i=s.roles.findIndex(r=>r.name.toLowerCase()===str(d.role,40).toLowerCase()),e=str(d.emoji,8);if(i<0||i<=rank(s,c.user))return fail('Pick a role below your own.');if(!e||!s.channels.includes(d.channel))return;
  const m={id:crypto.randomUUID(),room:id+'/'+d.channel,by:BOT,text:'React with '+e+' to get the '+s.roles[i].name+' role.',ts:Date.now(),reacts:{[e]:[BOT]},rr:{emoji:e,role:s.roles[i].id}};db.msgs.push(m);toRoom(m.room,{t:'msg',msg:m})}],
 newcat:['manageChannels',(s,d)=>{const n=str(d.name,24);s.catlist||=[];if(n&&!s.catlist.includes(n)&&s.catlist.length<20)s.catlist.push(n)}],
 delcat:['manageChannels',(s,d)=>{s.catlist=(s.catlist||[]).filter(n=>n!==d.name);for(const k in s.cats||{})if(s.cats[k]===d.name)delete s.cats[k]}],
 public:['manageServer',(s,d)=>{s.public=!!d.on}],
 category:['manageChannels',(s,d)=>{if(!s.channels.includes(d.channel))return;s.cats||={};const n=str(d.name,24);if(n)s.cats[d.channel]=n;else delete s.cats[d.channel]}],
 stage:['manageChannels',(s,d)=>{const n=vname(d.name);if(!n)return;if(!s.voice.includes(n)){if(s.voice.length>=50)return;s.voice.push(n)}s.stages||=[];if(!s.stages.includes(n))s.stages.push(n)}],
 emoji:['manageServer',(s,d,id,c,fail)=>{const n=str(d.name,20);s.emojis||={};if(!/^[a-z0-9_]{2,20}$/.test(n)||n in {})return fail('Emoji names use 2-20 letters, numbers or _.');if(!d.img){delete s.emojis[n];return}if(!isImg(d.img)||d.img.length>60000||Object.keys(s.emojis).length>=30)return fail('That emoji is too big, or the server already has 30.');s.emojis[n]=d.img}],
 rename:['manageServer',(s,d)=>{s.name=str(d.name,32)||s.name;if(typeof d.icon==='string')s.icon=pic(d.icon)}],
 newcode:['manageServer',s=>{if(s.members)s.code=rid(5)}],
 channel:['manageChannels',(s,d)=>{const n=d.voice?vname(d.name):slug(d.name),l=d.voice?s.voice:s.channels;if(!n||l.includes(n)||l.length>=50)return;l.push(n)}],
 editchannel:['manageChannels',(s,d,id,c)=>{
  const voice=!!d.voice,list=voice?s.voice:s.channels,i=list.indexOf(d.name);if(i<0)return;
  let name=d.name;const next=voice?vname(d.next):slug(d.next);
  const oldKey=(voice?'v:':'')+name;
  if(next&&next!==name&&!list.includes(next)){
   const newKey=(voice?'v:':'')+next;list[i]=next;
   if(own(s.meta,oldKey)){s.meta[newKey]=s.meta[oldKey];delete s.meta[oldKey]}
   for(const m of db.msgs)if(m.room===id+'/'+oldKey)m.room=id+'/'+newKey;
   for(const x of live())if(x.call===id+'/'+oldKey)x.call=id+'/'+newKey;
   name=next}
  const allow=Array.isArray(d.allow)?s.roles.map(r=>r.id).filter(r=>d.allow.includes(r)):[];
  s.meta[(voice?'v:':'')+name]={topic:str(d.topic,120),allow,readonly:!!d.readonly,slow:Math.max(0,Math.min(600,+d.slow||0))}}],
 delchannel:['manageChannels',(s,d,id)=>{
  const voice=!!d.voice,list=voice?s.voice:s.channels;if(!list.includes(d.name)||(!voice&&list.length<2))return;
  const key=(voice?'v:':'')+d.name;list.splice(list.indexOf(d.name),1);delete s.meta[key];db.msgs=db.msgs.filter(m=>m.room!==id+'/'+key)}],
 order:['manageChannels',(s,d)=>{const key=d.voice?'voice':'channels',l=d.list;if(!Array.isArray(l)||l.length!==s[key].length||new Set(l).size!==l.length||!s[key].every(x=>l.includes(x)))return;s[key]=l}],
 role:['manageRoles',(s,d,id,c,fail)=>{
  const mine=perms(s,c.user),my=rank(s,c.user);
  const clean=(wanted,before)=>PERMS.filter(p=>mine.has(p)?wanted.includes(p):before.includes(p));
  if(d.id==='everyone'){if(Array.isArray(d.perms))s.everyone=clean(d.perms,s.everyone).filter(p=>p!=='admin');return}
  let r=s.roles.find(r=>r.id===d.id);
  if(d.create){if(s.roles.length>=30)return;s.roles.push({id:rid(4),name:'new role',color:'#99aab5',perms:[],hoist:false});return}
  if(!r)return;const i=s.roles.indexOf(r);if(i<=my)return fail('That role is not below yours.');
  if(d.remove){s.roles.splice(i,1);for(const u in s.memberRoles)s.memberRoles[u]=s.memberRoles[u].filter(x=>x!==r.id);for(const k in s.meta){const a=s.meta[k].allow;if(a?.includes(r.id)){s.meta[k].allow=a.filter(x=>x!==r.id);
    /* a private channel stays private when its last role is deleted */
    if(!s.meta[k].allow.length)s.meta[k].allow=['nobody']}}return}
  if(d.move){const j=i+(d.move<0?-1:1);if(j<=my||j<0||j>=s.roles.length)return;[s.roles[i],s.roles[j]]=[s.roles[j],s.roles[i]];return}
  r.name=str(d.name,24)||r.name;r.color=hex(d.color)||r.color;r.hoist=!!d.hoist;if(Array.isArray(d.perms))r.perms=clean(d.perms,r.perms)}],
 setrole:['manageRoles',(s,d,id,c,fail)=>{
  const i=s.roles.findIndex(r=>r.id===d.role),u=d.name;if(i<0||!own(db.users,u)||!isMember(s,u))return;
  if(i<=rank(s,c.user)||(u!==c.user&&!above(s,c.user,u)))return fail('You can only manage roles and people below you.');
  const l=(own(s.memberRoles,u)?s.memberRoles[u]:[]).filter(x=>x!==d.role);if(d.on)l.push(d.role);s.memberRoles[u]=l}],
 kick:['kick',(s,d,id,c,fail)=>{if(!s.members)return fail('Everyone is in this server. Ban instead.');if(!target(s,d,c,fail))return;s.members=s.members.filter(x=>x!==d.name);delete s.memberRoles[d.name];s.code=rid(5)}],
 ban:['ban',(s,d,id,c,fail)=>{if(!target(s,d,c,fail))return;if(!s.bans.includes(d.name))s.bans.push(d.name);if(s.members)s.members=s.members.filter(x=>x!==d.name);delete s.memberRoles[d.name]}],
 unban:['ban',(s,d)=>{s.bans=s.bans.filter(x=>x!==d.name)}],
 timeout:['kick',(s,d,id,c,fail)=>{if(!target(s,d,c,fail))return;const min=Math.max(0,Math.min(10080,+d.minutes||0));if(min)s.timeouts[d.name]=Date.now()+min*60000;else delete s.timeouts[d.name]}],
 voicemute:['moveVoice',(s,d,id,c,fail)=>{if(!target(s,d,c,fail))return;s.muted=s.muted.filter(x=>x!==d.name);if(d.on)s.muted.push(d.name)}],
 disconnect:['moveVoice',(s,d,id,c,fail)=>{if(!target(s,d,c,fail))return;for(const x of live())if(x.user===d.name&&x.call.startsWith(id+'/')){x.call='';send(x,{t:'dropped'})}}],
 voicedeafen:['moveVoice',(s,d,id,c,fail)=>{if(!target(s,d,c,fail))return;s.deafened=s.deafened.filter(x=>x!==d.name);if(d.on)s.deafened.push(d.name)}],
 move:['moveVoice',(s,d,id,c,fail)=>{if(!s.voice.includes(d.channel)||(d.name!==c.user&&!target(s,d,c,fail)))return;const to=id+'/v:'+d.channel;
  for(const x of live())if(x.user===d.name&&x.call.startsWith(id+'/')&&x.call!==to&&roomOk(to,x.user))send(x,{t:'moveto',room:to})}],
 delserver:['owner',(s,d,id)=>{delete db.servers[id];db.msgs=db.msgs.filter(m=>!m.room.startsWith(id+'/'))}]
};
function target(s,d,c,fail){
 if(!own(db.users,d.name)||d.name===c.user||!isMember(s,d.name))return false;
 if(!above(s,c.user,d.name)){fail('Their role is as high as yours or higher.');return false}return true}
ACT.manage=(c,d,me,fail)=>{
 const id=str(d.server,20);if(!can(id,c.user))return;const s=db.servers[id];
 if(d.op==='leave'){if(s.owner===c.user||!s.members)return;s.members=s.members.filter(x=>x!==c.user);delete s.memberRoles[c.user];return 'sync'}
 if(d.op==='nick'){
  if(!own(db.users,d.name)||!isMember(s,d.name))return;
  if(d.name!==c.user&&(!has(s,c.user,'manageNicknames')||!above(s,c.user,d.name)))return fail('You cannot change their nickname.');
  const n=str(d.nick,32);if(n)s.nicks[d.name]=n;else delete s.nicks[d.name];return 'sync'}
 if(!own(MANAGE,d.op))return;const[need,run]=MANAGE[d.op];
 if(need==='owner'?s.owner!==c.user:!has(s,c.user,need))return fail('You do not have permission to do that.');
 run(s,d,id,c,fail);return 'sync'};

wss.on('connection',(c,req)=>{
 c.id=crypto.randomUUID();c.call='';c.alive=true;
 c.ip=String(req.headers['x-forwarded-for']||req.socket.remoteAddress).split(',').pop().trim();
 c.on('error',()=>{});c.on('pong',()=>c.alive=true);
 c.on('close',()=>{if(c.user)sync()});
 c.on('message',raw=>{
  let d;try{d=JSON.parse(raw)}catch{return}
  if(!d||typeof d.t!=='string')return;
  const fail=(text,ok)=>send(c,{t:'notice',text,ok:!!ok});
  try{
   if(!c.user){if(d.t!=='login')return c.close();return login(c,d,fail)}
   if(own(ACT,d.t)&&ACT[d.t](c,d,db.users[c.user],fail)==='sync'){save();sync()}
  }catch(e){console.error(e)}
 });
});
/* keeps idle connections open on free hosts and clears dead ones */
setInterval(()=>{for(const c of wss.clients){if(!c.alive){c.terminate();continue}c.alive=false;c.ping()}},30000);
web.listen(process.env.PORT||3000,()=>console.log('Relay on http://localhost:'+(process.env.PORT||3000)));
