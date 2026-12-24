'use strict';
const $=i=>document.getElementById(i);
const POP=$('pop'); /* kept by reference: it moves into dialogs and fullscreen tiles */
/* el('div',{class:'x',onclick},child,'text') */
function el(tag,props,...kids){
 const n=document.createElement(tag);
 for(const[k,v]of Object.entries(props||{})){if(v===undefined||v===null||v===false)continue;if(k==='class')n.className=v;else if(k==='style')n.style.cssText=v;else if(k in n&&k!=='list')n[k]=v;else n.setAttribute(k,v)}
 n.append(...kids.flat().filter(x=>x!==null&&x!==undefined&&x!==false));return n}
const btn=(ic,label,onclick,cls='ic')=>el('button',{type:'button',class:cls,title:label,'aria-label':label,onclick},icon(ic));
const tbtn=(label,onclick,cls='btn')=>el('button',{type:'button',class:cls,onclick},label);

const PERM_TEXT={admin:['Administrator','Every permission, and sees private channels'],manageServer:['Manage server','Change name, icon and invite link'],manageRoles:['Manage roles','Create and give out roles below their own'],manageChannels:['Manage channels','Create, edit, reorder and delete channels'],manageMessages:['Manage messages','Delete and pin other people\u2019s messages'],manageNicknames:['Manage nicknames','Change nicknames of people below them'],kick:['Kick and timeout','Remove or time out people below them'],ban:['Ban members','Ban people below them'],invite:['Create invite','See and share the invite link'],send:['Send messages',''],attach:['Send images',''],react:['Add reactions',''],mentionEveryone:['Mention everyone','Use @everyone and @role'],connect:['Join voice',''],speak:['Speak',''],video:['Camera and screen share',''],moveVoice:['Moderate voice','Server mute, deafen, move or disconnect people']};
const EMOJI='\u{1F600} \u{1F602} \u{1F923} \u{1F60A} \u{1F60D} \u{1F60E} \u{1F914} \u{1F643} \u{1F609} \u{1F622} \u{1F62D} \u{1F621} \u{1F631} \u{1F634} \u{1F973} \u{1F480} \u{1F921} \u{1F440} \u{1F525} \u{2728} \u{1F389} \u{1F4AF} \u{2764}\u{FE0F} \u{1F494} \u{1F44D} \u{1F44E} \u{1F44F} \u{1F64F} \u{1F44B} \u{1F91D} \u{1F4AA} \u{1F3AE} \u{1F697} \u{1F355} \u{2705} \u{274C}'.split(' ');
const STATUS={online:'Online',idle:'Idle',dnd:'Do not disturb',invisible:'Invisible',offline:'Offline'};

let ws,S=null,creds,myId,retry;
let view='home',server='home',room='',ftab='online',dmRoom='';
const logs={},drafts={},typing={};
let pendingGoto=null,replyTo=null,editing=null,invite=new URLSearchParams(location.search).get('invite');
let prefs={look:'',size:'15px',compact:false,h24:false,sounds:true,members:true,previews:true,quiet:{},people:{},mic:'',cam:'',out:'',ptt:false,pttKey:'Backquote',noise:true};
try{prefs={...prefs,...JSON.parse(localStorage.getItem('prefs'))}}catch{}

const tx=o=>ws&&ws.readyState===1&&ws.send(JSON.stringify(o));
const manage=(op,extra={},id=server)=>tx({t:'manage',op,server:id,...extra});

/* ---------- connection ---------- */
function connect(){
 clearTimeout(retry);
 ws=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host);
 const me=ws;
 ws.onopen=()=>tx({t:'login',...creds});
 ws.onclose=()=>{if(me!==ws)return;if(typeof leave==='function')leave(true);if(S){toast('Reconnecting\u2026');retry=setTimeout(connect,2000)}};
 ws.onmessage=e=>{const d=JSON.parse(e.data),h=HANDLE[d.t];if(h)h(d)};
}
const HANDLE={
 id(d){myId=d.id;$('login').hidden=true;$('app').hidden=false;for(const k in logs)delete logs[k];shown='';
  creds={name:d.name,token:d.token};try{localStorage.setItem('session',JSON.stringify(creds))}catch{}},
 expired(){try{localStorage.removeItem('session')}catch{}location.reload()},
 renamed(d){creds.name=d.name;try{localStorage.setItem('session',JSON.stringify(creds))}catch{}for(const k in logs)delete logs[k];shown='';room='';dmRoom='';view='home'},
 favs(d){favs=d.favs;paintStars()},
 gifs(d){if(gifState&&d.seq===gifState.seq)gifState.done(d)},
 userinfo(d){const b=banners[d.name];if(!b)return;b.img=d.banimg;if(b.wait&&d.banimg)b.wait.style.backgroundImage=`url("${d.banimg}")`},
 refused(d){leave(true,true);toast(d.text)},
 moveto(d){leave(true);join(d.room);view='server';server=d.room.split('/')[0];room=d.room;draw('bottom')},
 notice(d){if(!S)$('lerr').textContent=d.text;else toast(d.text,d.ok)},
 state(d){const first=!S;S=d;if(first)apply();if(pendingGoto&&S.servers[pendingGoto]){view='server';server=pendingGoto;room='';pendingGoto=null}draw();mesh();if(invite){tx({t:'join',code:invite});invite=null;history.replaceState(null,'','/')}},
 history(d){const old=logs[d.room];if(d.before&&old)old.msgs=[...d.msgs,...old.msgs];else logs[d.room]={msgs:d.msgs};logs[d.room].more=d.more;logs[d.room].loading=false;if(d.room===room)drawLog(d.before?'keep':'bottom')},
 msg({msg}){
  const l=logs[msg.room];if(l)l.msgs.push(msg);
  delete typing[msg.room+' '+msg.by];drawTyping();
  const mine=msg.by===S.me,hidden=S.blocked.includes(msg.by),ping=!mine&&(msg.room.startsWith('dm:')||msg.mentions?.includes(S.me));
  if(msg.room===room){drawLog(mine?'bottom':'stick');if(!mine&&!document.hidden)tx({t:'read',room})}
  const hush=quiet(msg.room)||quiet(msg.room.split('/')[0]);
  if(!mine&&!hidden&&(!hush||ping)&&(msg.room!==room||document.hidden)){const u=S.unread[msg.room]||={n:0,at:0};u.n++;if(ping)u.at++;drawRail();drawSide();title()}
  if(ping&&!hidden&&!hush&&S.myStatus!=='dnd'&&(msg.room!==room||document.hidden)){beep(660);toast(msg.by+': '+(msg.text||(msg.poll?'started a poll':'sent an image')).slice(0,80),true,()=>openRoom(msg.room))
   if(!document.hasFocus()&&window.Notification&&Notification.permission==='granted')new Notification(msg.by,{body:msg.text||'Sent an image'})}},
 update({msg}){const l=logs[msg.room];if(!l)return;const i=l.msgs.findIndex(m=>m.id===msg.id);if(i>=0)l.msgs[i]=msg;if(msg.room===room)drawLog('stick')},
 gone(d){const l=logs[d.room];if(l)l.msgs=l.msgs.filter(m=>m.id!==d.id);if(d.room===room)drawLog('stick')},
 typing(d){typing[d.room+' '+d.user]=Date.now()+3500;drawTyping();setTimeout(drawTyping,3600)},
 pins(d){listDialog('Pinned messages',d.msgs,'Nothing is pinned here yet.')},
 search(d){listDialog('Results for \u201c'+d.q+'\u201d',d.msgs,'No messages matched.')},
 goto(d){pendingGoto=d.server},
 ring(d){if(S.blocked.includes(d.from))return;beep(520);setTimeout(()=>beep(520),300);
  modal(d.from+' is calling',[el('div',{class:'ring'},avatar(d.from,80))],[tbtn('Answer',()=>{closeModal();openRoom(d.room);join(d.room)},'btn good'),tbtn('Ignore',closeModal,'btn ghost')])},
 signal(d){signal(d.from,d.data)},
 dropped(){leave(true);toast('A moderator disconnected you from voice.')}
};
$('lf').onsubmit=e=>{e.preventDefault();creds={name:$('nm').value,pass:$('pw').value};$('lerr').textContent='';$('pw').value='';const old=ws;ws=null;old?.close();connect()};

