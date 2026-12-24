/* Snow, animal effects, call sounds, camera flip. Loads after the other scripts. */
Object.assign(EFFECTS,{christmas:'🎄'});

const snow=el('div',{class:'snow','aria-hidden':'true'},Array.from({length:45},(_,i)=>{const s=2+i%4;
 return el('i',{style:`left:${(i*37)%100}%;width:${s}px;height:${s}px;opacity:${.3+(i%5)*.12};animation-duration:${7+i%9}s;animation-delay:-${(i*1.7)%14}s`})}));
document.body.append(snow);
const apply0=apply;apply=()=>{apply0();snow.hidden=!!prefs.nosnow};apply();

/* notes: [pitch, start in seconds] */
function tune(notes,type='sine',len=.16){if(!prefs.sounds)return;try{actx||=new AudioContext();actx.resume();
 for(const[f,at]of notes){const o=actx.createOscillator(),g=actx.createGain(),t=actx.currentTime+at;o.type=type;o.frequency.value=f;
  g.gain.setValueAtTime(.09,t);g.gain.exponentialRampToValueAtTime(.001,t+len);o.connect(g).connect(actx.destination);o.start(t);o.stop(t+len+.02)}}catch{}}
const SOUND={
 incoming:()=>tune([[659,0],[784,.15],[988,.3],[784,.5],[988,.65],[1319,.8]],'triangle',.22),
 calling:()=>tune([[440,0],[480,0],[440,.45],[480,.45]],'sine',.35),
 mute:()=>tune([[500,0],[330,.08]]),unmute:()=>tune([[330,0],[500,.08]]),
 deafen:()=>tune([[440,0],[294,.09],[196,.18]],'triangle'),undeafen:()=>tune([[196,0],[294,.09],[440,.18]],'triangle'),
 hangup:()=>tune([[480,0],[360,.14],[240,.28]],'square',.12),
 share:()=>tune([[523,0],[659,.09],[784,.18],[1047,.27]]),unshare:()=>tune([[1047,0],[784,.09],[523,.18]])};

const mute0=toggleMute;toggleMute=()=>{mute0();muted||deaf?SOUND.mute():SOUND.unmute()};
const deaf0=toggleDeaf;toggleDeaf=()=>{deaf0();deaf?SOUND.deafen():SOUND.undeafen()};
const screen0=toggleScreen;toggleScreen=async()=>{const was=!!scr;await screen0();if(!!scr!==was)scr?SOUND.share():SOUND.unshare()};
const leave0=leave;leave=(silent,refused)=>{const was=!!call;leave0(true,refused);if(was&&!silent)SOUND.hangup()};

/* incoming: ring until the box is closed, up to 30 seconds */
let ringer;
HANDLE.ring=(orig=>d=>{if(S.blocked.includes(d.from))return;
 const sounds=prefs.sounds;prefs.sounds=false;orig(d);prefs.sounds=sounds;
 clearInterval(ringer);let n=0;SOUND.incoming();
 ringer=setInterval(()=>{if(!$('dlg').open||!$('dlg').querySelector('.ring')||++n>14)return clearInterval(ringer);SOUND.incoming()},2000)})(HANDLE.ring);

/* outgoing: tone while you wait alone in a direct call */
let waited=0,waitingIn='';
setInterval(()=>{if(!call||!call.startsWith('dm:')){waitingIn='';return}
 if(waitingIn!==call){waitingIn=call;waited=0}
 if(S.calls.some(x=>x.room===call&&x.id!==myId))waited=99;else if(waited++<10)SOUND.calling()},3000);

/* flip between front and back camera on phones */
let facing='user';
async function flipCam(){if(!camTrack)return;const mine=call,next=facing==='user'?'environment':'user';
 camTrack.onended=null;camTrack.stop();
 const get=f=>navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:f}}}).then(s=>s.getVideoTracks()[0]);
 let t;try{t=await get(next);facing=next}catch{try{t=await get(facing)}catch{toast('Could not switch cameras.')}}
 if(call!==mine){t?.stop();return}
 camTrack=t||null;await setTracks();announce();drawCall()}
