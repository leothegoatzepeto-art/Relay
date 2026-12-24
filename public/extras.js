'use strict';
/* Links, embeds, GIFs, profile looks and the right-click menus. */

/* ---------- names ---------- */
const disp=(n,sid)=>(sid&&S.servers[sid]?.nicks[n])||user(n).display||n;
const here=n=>disp(n,view==='server'?server:null);

/* ---------- media and embeds ---------- */
const IMG=/\.(png|jpe?g|gif|webp)(\?[^#]*)?$/i,VID=/\.(mp4|webm|mov)(\?[^#]*)?$/i,AUD=/\.(mp3|ogg|wav)(\?[^#]*)?$/i;
function youtubeId(url){try{const u=new URL(url),h=u.hostname.replace(/^(www|m)\./,'');const id=h==='youtu.be'?u.pathname.slice(1):h==='youtube.com'?(u.searchParams.get('v')||u.pathname.match(/^\/(shorts|embed|live)\/([\w-]{11})/)?.[2]):'';return /^[\w-]{11}$/.test(id||'')?id:''}catch{return''}}
let favs=[];
const isFav=url=>favs.some(f=>f.url===url);
function star(url,prev){
 const b=el('button',{type:'button',class:'star'+(isFav(url)?' on':''),title:'Favorite','aria-label':'Favorite','data-fav':url,onclick:e=>{e.stopPropagation();const on=!isFav(url);favs=on?[{url,preview:prev||url},...favs]:favs.filter(f=>f.url!==url);tx({t:'fav',url,preview:prev,on});paintStars()}},icon('star',17));return b}
function paintStars(){for(const b of document.querySelectorAll('[data-fav]'))b.classList.toggle('on',isFav(b.dataset.fav))}
function scrollDown(){const l=$('log');if(l.dataset.stick)l.scrollTop=l.scrollHeight}
function picture(url,isGif){
 const img=el('img',{class:'pic',src:url,alt:'Shared image',referrerPolicy:'no-referrer',onload:scrollDown,onclick:()=>modal('Image',[el('img',{class:'bigpic',src:url,referrerPolicy:'no-referrer',alt:''}),el('a',{href:url,target:'_blank',rel:'noopener noreferrer'},'Open original')],[],true)});
 const box=el('div',{class:'media'},img,isGif?star(url):null);
 img.onerror=()=>box.replaceWith(el('a',{href:url,target:'_blank',rel:'noopener noreferrer'},url));
 return box}
function attachments(m){
 if(prefs.previews===false)return[];
 const clean=(m.text||'').replace(/```[\s\S]*?```|`[^`\n]*`|\|\|[\s\S]*?\|\||<https?:[^>]*>/g,' ');
 const urls=[...new Set(clean.match(/https?:\/\/[^\s<>|]+[^\s<>|.,:;!?)\]'"]/gi)||[])].slice(0,4),out=[];
 for(const url of urls){
  const yt=youtubeId(url),e=(m.embeds||[]).find(x=>x.url===url);
  if(yt)out.push(youtube(yt,url,e));
  else if(IMG.test(url))out.push(picture(url,/\.gif(\?|$)/i.test(url)));
  else if(VID.test(url))out.push(el('video',{class:'pic',src:url,controls:true,preload:'metadata',onloadedmetadata:scrollDown}));
  else if(AUD.test(url))out.push(el('audio',{src:url,controls:true,preload:'none'}));
  else if(e)out.push(el('div',{class:'embed'},el('small',null,e.site),el('a',{class:'etitle',href:url,target:'_blank',rel:'noopener noreferrer'},e.title),e.desc?el('p',null,e.desc):null,e.image?el('img',{src:e.image,alt:'',referrerPolicy:'no-referrer',onload:scrollDown,onerror:ev=>ev.target.remove()}):null))}
 return out}
function youtube(id,url,e){
 const box=el('div',{class:'embed yt'},el('small',null,'YouTube'),el('a',{class:'etitle',href:url,target:'_blank',rel:'noopener noreferrer'},e?.title||'YouTube video'));
 const thumb=el('button',{type:'button',class:'thumb','aria-label':'Play video',onclick:()=>thumb.replaceWith(el('iframe',{src:'https://www.youtube-nocookie.com/embed/'+id+'?autoplay=1',allow:'autoplay; encrypted-media; picture-in-picture; fullscreen',referrerPolicy:'strict-origin-when-cross-origin',allowFullscreen:true,title:'YouTube video'}))},el('img',{src:'https://i.ytimg.com/vi/'+id+'/hqdefault.jpg',alt:'',onload:scrollDown}),el('span',null,icon('play',28)));
 box.append(thumb);return box}
function pollView(m){
 const total=m.poll.votes.reduce((a,l)=>a+l.length,0);
 return el('div',{class:'poll'},el('b',null,m.poll.q),m.poll.options.map((o,i)=>{const l=m.poll.votes[i],pct=total?Math.round(l.length*100/total):0;
  return el('button',{type:'button',class:l.includes(S.me)?'mine':'',title:l.join(', '),onclick:()=>tx({t:'vote',id:m.id,i})},el('i',{style:`width:${pct}%`}),el('span',null,o),el('em',null,l.length+' \u00b7 '+pct+'%'))}),el('small',null,total+(total===1?' vote':' votes')))}

/* ---------- GIF picker ---------- */
let gifSeq=0,gifState=null;
function gifPicker(anchor){
 const input=el('input',{placeholder:'Search KLIPY','aria-label':'Search GIFs'}),grid=el('div',{class:'gifgrid'}),foot=el('small',null,'GIF search powered by KLIPY');
 let tab=favs.length?'fav':'trend',timer;
 const tabs=el('div',{class:'tabs'});
 const paintTabs=()=>tabs.replaceChildren(...[['fav','Favorites'],['trend','Trending']].map(([k,l])=>el('button',{type:'button','aria-selected':String(tab===k),onclick:e=>{e.stopPropagation();tab=k;input.value='';load()}},l)));
 const cell=g=>el('div',{class:'gif'},el('button',{type:'button',class:'pick',title:g.title||'Send GIF',onclick:()=>{if(!room||sendBlocked())return;tx({t:'msg',room,text:g.url,reply:replyTo?.id});replyTo=null;drawComposer();closePop()}},el('img',{src:g.preview,alt:g.title||'GIF',loading:'lazy',referrerPolicy:'no-referrer'})),star(g.url,g.preview));
 const load=(pos)=>{
  paintTabs();const q=input.value.trim();
  if(!q&&tab==='fav'){gifState=null;gifSeq++;grid.replaceChildren(...(favs.length?favs.map(cell):[el('p',{class:'hint'},'No favorites yet. Press the star on any GIF.')]));return}
  if(!pos)grid.replaceChildren(el('p',{class:'hint'},'Loading\u2026'));
  gifState={seq:++gifSeq,done:d=>{
   if(!d.more)grid.replaceChildren();grid.querySelector('.more')?.remove();
   if(d.off)return grid.replaceChildren(el('p',{class:'hint'},'GIF search needs a free key. The site owner gets one at partner.klipy.com and sets it as KLIPY_KEY on the host. Favorites and pasted GIF links work without it.'));
   if(d.error)return grid.append(el('p',{class:'hint'},d.error));
   grid.append(...d.results.map(cell));if(!grid.children.length)grid.append(el('p',{class:'hint'},'No GIFs found.'));
   if(d.next&&d.results.length)grid.append(tbtn('Load more',e=>{e.stopPropagation();load(d.next)},'btn ghost small more'))}};
  tx({t:'gifs',q,pos,seq:gifSeq})};
 input.oninput=()=>{clearTimeout(timer);timer=setTimeout(()=>load(),350)};
 popup(el('div',{class:'gifs'},input,tabs,grid,foot),anchor);load();if(innerWidth>700)input.focus()}

/* ---------- profile looks ---------- */
const EFFECTS={sparkles:'\u2726',snow:'\u2744',hearts:'\u2665',fire:'\u{1F525}',bubbles:'\u25CB',confetti:'\u25A0',stars:'\u2605',rain:'\u2502'};
function effectLayer(kind){
 if(!EFFECTS[kind])return null;
 const colors=['#ff6b9d','#ffd166','#6ee7b7','#7cc4ff','#c4a1ff'];
 return el('div',{class:'fx fx-'+kind,'aria-hidden':'true'},Array.from({length:18},(_,i)=>el('i',{style:`left:${(i*53+7)%100}%;animation-delay:-${(i*.37)%4}s;animation-duration:${2.6+(i%5)*.5}s;font-size:${9+(i%4)*3}px`+(kind==='confetti'?`;color:${colors[i%5]}`:'')},EFFECTS[kind])))}
const banners={};
function profileCard(n,draft){
 const u=draft||user(n),banner=el('div',{class:'banner',style:'background-color:'+(u.banner||u.color||'var(--accent)')});
 const img=draft?draft.banimg:u.hasBanner&&banners[n]?.ver===u.hasBanner?banners[n].img:'';
 if(img)banner.style.backgroundImage=`url("${img}")`;
 if(!draft&&u.hasBanner&&!img){banners[n]={ver:u.hasBanner,wait:banner};tx({t:'userinfo',name:n})}
 const sv=view==='server'?S.servers[server]:null,name=draft?(u.display||n):here(n);
 return el('div',{class:'card'},banner,avatar(n,80,!draft,draft),el('div',{class:'cardbody'},
  el('h2',null,name),el('small',null,'@'+n+(u.pronouns?' \u00b7 '+u.pronouns:'')+(sv?.nicks[n]&&u.display?' \u00b7 '+u.display:'')),
  u.note?el('p',null,u.note):null,u.bio?el('p',{class:'bio'},u.bio):null,u.since?el('small',null,'Member since '+new Date(u.since).toLocaleDateString()):null),effectLayer(u.effect))}

/* ---------- menus ---------- */
const local=n=>(prefs.people||={})[n]||={vol:1,stream:1,mute:false};
function setLocal(n,k,v){local(n)[k]=v;try{localStorage.setItem('prefs',JSON.stringify(prefs))}catch{}sinks();drawCall();drawSide()}
function slider(label,n,key){
 const out=el('b',null,Math.round(local(n)[key]*100)+'%');
 return el('label',{class:'vol'},el('span',null,label,out),el('input',{type:'range',min:0,max:200,step:1,value:Math.round(local(n)[key]*100),oninput:e=>{out.textContent=e.target.value+'%';setLocal(n,key,e.target.value/100)}}))}
function popMenu(anchor,...parts){popup(el('div',{class:'menu'},parts.flat().filter(Boolean)),anchor)}
const mi=(ic,label,fn,danger)=>el('button',{type:'button',class:danger?'danger':'',onclick:e=>{e.stopPropagation();closePop();fn()}},icon(ic,17),label);
const rule=()=>el('hr');
function rankIn(sv,x){if(sv.owner===x)return -1;const i=sv.roles.findIndex(r=>(sv.memberRoles[x]||[]).includes(r.id));return i<0?sv.roles.length:i}

function personMenu(n,anchor,sid=view==='server'?server:null){
 const me=n===S.me,friend=S.friends.includes(n),blocked=S.blocked.includes(n),sv=sid&&S.servers[sid];
 const member=sv&&sv.members.includes(n),can=p=>sv&&sv.perms.includes(p),higher=member&&!me&&sv.rank<rankIn(sv,n);
 const inCall=call&&!me&&S.calls.some(x=>x.room===call&&x.user===n);
 const sharing=inCall&&S.calls.some(x=>x.room===call&&x.user===n&&x.screen);
 const theirs=sv&&S.calls.find(x=>x.user===n&&x.room.startsWith(sid+'/'));
 const out=[mi('user','Profile',()=>profile(n,anchor))];
 if(!me){
  if(view==='server'&&room)out.push(mi('at','Mention',()=>{const t=$('text');t.value+=(t.value&&!t.value.endsWith(' ')?' ':'')+'@'+n+' ';t.focus();grow()}));
  if(friend)out.push(mi('chat','Message',()=>openRoom(dm(n))),mi('phone','Call',()=>{openRoom(dm(n));join(dm(n))}));
  if(S.users[n]){out.push(rule(),mi(local(n).mute?'speaker':'micoff',local(n).mute?'Unmute for me':'Mute for me',()=>setLocal(n,'mute',!local(n).mute)));
   out.push(slider('User volume',n,'vol'));if(sharing)out.push(slider('Stream volume',n,'stream'))}}
 if(member&&(me||(can('manageNicknames')&&higher)))out.push(rule(),mi('edit','Change nickname',()=>ask('Nickname for '+n,'Leave empty to reset',sv.nicks[n]||'',nick=>manage('nick',{name:n,nick},sid))));
 if(member&&can('manageRoles')&&(me||higher)&&sv.roles.some((r,i)=>i>sv.rank))out.push(mi('shield','Edit roles',()=>rolePicker(n,anchor,sid)));
 if(higher&&can('moveVoice')){
  out.push(rule(),mi('micoff',sv.muted.includes(n)?'Server unmute':'Server mute',()=>manage('voicemute',{name:n,on:!sv.muted.includes(n)},sid)),
   mi('headoff',sv.deafened.includes(n)?'Server undeafen':'Server deafen',()=>manage('voicedeafen',{name:n,on:!sv.deafened.includes(n)},sid)));}
 if(theirs&&can('moveVoice')&&(me||higher)){
  out.push(mi('move','Move to\u2026',()=>popMenu(anchor,el('h3',null,'Move '+n+' to'),sv.voice.filter(v=>theirs.room!==sid+'/v:'+v).map(v=>mi('speaker',v,()=>manage('move',{name:n,channel:v},sid))))));
  if(!me)out.push(mi('hang','Disconnect',()=>manage('disconnect',{name:n},sid),true))}
 if(higher&&can('kick'))out.push(rule(),mi('clock',sv.timeouts[n]?'End timeout':'Time out',()=>sv.timeouts[n]?manage('timeout',{name:n,minutes:0},sid):popMenu(anchor,[[1,'1 minute'],[5,'5 minutes'],[10,'10 minutes'],[60,'1 hour'],[1440,'1 day'],[10080,'1 week']].map(([m,l])=>mi('clock',l,()=>manage('timeout',{name:n,minutes:m},sid)))),true),
   mi('leave','Kick',()=>confirmBox('Kick '+n+'?','They can rejoin with a new invite.','Kick',()=>manage('kick',{name:n},sid)),true));
 if(higher&&can('ban'))out.push(mi('ban','Ban',()=>confirmBox('Ban '+n+'?','They cannot come back until you unban them.','Ban',()=>manage('ban',{name:n},sid)),true));
 if(!me){out.push(rule());
  if(friend)out.push(mi('x','Remove friend',()=>confirmBox('Remove '+n+'?','You will no longer be able to message each other.','Remove',()=>tx({t:'unfriend',name:n}))));
  else if(!blocked)out.push(mi('plus',S.requests.includes(n)?'Accept friend request':S.outgoing.includes(n)?'Request sent':'Add friend',()=>tx({t:'friend',name:n})));
  out.push(mi('ban',blocked?'Unblock':'Block',()=>tx({t:blocked?'unblock':'block',name:n}),!blocked))}
 else out.push(rule(),mi('edit','Edit my profile',()=>settings()));
 out.push(mi('copy','Copy username',()=>copy(n)));
 popMenu(anchor,out)}
/* right-click (or long-press) handler for anything that stands for a person */
const onMenu=(n,sid)=>e=>{e.preventDefault();e.stopPropagation();personMenu(n,e,sid===undefined?(view==='server'?server:null):sid)};

const quiet=id=>(prefs.quiet||={})[id];
function toggleQuiet(id){prefs.quiet||={};if(prefs.quiet[id])delete prefs.quiet[id];else prefs.quiet[id]=true;savePrefs()}
function markRead(rooms){for(const r of rooms){delete S.unread[r];tx({t:'read',room:r})}draw()}
function serverContext(id,e){
 e.preventDefault();const sv=S.servers[id],can=p=>sv.perms.includes(p);
 popMenu(e,mi('check','Mark as read',()=>markRead(Object.keys(S.unread).filter(r=>r.startsWith(id+'/')))),
  mi('bell',quiet(id)?'Unmute server':'Mute server',()=>toggleQuiet(id)),
  sv.code&&mi('link','Copy invite link',()=>copy(location.origin+'/?invite='+sv.code)),
  mi('edit','Change my nickname',()=>ask('Your nickname in '+sv.name,'Leave empty to reset',sv.nicks[S.me]||'',nick=>manage('nick',{name:S.me,nick},id))),
  (can('manageServer')||can('manageRoles')||can('ban'))&&mi('gear','Server settings',()=>{openServer(id);serverSettings()}),
  sv.owner!==S.me&&[rule(),mi('leave','Leave server',()=>confirmBox('Leave '+sv.name+'?','You will need a new invite to get back in.','Leave',()=>manage('leave',{},id)),true)])}
function channelContext(name,voice,e){
 e.preventDefault();e.stopPropagation();const sid=server,sv=S.servers[sid],id=sid+'/'+(voice?'v:':'')+name;
 popMenu(e,mi('check','Mark as read',()=>markRead([id])),mi('bell',quiet(id)?'Unmute channel':'Mute channel',()=>toggleQuiet(id)),
  voice&&mi('chat','Open voice chat',()=>openRoom(id)),
  sv.perms.includes('manageChannels')&&[rule(),mi('plus','Create category',newCategory),mi('plus','Create stage',newStage),mi('edit','Edit channel',()=>editChannel(name,voice)),mi('trash','Delete channel',()=>confirmBox('Delete '+name+'?','Its messages will be gone for good.','Delete',()=>manage('delchannel',{name,voice},sid)),true)])}