/* ---------- small pieces ---------- */
const user=n=>S.users[n]||{status:'offline'};
function topRole(sv,n){const ids=sv.memberRoles[n]||[];return sv.roles.find(r=>ids.includes(r.id))}
function nameColor(n){if(view==='server'){const r=topRole(S.servers[server],n);if(r&&r.color!=='#99aab5')return r.color}return user(n).color||''}
function avatar(n,size=32,dot,draft){
 const u=draft||user(n);let face;
 if(u.av)face=el('img',{class:'av',src:u.av,alt:''});
 else{let h=0;for(const c of n)h=(h*31+c.charCodeAt(0))%360;face=el('span',{class:'av',style:'background:'+(u.color||`hsl(${h} 45% 48%)`)},u.emoji||(u.display||n)[0].toUpperCase())}
 const w=el('span',{class:'avw'+(u.deco?' deco deco-'+u.deco:''),style:`--s:${size}px`},face);
 if(dot)w.append(el('i',{class:'dot '+u.status,title:STATUS[u.status]}));return w}
function toast(text,ok,onclick){const t=el('div',{class:'toast'+(ok?' ok':''),onclick:()=>{onclick?.();t.remove()}},text);$('toasts').append(t);setTimeout(()=>t.remove(),4500);while($('toasts').children.length>3)$('toasts').firstChild.remove()}
let actx;
function beep(f){if(!prefs.sounds)return;try{actx||=new AudioContext();actx.resume();const o=actx.createOscillator(),g=actx.createGain(),t=actx.currentTime;o.frequency.value=f;g.gain.setValueAtTime(.08,t);g.gain.exponentialRampToValueAtTime(.001,t+.18);o.connect(g).connect(actx.destination);o.start(t);o.stop(t+.2)}catch{}}
function copy(text){navigator.clipboard?.writeText(text).then(()=>toast('Copied.',true),()=>toast('Could not copy.'))}
function time(ts){const d=new Date(ts),t=d.toLocaleTimeString([], {hour:'numeric',minute:'2-digit',hourCycle:prefs.h24?'h23':'h12'}),now=new Date(),y=new Date(now-864e5);
 return d.toDateString()===now.toDateString()?'Today at '+t:d.toDateString()===y.toDateString()?'Yesterday at '+t:d.toLocaleDateString()+' '+t}
function title(){const at=Object.values(S.unread).reduce((a,u)=>a+u.at,0);document.title=(at?`(${at}) `:'')+'Relay'}

/* ---------- popup menus and dialogs ---------- */
let lastPoint={clientX:80,clientY:80};
function popup(node,anchor){
 const p=POP,host=document.fullscreenElement||($('dlg').open?$('dlg'):document.body);if(p.parentNode!==host)host.append(p);p.replaceChildren(node);p.hidden=false;p.style.left=p.style.top='0px';
 if(anchor.isConnected===false)anchor=lastPoint;
 const r=anchor.getBoundingClientRect?anchor.getBoundingClientRect():{left:anchor.clientX,right:anchor.clientX,top:anchor.clientY,bottom:anchor.clientY};
 const w=p.offsetWidth,h=p.offsetHeight;
 let x=r.left,y=r.bottom+6;if(y+h>innerHeight-8)y=Math.max(8,r.top-h-6);x=Math.max(8,Math.min(x,innerWidth-w-8));
 p.style.left=x+'px';p.style.top=y+'px';lastPoint={clientX:x,clientY:y}}
const closePop=()=>{POP.hidden=true};
function menu(items,anchor){
 popup(el('div',{class:'menu'},items.filter(Boolean).map(([ic,label,fn,danger])=>el('button',{type:'button',class:danger?'danger':'',onclick:e=>{e.stopPropagation();closePop();fn()}},icon(ic,17),label))),anchor)}
document.addEventListener('pointerdown',e=>{if(!POP.contains(e.target))closePop()},true);
/* a rebuilt menu must not count its own clicks as outside clicks */
function modal(heading,body,actions,wide){
 const d=$('dlg');d.className=wide?'wide':'';
 document.body.append(POP);
 d.replaceChildren(el('div',{class:'dhead'},el('h2',null,heading),btn('x','Close',closeModal)),el('div',{class:'dbody'},body),actions?.length?el('div',{class:'dfoot'},actions):null||'');
 if(!d.open)d.showModal()}
function closeModal(){closePop();document.body.append(POP);$('dlg').close();$('dlg').replaceChildren()}
const field=(label,node)=>el('label',{class:'field'},el('span',null,label),node);
const toggle=(label,checked,onchange,hint,disabled)=>el('label',{class:'toggle'},el('span',null,el('b',null,label),hint?el('small',null,hint):null),el('input',{type:'checkbox',checked,disabled,onchange:e=>onchange(e.target.checked)}));
function ask(heading,label,value,done,ok='Save'){
 const i=el('input',{value,maxLength:32});const go=()=>{closeModal();done(i.value)};
 i.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();go()}};
 modal(heading,[field(label,i)],[tbtn(ok,go)]);i.focus()}
function confirmBox(heading,text,label,done){modal(heading,[el('p',null,text)],[tbtn('Cancel',closeModal,'btn ghost'),tbtn(label,()=>{closeModal();done()},'btn bad')])}
function squareImage(file,done){createImageBitmap(file).then(i=>{const n=Math.min(i.width,i.height),c=el('canvas',{width:128,height:128});c.getContext('2d').drawImage(i,(i.width-n)/2,(i.height-n)/2,n,n,0,0,128,128);done(c.toDataURL('image/jpeg',.85))},()=>toast('That file is not a picture.'))}

/* ---------- navigation ---------- */
const dm=n=>'dm:'+[S.me,n].sort().join(':');
const other=r=>r.split(':').slice(1).find(n=>n!==S.me);
function openRoom(r){
 if(r.startsWith('dm:')){view='home';dmRoom=r;room=r}else{view='server';server=r.split('/')[0];room=r}
 replyTo=editing=null;$('app').classList.remove('nav');draw('bottom')}
function openHome(){view='home';dmRoom='';room='';draw();}
function openServer(id){view='server';server=id;room=id+'/'+S.servers[id].channels[0];replyTo=editing=null;draw('bottom')}

let shown='';
function draw(scroll){
 if(view==='server'&&!S.servers[server]){view='home';dmRoom=''}
 if(view==='home'){if(dmRoom&&!S.friends.includes(other(dmRoom)))dmRoom='';room=dmRoom}
 else{const sv=S.servers[server],key=room.slice(server.length+1);
  const ok=room.startsWith(server+'/')&&(key.startsWith('v:')?sv.voice.includes(key.slice(2)):sv.channels.includes(key));
  if(!ok)room=sv.channels.length?server+'/'+sv.channels[0]:''}
 $('app').dataset.view=view;
 if(room!==shown){if(shown)drafts[shown]=$('text').value;shown=room;$('text').value=drafts[room]||'';replyTo=editing=null;scroll='bottom';
  if(room){tx({t:'history',room});tx({t:'read',room})}}
 if(room&&S.unread[room]){delete S.unread[room];tx({t:'read',room})}
 $('friendsview').hidden=!(view==='home'&&!room);
 $('chat').hidden=!room;
 drawRail();drawSide();drawTop();drawMembers();drawComposer();if(!$('friendsview').hidden)drawFriends();
 if(room)drawLog(scroll||'stick');drawCall();title()}