const draw0=drawCall;drawCall=()=>{draw0();const c=$('controls');c.querySelector('.flip')?.remove();
 if(camTrack&&matchMedia('(pointer:coarse)').matches)c.append(el('button',{type:'button',class:'btn ghost small flip',onclick:flipCam},'Flip camera'))};

/* slash commands: the server checks permissions for each one */
EMOJI.push(...'🎅 🤶 🎄 🎁 ⛄ ❄️ 🦌 🔔 🍪 🥛 🕯️ 🌟 🐱 🐶 🦊 🐼 🐧 🐰 🐸 💀 🫡 🥹 🤝 🫶'.split(' ').filter(e=>!EMOJI.includes(e)));
const send0=$('send').onsubmit;
$('send').onsubmit=e=>{const m=$('text').value.trim().match(/^\/(kick|ban|report|category|stage|emoji|link)(?:\s+(\S+))?(?:\s+(.+))?$/i);if(!m)return send0(e);e.preventDefault();
 const cmd=m[1].toLowerCase(),a=m[2]||'',rest=m[3]||'',who=a.replace(/^@/,'').toLowerCase();
 if(cmd==='report')tx({t:'report',name:who,why:rest});
 else if(cmd==='link')tx({t:'link',kind:a.toLowerCase(),url:rest});
 else if(view!=='server')return toast('Use that command inside a server.');
 else if(cmd==='kick'||cmd==='ban'){if(!who)return toast('Add a name after the command.');confirmBox('/'+cmd,cmd+' '+who+'?','Yes',()=>manage(cmd,{name:who}))}
 else if(cmd==='category')manage('category',{channel:room.split('/')[1],name:[a,rest].join(' ').trim()});
 else if(cmd==='stage')manage('stage',{name:[a,rest].join(' ').trim()});
 else{const id=server,f=el('input',{type:'file',accept:'image/*',onchange:()=>squareImage(f.files[0],img=>manage('emoji',{name:who,img},id))});modal('Add emoji :'+who+':',[f],[tbtn('Done',closeModal,'btn ghost')])}
 $('text').value='';$('suggest').hidden=true};

/* show :name: as the server's own emoji */
const log0=drawLog;drawLog=mode=>{log0(mode);const em=view==='server'&&S.servers[server]?.emojis;if(!em)return;
 const w=document.createTreeWalker($('log'),NodeFilter.SHOW_TEXT),nodes=[];while(w.nextNode())if(/:[a-z0-9_]{2,20}:/.test(w.currentNode.data))nodes.push(w.currentNode);
 for(const n of nodes){if(n.parentElement.closest('code,pre,textarea'))continue;
  n.replaceWith(...n.data.split(/(:[a-z0-9_]{2,20}:)/).map(p=>{const k=p.slice(1,-1);return p.startsWith(':')&&Object.hasOwn(em,k)?el('img',{class:'cemoji',src:em[k],alt:p,title:p}):p}))}};

/* linked accounts on profile cards */
const card0=profileCard;profileCard=(n,draft)=>{const c=card0(n,draft),l=user(n).links||{};
 c.querySelector('.cardbody').append(...Object.entries(l).map(([k,url])=>el('a',{class:'btn ghost small',href:url,target:'_blank',rel:'noopener noreferrer'},{youtube:'YouTube',roblox:'Roblox',spotify:'Spotify'}[k])));return c};

/* command menu: type / to see them all */
const CMDS=[['report','name reason'],['kick','name'],['ban','name'],['category','name'],['stage','name'],['emoji','name'],['verify','name',1],['unverify','name',1],['siteban','name',1],['siteunban','name',1],['autorole','role name, or off'],['reactrole','emoji role name'],['verifyserver','on or off',2]];
const isAdmin=()=>(user(S.me).badges||[]).includes('admin');
const type0=$('text').oninput;$('text').oninput=e=>{type0(e);const m=$('text').value.match(/^\/(\w*)$/);if(!m)return;picks=[];
 const list=CMDS.filter(([c,,adm])=>c.startsWith(m[1].toLowerCase())&&(!adm||(adm===2?S.me==='misty':isAdmin())));$('suggest').hidden=!list.length;
 $('suggest').replaceChildren(...list.map(([c,h])=>el('button',{type:'button',onclick:()=>{const t=$('text');t.value='/'+c+' ';t.focus();$('suggest').hidden=true}},'/'+c+' ',el('small',null,h))))};
const send1=$('send').onsubmit;$('send').onsubmit=e=>{const m=$('text').value.trim().match(/^\/(verify|unverify|siteban|siteunban)\s+@?(\S+)$/i);if(!m)return send1(e);e.preventDefault();
 const op=m[1].toLowerCase(),name=m[2],go=()=>tx({t:'siteadmin',op,name});op==='siteban'?confirmBox('Ban account','Ban '+name+' from all of Relay?','Ban',go):go();$('text').value='';$('suggest').hidden=true};

/* badges on profile cards */
const card1=profileCard;profileCard=(n,draft)=>{const c=card1(n,draft);
 c.querySelector('h2').after(el('div',{class:'badges'},(user(n).badges||[]).map(b=>el('span',{class:'pb pb-'+b},{verified:'Verified',dev:'🛠 Developer',admin:'🛡 Admin'}[b]))));return c};

/* server browser */
HANDLE.discover=d=>{const mine=view==='server'&&S.servers[server]?.perms.includes('manageServer')?server:null,sv=mine&&S.servers[mine];
 modal('Discover servers',[sv?tbtn(sv.public?'Remove '+sv.name+' from Discover':'List '+sv.name+' in Discover',()=>{manage('public',{on:!sv.public},mine);closeModal()},'btn ghost small'):null,
  ...(d.list.length?d.list.map(s=>el('div',{class:'disc'},s.icon?el('img',{src:s.icon,alt:''}):null,el('span',null,el('b',null,s.name),s.verified?badge():null,el('small',null,' '+s.count+' members')),
   tbtn(S.servers[s.id]?'Open':'Join',()=>{closeModal();S.servers[s.id]?openServer(s.id):tx({t:'discjoin',id:s.id})},'btn small'))):[el('p',null,'No public servers yet. Open your server, then come back here to list it.')])],[tbtn('Close',closeModal,'btn ghost')])};
const rail0=drawRail;drawRail=()=>{rail0();$('rail').append(el('button',{class:'srv add',title:'Discover servers','aria-label':'Discover servers',onclick:()=>tx({t:'discover'})},'🧭'))};

/* animal avatar effects: ears or antlers and a nose. The avatar is the circle at 50,50, radius 33 */
{const P=(d,f)=>`<path d="${d}" fill="${f}"/>`,C=(x,y,r,f)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${f}"/>`,E=(x,y,rx,ry,f,a=0)=>`<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${f}" transform="rotate(${a} ${x} ${y})"/>`;
const both=s=>s+`<g transform="matrix(-1 0 0 1 100 0)">${s}</g>`,nose=(f,r=5)=>E(50,61,r,r*.75,f),whisk='<path d="M34 61L14 57M34 65L15 68" stroke="#fff" stroke-width="1.4"/>';
const ART={
 cats:both(P('M18 36L20 4L43 20Z','#555')+P('M23 29L24 12L36 21Z','#ff9fb8')+whisk)+nose('#ff7f9f',4),
 dogs:both(E(19,33,10,21,'#8a5a32',28))+nose('#222',7),
 foxes:both(P('M17 38L17 1L44 20Z','#e8701a')+P('M22 30L22 10L36 21Z','#fff')+whisk)+nose('#222',4),
 pandas:both(C(25,22,13,'#111'))+nose('#111'),
 penguins:P('M43 58L57 58L50 70Z','#ff9a1f')+P('M27 22Q50 0 73 22Q50 14 27 22Z','#1b2430'),
 bunnies:both(E(35,12,8,20,'#eee',-10)+E(35,13,4,14,'#ff9fb8',-10))+nose('#ff7f9f',4),
 frogs:both(C(32,19,12,'#46b45a')+C(32,18,7,'#fff')+C(32,18,3.5,'#111')),
 reindeer:both('<path d="M36 22Q28 14 24 1M29 13L13 9M26 7L32 0M21 11L18 2" stroke="#b07a46" stroke-width="4.5" fill="none" stroke-linecap="round"/>'+E(18,31,9,5,'#8a5a32',35))+C(50,61,7,'#e3263f')+C(48,59,2,'#fff')};
document.head.append(el('style',{},Object.entries(ART).map(([k,a])=>`.deco-${k}::after{border:0;border-radius:0;inset:-25%;background:url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${a}</svg>`)}") center/contain no-repeat}`).join('')))}