function drawRail(){
 const badge=n=>n?el('em',{class:'badge'},n>99?'99+':n):null;
 const dmAt=Object.entries(S.unread).filter(([r])=>r.startsWith('dm:')).reduce((a,[,u])=>a+u.at,0)+S.requests.length;
 const items=[el('button',{class:'srv home',title:'Friends and messages','aria-label':'Friends and messages','aria-current':String(view==='home'),onclick:openHome},el('img',{src:'/logo.png',alt:''}),badge(dmAt)),el('hr')];
 for(const[id,sv]of Object.entries(S.servers)){
  const rooms=Object.entries(S.unread).filter(([r])=>r.startsWith(id+'/'));
  items.push(el('button',{class:'srv'+(rooms.length?' unread':'')+(sv.group?' isgroup':''),title:sv.name,'aria-label':sv.name,oncontextmenu:e=>serverContext(id,e),'aria-current':String(view==='server'&&id===server),onclick:()=>openServer(id)},
   sv.icon?el('img',{src:sv.icon,alt:''}):sv.name.split(/\s+/).map(w=>[...w][0]).join('').slice(0,2).toUpperCase(),badge(rooms.reduce((a,[,u])=>a+u.at,0))))}
 items.push(el('button',{class:'srv add',title:'Add a server','aria-label':'Add a server',onclick:addServer},icon('plus',24)));
 $('rail').replaceChildren(...items)}

function addServer(){
 const name=el('input',{maxLength:32,value:S.me+'\u2019s server'}),code=el('input',{placeholder:'Paste an invite link'});let pic='';
 modal('Add a server',[
  el('h3',null,'Make your own'),field('Server name',name),field('Icon (optional)',el('input',{type:'file',accept:'image/*',onchange:e=>squareImage(e.target.files[0],p=>pic=p)})),
  tbtn('Create server',()=>{tx({t:'server',name:name.value,icon:pic});closeModal()}),
  el('h3',null,'Or join one'),field('Invite link',code),tbtn('Join server',()=>{tx({t:'join',code:code.value});closeModal()},'btn ghost')])}

function drawSide(){
 const head=$('sidehead'),list=$('list'),top=list.scrollTop;
 if(view==='home'){
  head.replaceChildren(el('button',{class:'search',onclick:switcher},icon('search',16),'Find or jump to\u2026'));
  const dms=[...S.friends].sort((a,b)=>(S.unread[dm(b)]?.n||0)-(S.unread[dm(a)]?.n||0)||a.localeCompare(b));
  list.replaceChildren(
   el('button',{class:'item big','aria-current':String(!dmRoom),onclick:openHome},icon('friends'),'Friends',S.requests.length?el('em',{class:'badge'},S.requests.length):null),
   el('h3',null,'Direct messages'),
   ...dms.map(n=>{const u=S.unread[dm(n)];return el('button',{class:'item dm'+(u?' unread':''),'aria-current':String(room===dm(n)),onclick:()=>openRoom(dm(n)),oncontextmenu:onMenu(n,null)},avatar(n,32,true),el('span',{class:'two'},el('b',null,disp(n)),user(n).note?el('small',null,user(n).note):null),u?el('em',{class:'badge'},u.at):null)}),
   dms.length?'':el('p',{class:'hint'},'Add friends to start a message.'));
 }else{
  const sv=S.servers[server],can=p=>sv.perms.includes(p);
  head.replaceChildren(el('button',{class:'svname',onclick:e=>serverMenu(e.currentTarget)},el('b',null,sv.name),icon('down',18)));
  const section=(label,voice)=>el('div',{class:'cat'},el('h3',null,label),can('manageChannels')?btn('plus','Create '+(voice?'voice':'text')+' channel',()=>ask('New '+(voice?'voice':'text')+' channel','Channel name','',name=>manage('channel',{name,voice}),'Create'),'ic mini'):null);
  const chan=(name,voice)=>{
   const key=(voice?'v:':'')+name,id=server+'/'+key,u=S.unread[id],m=sv.meta[key]||{},l=voice?sv.voice:sv.channels;
   const row=el('div',{class:'chan'+(u?' unread':'')+(quiet(id)?' quiet':''),oncontextmenu:e=>channelContext(name,voice,e),'aria-current':String(room===id||(voice&&call===id))},
    el('button',{class:'item',onclick:()=>{if(voice){if(call&&call!==id)return toast('You are already in a call. Leave it first.');if(!call)join(id);openRoom(id)}else openRoom(id)}},voice&&sv.stages.includes(name)?'\u{1F3A4}':icon(m.allow?.length?'lock':voice?'speaker':'hash',18),el('span',null,name),u?.at?el('em',{class:'badge'},u.at):null),
    can('manageChannels')?btn('gear','Edit channel',()=>editChannel(name,voice),'ic mini'):null);
   return row};
  list.replaceChildren(section('Text channels'),...[...new Set(['',...sv.catlist,...sv.channels.map(n=>sv.cats[n]||'')])].flatMap(k=>[k?catHead(k):null,...sv.channels.filter(n=>(sv.cats[n]||'')===k).map(n=>chan(n))].filter(Boolean)),section('Voice channels',true),
   ...sv.voice.flatMap(n=>[chan(n,true),...S.calls.filter(x=>x.room===server+'/v:'+n).map(x=>el('button',{class:'item voiceuser','data-conn':x.id,onclick:e=>profile(x.user,e.currentTarget),oncontextmenu:onMenu(x.user)},avatar(x.user,24),el('span',null,here(x.user)),S.blocked.includes(x.user)||local(x.user).mute&&x.user!==S.me?el('em',{class:'localmute',title:'Muted for you'},icon('speaker',14)):null,x.screen?el('em',{class:'live'},'LIVE'):null,x.cam?icon('cam',14):null,x.mute||!x.speak?icon('micoff',14):null,x.deaf||!x.hear?icon('headoff',14):null))]));
 }
 list.scrollTop=top;
 $('userbar').replaceChildren(
  el('button',{class:'me',title:'Set your status',onclick:e=>statusMenu(e.currentTarget),oncontextmenu:onMenu(S.me)},avatar(S.me,34,true),el('span',{class:'two'},el('b',null,disp(S.me)),el('small',null,user(S.me).note||STATUS[S.myStatus]))),
  btn(muted?'micoff':'mic',muted?'Unmute':'Mute',toggleMute,'ic'+(muted?' off':'')),
  btn(deaf?'headoff':'head',deaf?'Undeafen':'Deafen',toggleDeaf,'ic'+(deaf?' off':'')),
  btn('gear','Settings',settings));
}
function statusMenu(anchor){
 menu([...['online','idle','dnd','invisible'].map(s=>[s===S.myStatus?'check':'more',STATUS[s],()=>tx({t:'status',status:s})]),
  ['edit','Set custom status',()=>ask('Custom status','What\u2019s up?',user(S.me).note||'',note=>tx({t:'status',note}))]],anchor)}
function serverMenu(anchor){
 const sv=S.servers[server],can=p=>sv.perms.includes(p);
 menu([
  sv.code&&['link','Invite people',()=>{const link=location.origin+'/?invite='+sv.code;modal('Invite people to '+sv.name,[field('Invite link',el('input',{readOnly:true,value:link,onclick:e=>e.target.select()}))],[tbtn('Copy link',()=>copy(link))])}],
  (can('manageServer')||can('manageRoles')||can('ban'))&&['gear','Server settings',()=>serverSettings()],
  can('manageChannels')&&['plus','Create channel',()=>ask('New text channel','Channel name','',name=>manage('channel',{name}),'Create')],
  sv.owner!==S.me&&['leave','Leave server',()=>confirmBox('Leave '+sv.name+'?','You will need a new invite to get back in.','Leave',()=>manage('leave')),true]
 ],anchor)}