/* mute a screen share: someone else's sound for you, or your own shared sound for everyone */
const hushed=new Set();
const sinks0=sinks;sinks=()=>{sinks0();for(const id of hushed){const a=peers[id]?.audio[3];if(a)a.muted=true;const b=boosts[id+':3'];if(b)b.gain.gain.value=0}};
const draw1=drawCall;drawCall=()=>{draw1();for(const t of $('stage').children){const[id,kind]=t.dataset.key.split(':');if(kind!=='screen')continue;
 const mine=id===String(myId),track=mine?scr?.getAudioTracks()[0]:null;let b=t.querySelector('.hush');
 if(mine&&!track){b?.remove();continue}
 if(!b){b=el('button',{type:'button',class:'btn small hush',onclick:e=>{e.stopPropagation();const own=id===String(myId),a=own&&scr?.getAudioTracks()[0];if(a)a.enabled=!a.enabled;else hushed.has(id)?hushed.delete(id):hushed.add(id);sinks();drawCall()}});t.querySelector('.tilebtns').append(b)}
 const off=mine?!track.enabled:hushed.has(id);b.textContent=off?'Unmute screen':'Mute screen'}};

/* offer the Windows app to browser visitors, not to people already in an app */
if(/Windows/.test(navigator.userAgent)&&!/Electron|; wv/.test(navigator.userAgent)){
 let gone;try{gone=localStorage.getItem('nogetapp')}catch{}
 if(!gone){const bar=el('div',{class:'getapp'},el('a',{href:'/download.html',target:'_blank',rel:'noopener'},'⬇ Download the full version'),
  el('button',{type:'button','aria-label':'Close',onclick:()=>{bar.remove();try{localStorage.setItem('nogetapp','1')}catch{}}},'×'));document.body.append(bar)}}

/* categories: right-click the channel list, drag text channels onto a heading */
const canChans=()=>view==='server'&&S.servers[server]?.perms.includes('manageChannels');
function newCategory(){const id=server;ask('New category','Category name','',name=>manage('newcat',{name},id),'Create')}
function newStage(){const id=server;ask('New stage','Stage name','',name=>manage('stage',{name},id),'Create')}
function dropInto(node,cat){node.ondragover=e=>e.preventDefault();node.ondrop=e=>{e.preventDefault();const d=e.dataTransfer.getData('text'),n=S.servers[server].channels[+d.slice(1)];if(d[0]==='t'&&n)manage('category',{channel:n,name:cat})}}
function catHead(k){const h=el('div',{class:'cat drop'},el('h3',null,k),canChans()?el('button',{type:'button',class:'ic mini',title:'Delete category','aria-label':'Delete category',onclick:()=>{const id=server;confirmBox('Delete '+k+'?','Its channels are kept.','Delete',()=>manage('delcat',{name:k},id))}},'×'):null);if(canChans())dropInto(h,k);return h}
const side0=drawSide;drawSide=()=>{side0();if(!canChans())return;const h=[...document.querySelectorAll('.cat h3')].find(x=>x.textContent==='Text channels');if(h)dropInto(h.parentElement,'')};
document.addEventListener('contextmenu',e=>{const h=e.target.closest('.cat,.chan')||document.querySelector('.chan')?.parentElement;if(!canChans()||!h?.parentElement||e.defaultPrevented)return;
 const list=document.querySelector('.chan')?.parentElement;if(!list?.contains(e.target))return;e.preventDefault();popMenu(e,mi('plus','Create category',newCategory),mi('plus','Create stage',newStage))});

/* roles and verified servers */
const send2=$('send').onsubmit;$('send').onsubmit=e=>{const m=$('text').value.trim().match(/^\/(autorole|reactrole|verifyserver)(?:\s+(.+))?$/i);if(!m)return send2(e);e.preventDefault();
 const cmd=m[1].toLowerCase(),a=(m[2]||'').trim();if(view!=='server')return toast('Use that command inside a server.');
 if(cmd==='verifyserver')tx({t:'siteadmin',op:'verifyserver',server,on:a!=='off'});
 else if(cmd==='autorole')manage('autorole',{role:a});
 else{const[emoji,...r]=a.split(/\s+/);manage('reactrole',{channel:room.split('/')[1],emoji,role:r.join(' ')})}
 $('text').value='';$('suggest').hidden=true};
const side1=drawSide;drawSide=()=>{side1();if(view!=='server'||!S.servers[server]?.verified)return;const b=document.querySelector('.svname b');if(b&&!b.querySelector('.vb'))b.append(badge())};

/* white verified badge */
function badge(){return el('span',{class:'vb',title:'Verified','aria-label':'Verified'})}
function vb(n){return (user(n).badges||[]).includes('verified')?badge():null}

/* server settings: emojis */
function emojiTab(id){const em=S.servers[id].emojis,again=()=>setTimeout(()=>{if($('dlg').open)serverSettings('emoji')},600);
 const name=el('input',{placeholder:'emoji_name',maxLength:20}),file=el('input',{type:'file',accept:'image/*',onchange:()=>{const n=name.value.trim().toLowerCase();if(!/^[a-z0-9_]{2,20}$/.test(n)){file.value='';return toast('Type a name first: 2-20 letters, numbers or _.')}squareImage(file.files[0],img=>{manage('emoji',{name:n,img},id);again()})}});
 return[field('Name',name),field('Picture',file),...Object.entries(em).map(([n,src])=>el('div',{class:'disc'},el('img',{src,alt:''}),el('span',null,':'+n+':'),el('button',{type:'button',class:'btn ghost small',onclick:()=>{manage('emoji',{name:n},id);again()}},'Delete')))]}
const picker0=emojiPicker;emojiPicker=(anchor,done)=>{picker0(anchor,done);const em=view==='server'&&S.servers[server]?.emojis;if(anchor!==$('emo')||!em)return;
 document.querySelector('.emojis')?.prepend(...Object.entries(em).map(([n,src])=>el('button',{type:'button',title:':'+n+':',onclick:()=>{closePop();done(':'+n+':')}},el('img',{class:'cemoji',src,alt:n}))))};

/* group chats */
const friendsToPick=()=>S.friends.filter(n=>n!=='relay_bot');
function newGroup(){const picked=new Set(),name=el('input',{placeholder:'Group name',maxLength:40});
 modal('New group chat',[field('Name',name),...(friendsToPick().length?friendsToPick().map(n=>el('label',{class:'disc'},el('input',{type:'checkbox',onchange:e=>e.target.checked?picked.add(n):picked.delete(n)}),el('span',null,disp(n)))):[el('p',null,'Add some friends first.')])],
 [tbtn('Create',()=>{tx({t:'group',action:'create',name:name.value,members:[...picked]});closeModal()},'btn')])}
function editGroup(id){const s=S.servers[id],name=el('input',{value:s.name,maxLength:40});let icon;
 modal('Group settings',[field('Name',name),field('Picture',el('input',{type:'file',accept:'image/*',onchange:e=>squareImage(e.target.files[0],img=>{icon=img})})),el('h3',null,'Add a friend'),
  ...friendsToPick().filter(n=>!s.members.includes(n)).map(n=>tbtn('Add '+disp(n),()=>{tx({t:'group',action:'add',id,member:n});closeModal()},'btn ghost small'))],
 [tbtn('Leave group',()=>confirmBox('Leave '+s.name+'?','You will need to be added again.','Leave',()=>tx({t:'group',action:'leave',id})),'btn ghost'),tbtn('Save',()=>{tx({t:'group',action:'edit',id,name:name.value,icon});closeModal()},'btn')])}