function drawTop(){
 let ic='friends',name='Friends',topic='';
 if(room.startsWith('dm:')){ic='chat';name=disp(other(room));topic=STATUS[user(other(room)).status]}
 else if(view==='server'&&room){const sv=S.servers[server],key=room.slice(server.length+1),v=key.startsWith('v:');ic=v?'speaker':'hash';name=v?key.slice(2):key;const m=sv.meta[key]||{};topic=[m.topic,m.readonly&&'Read-only',m.slow&&'Slowmode '+m.slow+'s'].filter(Boolean).join(' \u00b7 ')}
 const voiceRoom=room.startsWith('dm:')||room.includes('/v:');
 $('top').replaceChildren(...[
  btn('menu','Show channels',()=>$('app').classList.toggle('nav'),'ic only-mobile'),
  icon(ic,22),el('h1',null,name),el('span',{class:'topic',title:topic},topic),
  voiceRoom&&!call?el('button',{class:'btn good small',onclick:()=>join(room)},icon('phone',16),room.startsWith('dm:')?'Call':'Join voice'):null,
  room?btn('pin','Pinned messages',()=>tx({t:'pins',room})):null,
  room?btn('search','Search this chat',()=>ask('Search this chat','Words or a username','',q=>tx({t:'search',room,q}),'Search')):null,
  view==='server'?btn('users','Show or hide members',()=>{if(innerWidth<=1000)$('app').classList.toggle('mem');else{prefs.members=!prefs.members;savePrefs()}}):null].filter(Boolean))}

function drawMembers(){
 const box=$('members');
 $('app').classList.toggle('nomembers',view!=='server'||!prefs.members);
 if(view!=='server')return box.replaceChildren();
 const sv=S.servers[server],groups=new Map(),put=(k,n)=>{if(!groups.has(k))groups.set(k,[]);groups.get(k).push(n)};
 for(const r of sv.roles)if(r.hoist)groups.set(r.name,[]);groups.set('Online',[]);groups.set('Offline',[]);
 for(const n of[...sv.members].sort()){const h=sv.roles.find(r=>r.hoist&&(sv.memberRoles[n]||[]).includes(r.id));put(user(n).status==='offline'?'Offline':h?h.name:'Online',n)}
 const top=box.scrollTop;
 box.replaceChildren(...[...groups].filter(([,l])=>l.length).flatMap(([g,l])=>[el('h3',null,g+' \u2014 '+l.length),...l.map(n=>el('button',{class:'item member'+(g==='Offline'?' away':''),onclick:e=>profile(n,e.currentTarget),oncontextmenu:onMenu(n,server)},
  avatar(n,32,true),el('span',{class:'two'},el('b',{style:'color:'+nameColor(n)},here(n),sv.owner===n?el('span',{class:'crown',title:'Server owner'},icon('crown',14)):null),user(n).note?el('small',null,user(n).note):null),sv.timeouts[n]?icon('clock',15):null))]));
 box.scrollTop=top}

/* ---------- profile card ---------- */
function profile(n,anchor){
 const sv=view==='server'?S.servers[server]:null,card=profileCard(n),body=card.querySelector('.cardbody');
 if(sv&&sv.members.includes(n)){
  const roles=sv.roles.filter(r=>(sv.memberRoles[n]||[]).includes(r.id));
  if(roles.length)body.append(el('h3',null,'Roles'),el('div',{class:'chips'},roles.map(r=>el('span',{class:'chip'},el('i',{style:'background:'+r.color}),r.name))))}
 const acts=el('div',{class:'cardacts'}),act=(ic,label,fn)=>acts.append(el('button',{type:'button',onclick:e=>{e.stopPropagation();closePop();fn()}},icon(ic,16),label));
 if(n===S.me)act('edit','Edit profile',settings);
 else if(S.friends.includes(n))act('chat','Message',()=>openRoom(dm(n)));
 else if(!S.blocked.includes(n))act('plus',S.requests.includes(n)?'Accept friend':S.outgoing.includes(n)?'Request sent':'Add friend',()=>tx({t:'friend',name:n}));
 acts.append(el('button',{type:'button',onclick:e=>{e.stopPropagation();personMenu(n,anchor)}},icon('more',16),'More options'));
 card.append(acts);popup(card,anchor)}
function rolePicker(n,anchor,id){
 const sv=S.servers[id],mine=new Set(sv.memberRoles[n]||[]);
 popup(el('div',{class:'menu'},el('h3',null,'Roles for '+n),sv.roles.map((r,i)=>toggle(r.name,mine.has(r.id),on=>manage('setrole',{name:n,role:r.id,on},id),'',i<=sv.rank))),anchor)}

/* ---------- friends tab ---------- */
function drawFriends(){
 const tabs=[['online','Online'],['all','All'],['pending','Pending'],['blocked','Blocked'],['add','Add friend']];
 const box=$('friendsview'),nav=el('div',{class:'tabs',role:'tablist'},tabs.map(([k,l])=>el('button',{class:k==='add'?'addtab':'',role:'tab','aria-selected':String(ftab===k),onclick:()=>{ftab=k;drawFriends()}},l,k==='pending'&&S.requests.length?el('em',{class:'badge'},S.requests.length):null)));
 if(ftab==='add'){
  if(box.dataset.tab==='add'&&box.querySelector('form'))return box.firstChild.replaceWith(nav);
  const i=el('input',{placeholder:'Enter a username',maxLength:25,'aria-label':'Username'});
  box.dataset.tab='add';
  box.replaceChildren(nav,el('div',{class:'addbox'},el('h2',null,'Add a friend'),el('p',null,'Type their exact Relay username.'),el('form',{onsubmit:e=>{e.preventDefault();if(i.value.trim())tx({t:'friend',name:i.value});i.value=''}},i,el('button',{class:'btn'},'Send request'))));
  return i.focus()}
 box.dataset.tab=ftab;
 const row=(n,sub,...actions)=>el('div',{class:'friend'},el('button',{class:'who',onclick:e=>profile(n,e.currentTarget),oncontextmenu:onMenu(n,null)},avatar(n,40,true),el('span',{class:'two'},el('b',null,n),el('small',null,sub))),...actions);
 const friendRow=n=>row(n,user(n).note||STATUS[user(n).status],btn('chat','Message',()=>openRoom(dm(n)),'ic round'),btn('phone','Call',()=>{openRoom(dm(n));join(dm(n))},'ic round'),btn('more','More',e=>personMenu(n,e.currentTarget,null),'ic round'));
 let rows=[],empty='';
 const q=box.querySelector('.filter')?.value||'';
 if(ftab==='online'){rows=S.friends.filter(n=>user(n).status!=='offline').sort().map(friendRow);empty='No friends are online right now.'}
 if(ftab==='all'){rows=[...S.friends].sort().map(friendRow);empty='No friends yet. Use Add friend.'}
 if(ftab==='pending'){rows=[...S.requests.map(n=>row(n,'Wants to be your friend',btn('check','Accept',()=>tx({t:'friend',name:n}),'ic round good'),btn('x','Ignore',()=>tx({t:'unfriend',name:n}),'ic round'))),...S.outgoing.map(n=>row(n,'Request sent',btn('x','Cancel request',()=>tx({t:'unfriend',name:n}),'ic round')))];empty='No pending requests.'}
 if(ftab==='blocked'){rows=S.blocked.map(n=>row(n,'Blocked',tbtn('Unblock',()=>tx({t:'unblock',name:n}),'btn ghost small')));empty='You have not blocked anyone.'}
 const filter=()=>{for(const r of box.querySelectorAll('.friend'))r.hidden=!r.querySelector('b').textContent.includes(box.querySelector('.filter').value.toLowerCase())};
 const active=document.activeElement?.classList.contains('filter');
 box.replaceChildren(nav,el('input',{class:'filter',placeholder:'Search','aria-label':'Search friends',value:q,oninput:filter}),el('h3',null,tabs.find(t=>t[0]===ftab)[1]+' \u2014 '+rows.length),el('div',{class:'rows'},rows.length?rows:el('p',{class:'empty'},empty)));
 if(q)filter();if(active)box.querySelector('.filter').focus()}