const side2=drawSide;drawSide=()=>{side2();document.querySelector('.groupbtn')?.remove();if(view==='server'&&S.servers[server]?.group){const id=server;document.querySelector('.svname')?.parentElement.append(el('button',{type:'button',class:'btn small groupbtn',onclick:()=>editGroup(id)},'Group settings'))}};

/* Spotify "listening to". Uses Spotify's browser sign-in (PKCE), so no secret is needed. */
const store={get:k=>{try{return localStorage.getItem(k)}catch{return null}},set:(k,v)=>{try{v==null?localStorage.removeItem(k):localStorage.setItem(k,v)}catch{}}};
const b64=a=>btoa(String.fromCharCode(...a)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
async function connectSpotify(){if(!S.spotify)return toast('The site owner has not set up Spotify yet.');
 const v=b64(crypto.getRandomValues(new Uint8Array(48))),state=b64(crypto.getRandomValues(new Uint8Array(12)));store.set('sp_v',v);store.set('sp_s',state);
 const c=b64(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v))));
 location.href='https://accounts.spotify.com/authorize?'+new URLSearchParams({client_id:S.spotify,response_type:'code',redirect_uri:location.origin+'/',scope:'user-read-currently-playing',code_challenge_method:'S256',code_challenge:c,state})}
const back=new URLSearchParams(location.search);let spCode=back.get('state')&&back.get('state')===store.get('sp_s')?back.get('code'):null;
if(spCode){store.set('sp_s');history.replaceState(null,'','/')}
let access='',expires=0;
async function token(body){const r=await fetch('https://accounts.spotify.com/api/token',{method:'POST',body:new URLSearchParams({client_id:S.spotify,...body})});
 if(!r.ok){toast('Spotify sign-in failed. Press Connect Spotify again.');if(r.status===400)store.set('sp_r');throw 0}const j=await r.json();access=j.access_token;expires=Date.now()+(j.expires_in-60)*1000;store.set('sp_o',S.me);if(j.refresh_token)store.set('sp_r',j.refresh_token)}
async function playing(){if(!S?.spotify)return;let text='';
 try{if(spCode){const code=spCode;spCode=null;await token({grant_type:'authorization_code',code,redirect_uri:location.origin+'/',code_verifier:store.get('sp_v')});toast('Spotify connected.',true)}
  if(!store.get('sp_r')||store.get('sp_o')!==S.me)return;if(Date.now()>expires)await token({grant_type:'refresh_token',refresh_token:store.get('sp_r')});
  const r=await fetch('https://api.spotify.com/v1/me/player/currently-playing',{headers:{Authorization:'Bearer '+access}});
  if(r.status===403)toast('Spotify blocked this account. Add it under User Management in your Spotify app.');if(r.status===200){const j=await r.json();if(j.is_playing&&j.item)text=('Listening to '+j.item.name+' by '+(j.item.artists||[]).map(a=>a.name).join(', ')).slice(0,100)}}catch{}
 tx({t:'activity',text})}
setTimeout(playing,3000);setInterval(playing,20000);
const card2=profileCard;profileCard=(n,draft)=>{const c=card2(n,draft),h=c.querySelector('h2');if(h&&vb(n))h.append(vb(n));
 if(user(n).activity)c.querySelector('.cardbody').append(el('p',null,'🎵 '+user(n).activity));
 if(n===S.me)c.querySelector('.cardbody').append(el('button',{type:'button',class:'btn ghost small',onclick:()=>{if(store.get('sp_r')){store.set('sp_r');tx({t:'activity',text:''});toast('Spotify disconnected.',true)}else connectSpotify()}},store.get('sp_r')?'Disconnect Spotify':'Connect Spotify'));return c};

/* server settings: role given on join */
function autoTab(id){const s=S.servers[id],sel=el('select',{onchange:()=>manage('autorole',{role:sel.value||'off'},id)},el('option',{value:''},'No role'),...s.roles.map(r=>el('option',{value:r.name},r.name)));
 sel.value=s.roles.find(r=>r.id===s.autorole)?.name||'';return[field('Role new members get',sel),s.roles.length?null:el('p',null,'Create a role in the Roles tab first.')]}

/* dragging with the mouse: channels, voice channels and categories */
const side3=drawSide;drawSide=()=>{side3();const list=$('list');if(!canChans())return;let cat='',voice=false;
 for(const n of list.children){if(n.classList.contains('cat')){const k=n.querySelector('h3').textContent;voice=k==='Voice channels';cat=k==='Text channels'||voice?'':k;Object.assign(n.dataset,{kind:cat?'cat':'head',name:cat,cat,voice:voice?1:''})}
  else if(n.classList.contains('chan'))Object.assign(n.dataset,{kind:'chan',name:n.querySelector('.item > span').textContent,cat:voice?'':cat,voice:voice?1:''})}};
let held=null,dragged=false;
$('list').addEventListener('pointerdown',e=>{dragged=false;const n=e.target.closest('[data-kind]');if(e.button||e.pointerType==='touch'||!canChans()||!n||n.dataset.kind==='head'||e.target.closest('.mini'))return;held={...n.dataset,x:e.clientX,y:e.clientY};e.preventDefault()});
addEventListener('pointermove',e=>{if(!held)return;if(Math.hypot(e.clientX-held.x,e.clientY-held.y)>6){dragged=true;document.body.classList.add('dragging')}
 document.querySelector('.over')?.classList.remove('over');if(dragged)document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-kind]')?.classList.add('over')});
addEventListener('pointerup',e=>{const d=held;held=null;document.body.classList.remove('dragging');document.querySelector('.over')?.classList.remove('over');if(!d||!dragged)return;
 const to=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-kind]')?.dataset,sv=S.servers[server];if(!to||!!to.voice!==!!d.voice)return;
 const move=(all,a,b)=>{const c=all.filter(x=>x!==a);c.splice(c.indexOf(b)+(all.indexOf(a)<all.indexOf(b)?1:0),0,a);return c};
 if(d.kind==='cat'){const cats=[...new Set([...sv.catlist,...Object.values(sv.cats)])];if(to.cat&&to.cat!==d.name)manage('catorder',{list:move(cats,d.name,to.cat)});return}
 if(!d.voice&&to.cat!==d.cat)manage('category',{channel:d.name,name:to.cat});
 if(to.kind==='chan'&&to.name!==d.name)manage('order',{list:move(d.voice?sv.voice:sv.channels,d.name,to.name),voice:!!d.voice})});
$('list').addEventListener('click',e=>{if(dragged){dragged=false;e.stopPropagation();e.preventDefault()}},true);

/* stage: speakers and audience */
const draw2=drawCall;drawCall=()=>{draw2();$('stagepanel')?.remove();if(!call||call.startsWith('dm:'))return;const[id,key]=call.split('/'),n=key.slice(2),s=S.servers[id];if(!s?.stages.includes(n))return;
 const on=s.onstage[n]||[],hands=s.hands[n]||[],mod=s.perms.includes('moveVoice'),talks=u=>on.includes(u)||(S.calls.find(x=>x.room===call&&x.user===u)?.speak);
 const people=[...new Set(S.calls.filter(x=>x.room===call).map(x=>x.user))],send=(action,user)=>tx({t:'stagectl',id,name:n,action,user});
 const row=u=>el('div',{class:'disc'},avatar(u,28),el('span',{class:'nm'},disp(u)+(hands.includes(u)?' ✋':'')),mod&&u!==S.me&&(on.includes(u)||!talks(u))?tbtn(on.includes(u)?'Move to audience':'Bring up',()=>send(on.includes(u)?'down':'up',u),'btn ghost small'):null);
 const me=on.includes(S.me)?tbtn('Leave the stage',()=>send('down'),'btn ghost small'):mod?null:tbtn(hands.includes(S.me)?'Lower hand':'✋ Raise hand',()=>send('hand'),'btn small');
 const a=people.filter(talks),b=people.filter(u=>!talks(u));
 $('controls').before(el('div',{id:'stagepanel'},el('h3',null,'Speakers — '+a.length),...a.map(row),el('h3',null,'Audience — '+b.length),...b.map(row),me))};