/* ---------- messages ---------- */
/* Builds DOM nodes only, so message text can never inject HTML. */
const RX=/```\n?([\s\S]+?)```|`([^`\n]+)`|\*\*([^\n]+?)\*\*|__([^\n]+?)__|~~([^\n]+?)~~|\|\|([^\n]+?)\|\||(https?:\/\/[^\s<]+[^\s<.,:;!?)\]'"])|@([a-z0-9_-]+)|\*([^*\n]+?)\*/gi;
function rich(text,depth=0){
 const out=[];let last=0;
 for(const m of text.matchAll(RX)){
  out.push(text.slice(last,m.index));last=m.index+m[0].length;
  const[all,block,code,bold,under,strike,spoil,url,at,ital]=m,inner=t=>depth<3?rich(t,depth+1):[t];
  if(block)out.push(el('pre',null,block.replace(/\n$/,'')));else if(code)out.push(el('code',null,code));
  else if(bold)out.push(el('strong',null,inner(bold)));else if(under)out.push(el('u',null,inner(under)));else if(strike)out.push(el('s',null,inner(strike)));
  else if(spoil)out.push(el('span',{class:'spoiler',tabIndex:0,title:'Spoiler',onclick:e=>e.currentTarget.classList.add('show')},inner(spoil)));
  else if(url)out.push(el('a',{href:url,target:'_blank',rel:'noopener noreferrer'},url));
  else if(at){const n=at.toLowerCase();out.push(S.users[n]||n==='everyone'||(view==='server'&&S.servers[server].roles.some(r=>slugOf(r.name)===n))?el('span',{class:'mention'},all):all)}
  else out.push(el('em',null,inner(ital)))}
 out.push(text.slice(last));return out}
const slugOf=v=>v.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');
const canMod=()=>view==='server'&&S.servers[server].perms.includes('manageMessages');

function message(m,prev){
 const day=!prev||new Date(prev.ts).toDateString()!==new Date(m.ts).toDateString();
 const group=!day&&prev.by===m.by&&m.ts-prev.ts<420000&&!m.reply;
 const out=[];
 if(day)out.push(el('div',{class:'day'},el('span',null,new Date(m.ts).toLocaleDateString([], {month:'long',day:'numeric',year:'numeric'}))));
 if(S.blocked.includes(m.by))return[...out,el('div',{class:'m blocked'},'Message from a blocked user')];
 const d=el('div',{class:'m'+(group?' group':'')+(m.mentions?.includes(S.me)?' ping':''),'data-id':m.id});
 if(m.quote)d.append(el('button',{class:'quote',type:'button',onclick:()=>{const t=$('log').querySelector(`[data-id="${CSS.escape(m.reply)}"]`);if(t){t.scrollIntoView({block:'center'});t.classList.add('flash');setTimeout(()=>t.classList.remove('flash'),1200)}}},icon('reply',14),el('b',null,m.quote.by&&here(m.quote.by)),el('span',null,m.quote.text)));
 d.append(group?el('time',{class:'side',title:time(m.ts)},new Date(m.ts).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit',hourCycle:prefs.h24?'h23':'h12'}).replace(/\s?[AP]M/i,'')):el('button',{class:'side',type:'button',onclick:e=>profile(m.by,e.currentTarget),oncontextmenu:onMenu(m.by)},avatar(m.by,40)));
 const body=el('div',{class:'mbody'});d.append(body);
 if(!group)body.append(el('div',{class:'mhead'},el('button',{type:'button',style:'color:'+nameColor(m.by),onclick:e=>profile(m.by,e.currentTarget),oncontextmenu:onMenu(m.by)},here(m.by)),vb(m.by),el('time',null,time(m.ts)),m.pinned?icon('pin',13):null));
 if(editing===m.id){
  const t=el('textarea',{value:m.text,rows:2,maxLength:2000,'aria-label':'Edit message'});
  const done=ok=>{editing=null;if(ok&&t.value!==m.text)tx({t:'edit',id:m.id,text:t.value});drawLog('stick')};
  t.onkeydown=e=>{if(e.key==='Escape')done();if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();done(true)}};
  body.append(t,el('small',null,'Enter to save \u00b7 '),tbtn('Save',()=>done(true),'link'),tbtn('Cancel',()=>done(),'link'));setTimeout(()=>t.focus())}
 else if(m.text&&!(prefs.previews!==false&&/^https?:\/\/\S+$/.test(m.text)&&IMG.test(m.text)))body.append(el('div',{class:'text'},rich(m.text),m.edited?el('small',{class:'edited'},' (edited)'):null));
 if(m.poll)body.append(pollView(m));
 body.append(...attachments(m));
 if(m.img)body.append(el('img',{class:'pic',src:m.img,alt:'Image from '+m.by,onload:scrollDown,onclick:()=>modal('Image from '+m.by,[el('img',{class:'bigpic',src:m.img,alt:''})],[],true)}));
 const reacts=Object.entries(m.reacts||{});
 if(reacts.length)body.append(el('div',{class:'reacts'},reacts.map(([e,l])=>el('button',{type:'button',class:l.includes(S.me)?'mine':'',title:l.join(', '),onclick:()=>tx({t:'react',id:m.id,emoji:e})},e+' '+l.length))));
 const own=m.by===S.me,isDm=m.room.startsWith('dm:');
 const react=e=>emojiPicker(e.currentTarget,x=>tx({t:'react',id:m.id,emoji:x}));
 const reply=()=>{replyTo=m;drawComposer();$('text').focus()};
 const more=a=>menu([['reply','Reply',reply],['smile','Add reaction',()=>emojiPicker(a,x=>tx({t:'react',id:m.id,emoji:x}))],m.text&&['link','Copy text',()=>copy(m.text)],(isDm||canMod())&&['pin',m.pinned?'Unpin':'Pin',()=>tx({t:'pin',id:m.id})],own&&['edit','Edit',()=>{editing=m.id;drawLog('stick')}],(own||(!isDm&&canMod()))&&['trash','Delete',()=>confirmBox('Delete message?','This cannot be undone.','Delete',()=>tx({t:'del',id:m.id})),true]],a);
 d.append(el('div',{class:'tools'},btn('smile','Add reaction',react),btn('reply','Reply',reply),own?btn('edit','Edit',()=>{editing=m.id;drawLog('stick')}):null,own||(!isDm&&canMod())?btn('trash','Delete (Shift)',()=>tx({t:'del',id:m.id}),'ic q'):null,(isDm||canMod())?btn('pin','Pin (Shift)',()=>tx({t:'pin',id:m.id}),'ic q'):null,btn('more','More',e=>more(e.currentTarget))));
 d.oncontextmenu=e=>{if(e.target.closest('a,textarea,img,video'))return;e.preventDefault();more({clientX:e.clientX,clientY:e.clientY})};
 return[...out,d]}

let cache=new Map(),cacheRoom='';
function drawLog(mode){
 const log=$('log'),l=logs[room];
 const stick=log.scrollHeight-log.scrollTop-log.clientHeight<90,fromBottom=log.scrollHeight-log.scrollTop,top=log.scrollTop;
 if(cacheRoom!==room){cache=new Map();cacheRoom=room}
 if(!l){log.replaceChildren(el('p',{class:'empty'},'Loading\u2026'));return}
 const name=room.startsWith('dm:')?disp(other(room)):room.split('/')[1].replace('v:','');
 const next=new Map(),nodes=[];
 const keep=(key,sig,make)=>{let c=cache.get(key);if(!c||c.sig!==sig)c={sig,nodes:make()};next.set(key,c);nodes.push(...c.nodes)};
 keep('grow','',()=>[el('div',{class:'grow'})]);
 if(l.more)keep('older',String(l.msgs[0]?.ts),()=>[tbtn('Load older messages',()=>{if(l.loading)return;l.loading=true;tx({t:'history',room,before:l.msgs[0]?.ts})},'btn ghost small older')]);
 else keep('start',name,()=>[el('div',{class:'start'},el('h2',null,room.startsWith('dm:')?name:'Welcome to '+(room.includes('/v:')?'':'#')+name),el('p',null,room.startsWith('dm:')?'This is the start of your messages with '+name+'.':'This is the start of the channel. Say hello.'))]);
 const look=[S.me,prefs.h24,prefs.previews,canMod()].join();
 let prev=null;
 for(const m of l.msgs){
  const u=user(m.by),sig=JSON.stringify([m,prev&&[prev.by,prev.ts],editing===m.id,S.blocked.includes(m.by),here(m.by),nameColor(m.by),(u.av||'').length,u.emoji,u.color,u.deco,m.quote&&here(m.quote.by),time(m.ts),look]);
  keep(m.id,sig,()=>message(m,prev));prev=m}
 cache=next;
 const wanted=new Set(nodes);for(const n of[...log.childNodes])if(!wanted.has(n))n.remove();
 nodes.forEach((n,i)=>{if(log.childNodes[i]!==n)log.insertBefore(n,log.childNodes[i]||null)});
 if(mode==='keep')log.scrollTop=log.scrollHeight-fromBottom;else if(mode==='bottom'||stick){log.scrollTop=log.scrollHeight;log.dataset.stick='1';return}else log.scrollTop=top;
 delete log.dataset.stick}

function listDialog(heading,msgs,empty){
 modal(heading,msgs.length?msgs.map(m=>el('div',{class:'found'},avatar(m.by,32),el('div',null,el('b',null,m.by),el('time',null,time(m.ts)),el('div',{class:'text'},rich(m.text||'')),m.img?el('img',{class:'pic',src:m.img,alt:''}):null))):[el('p',{class:'empty'},empty)])}

/* ---------- composer ---------- */
function sendBlocked(){
 if(view!=='server'||!room)return '';const sv=S.servers[server],m=sv.meta[room.slice(server.length+1)]||{};
 if(sv.timeouts[S.me]>Date.now())return 'You are timed out';
 if(!sv.perms.includes('send'))return 'You do not have permission to send messages';
 if(m.readonly&&!sv.perms.includes('manageMessages'))return 'This channel is read-only';return ''}
function drawComposer(){
 const no=sendBlocked(),t=$('text');
 t.disabled=!!no;$('att').disabled=$('emo').disabled=$('gifbtn').disabled=$('go').disabled=!!no;
 t.placeholder=no||(room?'Message '+(room.startsWith('dm:')?'@'+other(room):'#'+room.split('/')[1].replace('v:','')):'Message');
 $('replybar').hidden=!replyTo;
 if(replyTo)$('replybar').replaceChildren(el('span',null,'Replying to ',el('b',null,replyTo.by)),btn('x','Cancel reply',()=>{replyTo=null;drawComposer()},'ic mini'));
 grow()}
const grow=()=>{const t=$('text');t.style.height='auto';t.style.height=Math.min(t.scrollHeight||40,160)+'px'};
$('send').onsubmit=e=>{e.preventDefault();const text=$('text').value;if(!text.trim()||!room||ws.readyState!==1)return;tx({t:'msg',room,text,reply:replyTo?.id});$('text').value='';drafts[room]='';replyTo=null;$('suggest').hidden=true;drawComposer()};
let lastType=0,picks=[],pickAt=0;
$('text').oninput=()=>{grow();if($('text').value&&Date.now()-lastType>2000){lastType=Date.now();tx({t:'typing',room})}suggest()};
function suggest(){
 const t=$('text'),m=t.value.slice(0,t.selectionStart).match(/@([a-z0-9_-]*)$/i),box=$('suggest');
 const cm=t.value.match(/^\/(\w*)$/);
 if(cm){picks=Object.keys(COMMANDS).filter(c=>c.startsWith(cm[1])).map(c=>'/'+c);box.hidden=!picks.length;pickAt=0;return paintSuggest()}
 picks=[];if(m&&view==='server'){const sv=S.servers[server],q=m[1].toLowerCase();
  picks=[...sv.members.filter(n=>n!==S.me),...(sv.perms.includes('mentionEveryone')?['everyone',...sv.roles.map(r=>slugOf(r.name))]:[])].filter(n=>n.startsWith(q)).slice(0,6)}
 box.hidden=!picks.length;pickAt=0;paintSuggest()}
function paintSuggest(){$('suggest').replaceChildren(...picks.map((n,i)=>el('button',{type:'button',class:i===pickAt?'on':'',onclick:()=>complete(n)},n[0]==='/'?[el('b',null,n),el('small',null,COMMANDS[n.slice(1)])]:[S.users[n]?avatar(n,22):icon('users',18),'@'+n])))}
const COMMANDS={poll:'Question | answer | answer',shrug:'add a shrug',tableflip:'flip a table',me:'say what you are doing',spoiler:'hide your message',roll:'random number',flip:'flip a coin'};
function complete(n){const t=$('text');if(n[0]==='/'){t.value=n+' ';t.focus();$('suggest').hidden=true;picks=[];return}const at=t.selectionStart,before=t.value.slice(0,at).replace(/@[a-z0-9_-]*$/i,'@'+n+' ');t.value=before+t.value.slice(at);t.focus();t.setSelectionRange(before.length,before.length);$('suggest').hidden=true;picks=[]}
$('text').onkeydown=e=>{
 if(!$('suggest').hidden){
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();pickAt=(pickAt+(e.key==='ArrowDown'?1:picks.length-1))%picks.length;return paintSuggest()}
  if(e.key==='Tab'||(e.key==='Enter'&&$('text').value.trim()!==picks[pickAt])){e.preventDefault();return complete(picks[pickAt])}
  if(e.key==='Escape'){$('suggest').hidden=true;return}}
 if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('send').requestSubmit()}
 if(e.key==='Escape'&&replyTo){replyTo=null;drawComposer()}
 if(e.key==='ArrowUp'&&!$('text').value){const m=[...(logs[room]?.msgs||[])].reverse().find(m=>m.by===S.me);if(m){e.preventDefault();editing=m.id;drawLog('stick')}}};
function drawTyping(){
 const now=Date.now(),who=Object.entries(typing).filter(([k,t])=>k.startsWith(room+' ')&&t>now).map(([k])=>k.slice(room.length+1)).filter(n=>!S.blocked.includes(n));
 $('typing').textContent=!who.length?'':who.length>3?'Several people are typing\u2026':who.join(', ')+(who.length>1?' are':' is')+' typing\u2026'}
function sendImage(f){
 if(!f||!room||sendBlocked())return;if(!/^image\/(png|jpeg|gif|webp)$/.test(f.type))return toast('Only PNG, JPG, GIF or WebP images work.');if(f.size>1e6)return toast('Pick an image under 1 MB.');
 const target=room,r=new FileReader();r.onload=()=>tx({t:'msg',room:target,img:r.result,reply:replyTo?.id});r.readAsDataURL(f)}
$('att').append(icon('plus'));$('emo').append(icon('smile'));$('go').append(icon('send'));
$('att').onclick=()=>$('file').click();
$('file').onchange=()=>{sendImage($('file').files[0]);$('file').value=''};
$('text').onpaste=e=>{const f=[...e.clipboardData.files][0];if(f){e.preventDefault();sendImage(f)}};
$('chat').ondragover=e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault()};
$('chat').ondrop=e=>{if(e.dataTransfer.files.length){e.preventDefault();sendImage(e.dataTransfer.files[0])}};
function emojiPicker(anchor,done){popup(el('div',{class:'emojis'},EMOJI.map(e=>el('button',{type:'button',onclick:()=>{closePop();done(e)}},e))),anchor)}
$('gifbtn').onclick=()=>gifPicker($('gifbtn'));
$('emo').onclick=()=>emojiPicker($('emo'),e=>{const t=$('text');t.setRangeText(e,t.selectionStart,t.selectionEnd,'end');t.focus();grow()});

/* ---------- quick switcher (Ctrl or Cmd + K) ---------- */
function switcher(){
 const all=[...S.friends.map(n=>({ic:'chat',label:n,go:()=>openRoom(dm(n))})),...Object.entries(S.servers).flatMap(([id,s])=>s.channels.map(c=>({ic:'hash',label:c,sub:s.name,go:()=>openRoom(id+'/'+c)})))];
 const list=el('div',{class:'results'}),i=el('input',{placeholder:'Where to?','aria-label':'Search'});let found=[];
 const paint=()=>{const q=i.value.toLowerCase();found=all.filter(x=>(x.label+' '+(x.sub||'')).toLowerCase().includes(q)).slice(0,8);list.replaceChildren(...found.map(x=>el('button',{type:'button',class:'item',onclick:()=>{closeModal();x.go()}},icon(x.ic,18),el('span',null,x.label),x.sub?el('small',null,x.sub):null)))};
 i.oninput=paint;i.onkeydown=e=>{if(e.key==='Enter'&&found[0]){e.preventDefault();closeModal();found[0].go()}};
 modal('Jump to',[i,list]);paint();i.focus()}
document.addEventListener('keydown',e=>{if(!S)return;if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();switcher()}if(e.key==='Escape')closePop()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&S&&room){delete S.unread[room];tx({t:'read',room});drawRail();drawSide();title()}});
/* timeouts end on their own */
setInterval(()=>{if(S&&room)drawComposer()},15000);
$('shade').onclick=()=>$('app').classList.remove('nav','mem');

/* ---------- server settings ---------- */
let stab='overview',srole=null,sid=null;
function serverSettings(tab){
 sid=server;const sv=S.servers[sid];const can=p=>sv.perms.includes(p);
 const tabs=[can('manageServer')&&['overview','Overview'],can('manageRoles')&&['roles','Roles'],can('ban')&&['bans','Bans'],can('manageServer')&&['emoji','Emojis'],can('manageRoles')&&['auto','Auto role']].filter(Boolean);
 if(!tabs.length)return;stab=tabs.some(t=>t[0]===(tab||stab))?(tab||stab):tabs[0][0];
 const nav=el('div',{class:'tabs'},tabs.map(([k,l])=>el('button',{type:'button','aria-selected':String(k===stab),onclick:()=>serverSettings(k)},l)));
 let body=[],foot=[];
 if(stab==='emoji')body=emojiTab(sid);else if(stab==='auto')body=autoTab(sid);else if(stab==='overview'){
  let ic=sv.icon;const name=el('input',{value:sv.name,maxLength:32});
  body=[field('Server name',name),field('Server icon',el('input',{type:'file',accept:'image/*',onchange:e=>squareImage(e.target.files[0],p=>ic=p)})),tbtn('Remove icon',()=>ic='','btn ghost small'),
   sv.code?el('div',null,el('h3',null,'Invite link'),el('p',null,location.origin+'/?invite='+sv.code),tbtn('Make a new link',()=>{manage('newcode',{},sid);closeModal()},'btn ghost small')):null,
   sv.owner===S.me?el('div',null,el('h3',null,'Danger zone'),tbtn('Delete server',()=>confirmBox('Delete '+sv.name+'?','All its channels and messages will be gone for good.','Delete server',()=>manage('delserver',{},sid)),'btn bad')):null];
  foot=[tbtn('Save changes',()=>{manage('rename',{name:name.value,icon:ic},sid);closeModal()})]}
 if(stab==='bans')body=sv.bans.length?sv.bans.map(n=>el('div',{class:'friend'},avatar(n,32),el('b',{class:'who'},n),tbtn('Unban',()=>{manage('unban',{name:n},sid);afterSave()},'btn ghost small'))):[el('p',{class:'empty'},'No one is banned.')];
 if(stab==='roles'){
  if(!sv.roles.some(r=>r.id===srole))srole='everyone';
  const list=el('div',{class:'rolelist'},
   sv.roles.map(r=>el('button',{type:'button','aria-current':String(srole===r.id),onclick:()=>{srole=r.id;serverSettings()}},el('i',{style:'background:'+r.color}),r.name)),
   el('button',{type:'button','aria-current':String(srole==='everyone'),onclick:()=>{srole='everyone';serverSettings()}},el('i',{style:'background:#99aab5'}),'@everyone'),
   el('button',{type:'button',onclick:()=>{manage('role',{create:true},sid);srole='new';afterSave()}},icon('plus',15),'New role'));
  const idx=sv.roles.findIndex(r=>r.id===srole),r=sv.roles[idx],every=!r,locked=!every&&idx<=sv.rank;
  const picked=new Set(every?sv.everyone:r.perms);
  const name=el('input',{value:every?'@everyone':r.name,maxLength:24,disabled:every||locked}),color=el('input',{type:'color',value:every?'#99aab5':r.color,disabled:every||locked});
  let hoist=!!r?.hoist;
  const edit=el('div',{class:'roleedit'},
   locked?el('p',{class:'warn'},'This role is at or above yours, so you cannot change it.'):null,
   every?el('p',null,'These apply to every member.'):[field('Role name',name),field('Color',color),toggle('Show separately in member list',hoist,v=>hoist=v,'',locked),
    el('div',{class:'inline'},tbtn('Move up',()=>{manage('role',{id:r.id,move:-1},sid);afterSave()},'btn ghost small'),tbtn('Move down',()=>{manage('role',{id:r.id,move:1},sid);afterSave()},'btn ghost small'),tbtn('Delete role',()=>confirmBox('Delete '+r.name+'?','Members lose this role.','Delete',()=>{manage('role',{id:r.id,remove:true},sid);srole='everyone';afterSave()}),'btn bad small'))],
   el('h3',null,'Permissions'),
   Object.entries(PERM_TEXT).filter(([k])=>!(every&&k==='admin')).map(([k,[l,h]])=>toggle(l,picked.has(k),v=>v?picked.add(k):picked.delete(k),h,locked||!sv.perms.includes(k))));
  body=[el('div',{class:'roles'},list,edit)];
  if(!locked)foot=[el('small',null,'Higher roles outrank lower ones.'),tbtn('Save role',()=>{manage('role',{id:srole,name:name.value,color:color.value,hoist,perms:[...picked]},sid);toast('Role saved.',true)})]}
 modal(sv.name+' settings',[nav,...body],foot,true)}
/* redraw the open settings window once the server has answered */
function afterSave(){const before=S;const t=setInterval(()=>{if(S===before)return;clearInterval(t);if(!$('dlg').open||!S.servers[sid])return;if(srole==='new')srole=S.servers[sid].roles.at(-1)?.id;server=sid;serverSettings()},60);setTimeout(()=>clearInterval(t),4000)}

function editChannel(name,voice){
 const id=server,sv=S.servers[id],m=sv.meta[(voice?'v:':'')+name]||{},allow=new Set(m.allow||[]);
 const nm=el('input',{value:name,maxLength:24}),topic=el('input',{value:m.topic||'',maxLength:120}),slow=el('select',null,[0,5,10,30,60,300].map(v=>new Option(v?v+' seconds':'Off',v)));
 slow.value=m.slow||0;let ro=!!m.readonly,priv=allow.size>0;
 const who=el('div',{class:'indent',hidden:!priv},sv.roles.length?sv.roles.map(r=>toggle(r.name,allow.has(r.id),v=>v?allow.add(r.id):allow.delete(r.id))):el('p',{class:'hint'},'No roles yet. Only admins and the owner will see it.'));
 modal('Edit '+(voice?'voice':'text')+' channel',[field('Name',nm),field('Topic',topic),
  toggle('Private channel',priv,v=>{priv=v;who.hidden=!v},'Only chosen roles and admins can see it'),who,
  voice?null:toggle('Read-only',ro,v=>ro=v,'Only people who manage messages can post'),voice?null:field('Slowmode',slow)],
  [tbtn('Delete channel',()=>confirmBox('Delete '+name+'?','Its messages will be gone for good.','Delete',()=>manage('delchannel',{name,voice},id)),'btn bad'),
   tbtn('Save changes',()=>{let a=priv?[...allow].filter(x=>x!=='nobody'):[];if(priv&&!a.length){const first=sv.roles.find(r=>r.perms.includes('admin'))||sv.roles[0];if(!first)return toast('Create a role first to make a channel private.');return toast('Pick at least one role.')}manage('editchannel',{name,voice,next:nm.value,topic:topic.value,allow:a,readonly:ro,slow:+slow.value},id);closeModal()})])}

/* ---------- user settings ---------- */
function savePrefs(){try{localStorage.setItem('prefs',JSON.stringify(prefs))}catch{}apply();draw()}
function apply(){const h=document.documentElement;h.dataset.look=prefs.look;h.style.setProperty('--size',prefs.size);document.body.classList.toggle('compact',prefs.compact)}
let utab='profile';
async function settings(tab){
 if(typeof tab==='string')utab=tab;
 const nav=el('div',{class:'tabs'},[['profile','Profile'],['account','Account'],['voice','Voice and video'],['look','Appearance']].map(([k,l])=>el('button',{type:'button','aria-selected':String(k===utab),onclick:()=>settings(k)},l)));
 const pick=(key,list,after)=>{const s=el('select',{onchange:()=>{prefs[key]=s.value;savePrefs();after?.()}},list.map(([v,t])=>new Option(t,v)));s.value=prefs[key];return s};
 const check=(key,label,hint)=>toggle(label,prefs[key],v=>{prefs[key]=v;savePrefs()},hint);
 let body=[],foot=[tbtn('Log out',()=>{leave(true);tx({t:'logout'})},'btn ghost')];
 if(utab==='profile'){
  const u=user(S.me);
  if(u.hasBanner&&banners[S.me]?.ver!==u.hasBanner){banners[S.me]={ver:u.hasBanner};tx({t:'userinfo',name:S.me});for(let i=0;i<40&&banners[S.me].img===undefined;i++)await new Promise(r=>setTimeout(r,50))}
  const links={...u.links};
  const d={av:u.av,emoji:u.emoji,color:u.color,bio:u.bio,display:u.display,pronouns:u.pronouns,banner:u.banner,effect:u.effect,deco:u.deco,note:u.note,since:u.since,banimg:u.hasBanner?banners[S.me]?.img||'':''};
  let newBanner;
  const preview=el('div',{class:'preview'}),paint=()=>preview.replaceChildren(profileCard(S.me,d));
  const text=(key,max,area)=>el(area?'textarea':'input',{value:d[key],maxLength:max,rows:3,oninput:e=>{d[key]=e.target.value;paint()}});
  const colour=(key,fallback)=>el('input',{type:'color',value:d[key]||fallback,oninput:e=>{d[key]=e.target.value;paint()}});
  const choose=(key,list)=>{const s=el('select',{onchange:()=>{d[key]=s.value;paint()}},list.map(v=>new Option(v?v[0].toUpperCase()+v.slice(1):'None',v)));s.value=d[key]||'';return s};
  body=[preview,field('Display name',text('display',32)),field('Pronouns',text('pronouns',30)),field('About me',text('bio',190,true)),
   field('Profile picture',el('input',{type:'file',accept:'image/*',onchange:e=>squareImage(e.target.files[0],p=>{d.av=p;paint()})})),tbtn('Remove picture',()=>{d.av='';paint()},'btn ghost small'),
   field('Avatar emoji (when there is no picture)',text('emoji',8)),
   field('Banner picture',el('input',{type:'file',accept:'image/*',onchange:e=>bannerImage(e.target.files[0],p=>{d.banimg=newBanner=p;paint()})})),tbtn('Remove banner picture',()=>{d.banimg=newBanner='';paint()},'btn ghost small'),
   field('Banner color',colour('banner','#5b2bd0')),field('Name color',colour('color','#b69cff')),
   field('Profile effect',choose('effect',['','sparkles','snow','hearts','fire','bubbles','confetti','stars','rain','christmas'])),
   field('Avatar decoration',choose('deco',['','relay','gold','neon','rainbow','fire','ice','cats','dogs','foxes','pandas','penguins','bunnies','frogs','reindeer'])),
   ...[['youtube','YouTube link','https://youtube.com/@you'],['roblox','Roblox link','https://roblox.com/users/123/profile'],['spotify','Spotify link','https://open.spotify.com/user/you']].map(([k,l,p])=>field(l,el('input',{value:links[k]||'',placeholder:p,oninput:e=>{links[k]=e.target.value.trim()}})))];
  paint();
  foot.push(tbtn('Save profile',()=>{for(const k of ['youtube','roblox','spotify'])if((links[k]||'')!==((u.links||{})[k]||''))tx({t:'link',kind:k,url:links[k]||''});tx({t:'profile',av:d.av,emoji:d.emoji,color:d.color,bio:d.bio,display:d.display,pronouns:d.pronouns,banner:d.banner,effect:d.effect,deco:d.deco,banimg:newBanner});if(newBanner!==undefined)delete banners[S.me];toast('Profile saved.',true)}))}
 if(utab==='account'){
  const name=el('input',{value:S.me,maxLength:24,autocomplete:'off'}),next=el('input',{type:'password',placeholder:'Leave empty to keep it',autocomplete:'new-password'}),again=el('input',{type:'password',autocomplete:'new-password'}),pass=el('input',{type:'password',autocomplete:'current-password'});
  body=[el('p',{class:'hint'},'Changing your username keeps your friends, servers and messages.'),field('Username',name),field('New password',next),field('New password again',again),field('Current password (needed to save)',pass)];
  foot.push(tbtn('Update account',()=>{if(next.value!==again.value)return toast('The new passwords do not match.');if(!pass.value)return toast('Enter your current password.');leave(true);tx({t:'account',name:name.value,next:next.value,pass:pass.value});pass.value=next.value=again.value=''}))}
 if(utab==='voice'){
  let devices=[];try{devices=await navigator.mediaDevices.enumerateDevices()}catch{}
  const list=kind=>[['','Default'],...devices.filter(x=>x.kind===kind&&x.deviceId&&x.deviceId!=='default').map((x,i)=>[x.deviceId,x.label||'Device '+(i+1)])];
  const key=tbtn(prefs.pttKey,()=>{key.textContent='Press a key\u2026';addEventListener('keydown',e=>{e.preventDefault();e.stopPropagation();if(e.code!=='Escape'){prefs.pttKey=e.code;savePrefs()}key.textContent=prefs.pttKey},{once:true,capture:true})},'btn ghost small');
  body=[field('Microphone',pick('mic',list('audioinput'),restartMic)),field('Camera',pick('cam',list('videoinput'))),'setSinkId' in HTMLMediaElement.prototype?field('Speakers',pick('out',list('audiooutput'),sinks)):null,
   toggle('Noise suppression',prefs.noise,v=>{prefs.noise=v;savePrefs();restartMic()},'Cuts background noise from your mic'),
   toggle('Push to talk',prefs.ptt,v=>{prefs.ptt=v;savePrefs();applyAudio()},'Your mic only works while you hold the key (computer only)'),field('Push to talk key',key),
   el('p',{class:'hint'},'Device names appear after you have joined a call once. Right-click anyone to set their volume up to 200%.')]}
 if(utab==='look')body=[field('Theme',pick('look',[['','Relay'],['dark','Dark'],['dusk','Dusk'],['light','Light'],['classic','Classic'],['black','Black'],['neon','Neon']])),
  field('Text size',pick('size',[['13px','Small'],['15px','Medium'],['18px','Large']])),check('compact','Compact messages'),check('h24','24-hour clock'),check('previews','Show link previews and media','Loads pictures and videos from the sites people link'),check('sounds','Play sounds'),check('nosnow','Turn off falling snow'),
  window.Notification&&Notification.permission==='default'?tbtn('Turn on desktop notifications',()=>Notification.requestPermission(),'btn ghost small'):null];
 modal('Settings',[nav,...body],foot,true)}
function bannerImage(file,done){createImageBitmap(file).then(i=>{const c=el('canvas',{width:600,height:220}),k=Math.max(600/i.width,220/i.height);c.getContext('2d').drawImage(i,(600-i.width*k)/2,(220-i.height*k)/2,i.width*k,i.height*k);done(c.toDataURL('image/jpeg',.85))},()=>toast('That file is not a picture.'))}

/* stay logged in (extras.js and call.js load first) */
addEventListener('load',()=>{try{const saved=JSON.parse(localStorage.getItem('session'));if(saved?.token){creds=saved;connect()}}catch{}});