/* hold Shift for quick delete and pin */
for(const ev of['keydown','keyup','mousemove'])addEventListener(ev,e=>document.body.classList.toggle('shift',e.shiftKey));
addEventListener('blur',()=>document.body.classList.remove('shift'));

/* close DMs, and group chats live under Direct messages */
const side4=drawSide;drawSide=()=>{side4();if(view!=='home')return;const list=$('list'),closed=prefs.closed||=[];
 const names=[...S.friends].sort((a,b)=>(S.unread[dm(b)]?.n||0)-(S.unread[dm(a)]?.n||0)||a.localeCompare(b));
 list.querySelectorAll('.item.dm').forEach((row,i)=>{const n=names[i];if(closed.includes(n)&&!S.unread[dm(n)]&&dmRoom!==dm(n))return void(row.hidden=true);
  row.append(el('span',{class:'x',role:'button',title:'Close DM',onclick:e=>{e.stopPropagation();closed.push(n);try{localStorage.setItem('prefs',JSON.stringify(prefs))}catch{}if(dmRoom===dm(n))openHome();else drawSide()}},'×'))});
 const h=[...list.querySelectorAll('h3')].find(x=>x.textContent==='Direct messages');
 h?.before(el('div',{class:'cat'},el('h3',null,'Group chats'),btn('plus','New group chat',newGroup,'ic mini')),...Object.entries(S.servers).filter(([,s])=>s.group).map(([id,s])=>el('button',{class:'item',onclick:()=>openServer(id)},s.icon?el('img',{src:s.icon,alt:'',class:'cemoji'}):'👥',el('span',null,s.name))))};
const openRoom0=openRoom;openRoom=r=>{if(r.startsWith('dm:')&&prefs.closed)prefs.closed=prefs.closed.filter(n=>n!==other(r));openRoom0(r)};

/* every emoji, grouped, with :names: like Discord */
const BYNAME=new Map(Object.values(EMOJI_SETS).flat().flatMap(([e,...n])=>n.map(x=>[x,e])));
const swapNames=s=>s.replace(/:([a-z0-9_+-]+):/g,(m,n)=>!(view==='server'&&S.servers[server]?.emojis?.[n]&&Object.hasOwn(S.servers[server].emojis,n))&&BYNAME.get(n)||m);
const type1=$('text').oninput;$('text').oninput=e=>{const t=$('text'),v=swapNames(t.value);if(v!==t.value){const tail=t.value.length-t.selectionStart;t.value=v;t.selectionStart=t.selectionEnd=v.length-tail}type1(e)};
const send3=$('send').onsubmit;$('send').onsubmit=e=>{$('text').value=swapNames($('text').value);return send3(e)};
emojiPicker=(anchor,done)=>{const box=el('div',{class:'emojis'}),out=el('div'),pick=v=>()=>{closePop();done(v)};
 const find=el('input',{placeholder:'Search emoji, like sob','aria-label':'Search emoji',oninput:()=>draw(find.value.trim().toLowerCase())});
 const draw=q=>{const sv=view==='server'&&S.servers[server],mine=anchor===$('emo')&&sv?Object.entries(sv.emojis).filter(([n])=>n.includes(q)):[];
  out.replaceChildren(...(mine.length?[el('div',{class:'sec'},sv.name),...mine.map(([n,src])=>el('button',{type:'button',title:':'+n+':',onclick:pick(':'+n+':')},el('img',{class:'cemoji',src,alt:n})))]:[]),
   ...Object.entries(EMOJI_SETS).flatMap(([g,l])=>{const m=l.filter(([,...n])=>n.some(x=>x.includes(q)));return m.length?[el('div',{class:'sec'},g),...m.map(([e,n])=>el('button',{type:'button',title:':'+n+':',onclick:pick(e)},e))]:[]}))};
 draw('');box.append(find,out);out.style.display='contents';popup(box,anchor)};

/* desktop notifications for DMs and mentions */
addEventListener('click',()=>{if(window.Notification&&Notification.permission==='default')Notification.requestPermission()},{once:true});
