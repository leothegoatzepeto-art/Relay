'use strict';
/* Voice, camera and screen share. Everyone connects directly to everyone else (mesh).
   Each connection has four fixed lanes: mic, camera, screen, screen sound. */
let call='',mic=null,camTrack=null,scr=null,muted=false,deaf=false,focusKey=null,starting=0;
const peers={},meters={},boosts={};
let talkHeld=false;
const micOn=()=>!(muted||deaf)&&(!prefs.ptt||talkHeld)&&(myCall()?.speak??true);
const micSettings=()=>({echoCancellation:true,noiseSuppression:prefs.noise,deviceId:prefs.mic?{ideal:prefs.mic}:undefined});
const ICE=[{urls:'stun:stun.l.google.com:19302'}]; /* add a TURN server here if calls fail on strict networks */
const outTracks=()=>[mic,camTrack,scr?.getVideoTracks()[0]||null,scr?.getAudioTracks()[0]||null];
const myCall=()=>S.calls.find(x=>x.id===myId);
const announce=()=>tx({t:'call',room:call,cam:!!camTrack,screen:!!scr,mute:muted||deaf,deaf});

async function join(target){
 if(call===target)return;
 if(call)return toast('You are already in a call. Leave it first.');
 if(!target.startsWith('dm:')&&!S.servers[target.split('/')[0]].perms.includes('connect'))return toast('You do not have permission to join voice.');
 const turn=++starting;
 let track=null;
 try{track=(await navigator.mediaDevices.getUserMedia({audio:micSettings()})).getAudioTracks()[0]}
 catch{toast('No microphone, so you joined listen-only.')}
 if(turn!==starting)return track?.stop();
 mic=track;if(mic){mic.enabled=micOn();meter('me',mic)}
 call=target;announce();beep(880);draw()}

function leave(silent,refused){
 starting++;if(!call)return;
 call='';if(!refused)tx({t:'call',room:''});
 mic?.stop();camTrack?.stop();scr?.getTracks().forEach(t=>t.stop());mic=camTrack=scr=null;focusKey=null;
 Object.keys(peers).forEach(drop);unmeter('me');
 if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});
 $('stage').replaceChildren();if(!silent)beep(330);if(S)draw()}

/* when the connection is tight, shared screens drop frames instead of resolution */
async function sharpen(pc){
 const sender=pc.getTransceivers()[2]?.sender;if(!sender?.track)return;
 try{const o=sender.getParameters();o.degradationPreference='maintain-resolution';if(o.encodings?.[0])o.encodings[0].maxBitrate=4e6;await sender.setParameters(o)}catch{}}
async function setTracks(){
 const t=outTracks();
 for(const p of Object.values(peers))await Promise.all(p.pc.getTransceivers().map((tr,i)=>tr.sender.replaceTrack(t[i]).catch(()=>{})));
 for(const p of Object.values(peers))sharpen(p.pc);
}
function allowedVideo(){if(call.startsWith('dm:'))return true;if(S.servers[call.split('/')[0]].perms.includes('video'))return true;toast('You do not have permission to use video here.');return false}
async function toggleCam(){
 if(camTrack){camTrack.stop();camTrack=null}
 else{if(!allowedVideo())return;const mine=call;let t;
  try{t=(await navigator.mediaDevices.getUserMedia({video:{width:{ideal:1280},height:{ideal:720},deviceId:prefs.cam?{ideal:prefs.cam}:undefined}})).getVideoTracks()[0]}catch{return toast('Could not start the camera.')}
  if(call!==mine||camTrack)return t.stop();camTrack=t;t.onended=()=>{if(camTrack===t)toggleCam()}}
 await setTracks();announce();drawCall()}
async function toggleScreen(){
 if(scr){scr.getTracks().forEach(t=>t.stop());scr=null}
 else{if(!allowedVideo())return;const mine=call;let s;
  if(!navigator.mediaDevices.getDisplayMedia)return toast('This device or browser cannot share its screen.');
  try{s=await navigator.mediaDevices.getDisplayMedia({video:{frameRate:{ideal:30}},audio:true})}catch{return toast('Screen share was cancelled.')}
  if(call!==mine||scr)return s.getTracks().forEach(t=>t.stop());scr=s;s.getVideoTracks()[0].contentHint='detail'; /* keep text sharp */
  s.getVideoTracks()[0].onended=()=>{if(scr===s)toggleScreen()}}
 await setTracks();announce();drawCall()}
function toggleMute(){
 if(deaf){deaf=false;muted=false}else muted=!muted;applyAudio()}
function toggleDeaf(){deaf=!deaf;applyAudio()}
async function restartMic(){
 if(!call)return;const mine=call;let t;
 try{t=(await navigator.mediaDevices.getUserMedia({audio:micSettings()})).getAudioTracks()[0]}catch{return toast('Could not use that microphone.')}
 if(call!==mine)return t.stop();mic?.stop();mic=t;mic.enabled=micOn();meter('me',mic);await setTracks()}
const typingNow=()=>/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName);
function talk(on){if(talkHeld===on)return;talkHeld=on;if(mic)mic.enabled=micOn()}
addEventListener('keydown',e=>{if(prefs.ptt&&e.code===prefs.pttKey&&!typingNow()){e.preventDefault();talk(true)}});
addEventListener('keyup',e=>{if(e.code===prefs.pttKey)talk(false)});
addEventListener('blur',()=>talk(false));
function applyAudio(){if(mic)mic.enabled=micOn();if(call)announce();sinks();drawSide();drawCall()}

/* ---------- connections ---------- */
function peer(id){
 if(peers[id])return peers[id];
 const pc=new RTCPeerConnection({iceServers:ICE}),p=peers[id]={pc,queue:Promise.resolve(),tracks:[],audio:[],offerer:false};
 pc.onicecandidate=e=>e.candidate&&tx({t:'signal',to:id,data:{ice:e.candidate}});
 pc.ontrack=e=>{const i=pc.getTransceivers().indexOf(e.transceiver);p.tracks[i]=e.track;if(i===0)meter(id,e.track);sinks();drawCall()};
 pc.onconnectionstatechange=()=>{if(pc.connectionState==='connected')sharpen(pc);if(pc.connectionState==='failed'&&p.offerer)offer(id,true);drawCall()};
 return p}
function offer(id,restart){
 const p=peer(id);p.offerer=true;
 p.queue=p.queue.then(async()=>{
  if(!p.pc.getTransceivers().length){const t=outTracks();['audio','video','video','audio'].forEach((kind,i)=>{const tr=p.pc.addTransceiver(kind,{direction:'sendrecv'});if(t[i])tr.sender.replaceTrack(t[i])})}
  await p.pc.setLocalDescription(await p.pc.createOffer({iceRestart:!!restart}));
  tx({t:'signal',to:id,data:{sdp:p.pc.localDescription}})}).catch(console.error)}
function signal(id,d){
 if(!call)return;const p=peer(id);
 p.queue=p.queue.then(async()=>{
  if(d.ice)return p.pc.addIceCandidate(d.ice);
  await p.pc.setRemoteDescription(d.sdp);
  if(d.sdp.type!=='offer')return;
  const t=outTracks();
  await Promise.all(p.pc.getTransceivers().map((tr,i)=>{tr.direction='sendrecv';return tr.sender.replaceTrack(t[i])}));
  await p.pc.setLocalDescription(await p.pc.createAnswer());
  tx({t:'signal',to:id,data:{sdp:p.pc.localDescription}})}).catch(console.error)}
function drop(id){peers[id].pc.close();peers[id].audio.forEach(a=>a?.remove());delete peers[id];unmeter(id);unboost(id+':0');unboost(id+':3')}
function mesh(){
 if(!call)return;
 const mine=myCall();
 if(mine&&mine.room!==call&&!call.startsWith('dm:')&&!S.servers[call.split('/')[0]]?.voice.includes(call.split(':')[1]))call=mine.room; /* the channel was renamed */
 const there=S.calls.filter(x=>x.room===call&&x.id!==myId);
 if(!call.startsWith('dm:')&&!S.servers[call.split('/')[0]])return leave(true);
 for(const id in peers)if(!there.some(x=>x.id===id))drop(id);
 for(const x of there)if(!peers[x.id]&&myId<x.id)offer(x.id);
 if(mine){if(mic)mic.enabled=micOn();
  if(!mine.video&&(camTrack||scr)){camTrack?.stop();scr?.getTracks().forEach(t=>t.stop());camTrack=scr=null;setTracks();announce();toast('Video was turned off by your permissions.')}}
 sinks();drawCall()}

/* ---------- sound ---------- */
/* Up to 100% uses a normal audio element. Above that the sound goes through an amplifier. */
function unboost(key){const b=boosts[key];if(!b)return;b.src.disconnect();b.gain.disconnect();delete boosts[key]}
function sinks(){
 for(const[id,p]of Object.entries(peers)){
  const x=S.calls.find(c=>c.id===id);
  [0,3].forEach(i=>{const t=p.tracks[i];if(!t)return;const key=id+':'+i;
   let a=p.audio[i];if(!a){a=p.audio[i]=el('audio',{autoplay:true});a.srcObject=new MediaStream([t]);$('sinks').append(a);a.play().catch(()=>{})}
   if(prefs.out&&a.setSinkId&&a.sinkId!==prefs.out)a.setSinkId(prefs.out).catch(()=>{});
   const me=myCall(),silent=deaf||me?.hear===false||!x||(i===0&&(!x.speak||local(x.user).mute))||(i===3&&(!x.screen||local(x.user).mute));
   const vol=x?local(x.user)[i===0?'vol':'stream']:1;
   if(vol>1){
    try{actx||=new AudioContext();actx.resume();
     if(!boosts[key]){const src=actx.createMediaStreamSource(new MediaStream([t])),gain=actx.createGain();src.connect(gain).connect(actx.destination);boosts[key]={src,gain}}
     if(prefs.out&&actx.setSinkId&&actx.sinkId!==prefs.out)actx.setSinkId(prefs.out).catch(()=>{});
     boosts[key].gain.gain.value=silent?0:vol;a.muted=true;a.volume=1;return}catch(e){console.error(e)}}
   unboost(key);a.muted=silent;a.volume=Math.min(1,vol)})}}
function meter(id,track){
 try{actx||=new AudioContext();actx.resume();unmeter(id);const src=actx.createMediaStreamSource(new MediaStream([track])),a=actx.createAnalyser();a.fftSize=256;src.connect(a);meters[id]={src,a,data:new Uint8Array(a.fftSize)}}catch{}}
function unmeter(id){meters[id]?.src.disconnect();delete meters[id]}
setInterval(()=>{
 for(const[id,m]of Object.entries(meters)){
  m.a.getByteTimeDomainData(m.data);let sum=0;for(const v of m.data)sum+=(v-128)**2;
  const conn=id==='me'?myId:id,talking=Math.sqrt(sum/m.data.length)>4;
  document.querySelectorAll(`[data-conn="${conn}"]`).forEach(n=>n.classList.toggle('talking',talking))}},150);

/* ---------- the stage ---------- */
function makeTile(key){
 const t=el('div',{class:'tile',tabIndex:0,'data-key':key});
 const video=el('video',{autoplay:true,playsInline:true,muted:true});
 t.append(video,el('div',{class:'face'}),el('span',{class:'label'}),el('div',{class:'tilebtns'},
  btn('pip','Pop out',e=>{e.stopPropagation();video.requestPictureInPicture?.().catch(()=>toast('Pop out is not available.'))},'ic pipbtn'),
  btn('full','Full screen',e=>{e.stopPropagation();fullscreen(t)},'ic fsbtn')));
 t.oncontextmenu=e=>{const x=S.calls.find(c=>c.id===key.split(':')[0]);if(x)onMenu(x.user)(e)};
 t.onclick=e=>{if(e.target.closest('button')||isFull(t))return;focusKey=focusKey===key?null:key;drawCall()};
 t.ondblclick=e=>{if(!e.target.closest('button'))fullscreen(t)};
 t.onkeydown=e=>{if(e.key==='f')fullscreen(t);if(e.key==='Enter'&&e.target===t)t.click()};
 return t}
const isFull=t=>document.fullscreenElement===t||t.classList.contains('fakefull');
function fullscreen(t){
 if(isFull(t)){if(document.fullscreenElement)document.exitFullscreen();else t.classList.remove('fakefull');return paintFull()}
 /* phones without element full screen (iPhone) get a page-filling view instead */
 const fallback=()=>{t.classList.add('fakefull');paintFull()};
 if(t.requestFullscreen)t.requestFullscreen().then(paintFull,fallback);else fallback()}
function paintFull(){for(const t of $('stage').children){const b=t.querySelector('.fsbtn'),full=isFull(t);b.replaceChildren(icon(full?'exit':'full'));b.title=full?'Exit full screen':'Full screen';b.setAttribute('aria-label',b.title)}}
document.addEventListener('fullscreenchange',paintFull);
document.addEventListener('keydown',e=>{if(e.key==='Escape'){const t=document.querySelector('.fakefull');if(t){t.classList.remove('fakefull');paintFull()}}});

function drawCall(){
 if(!S)return;
 const viewing=call&&(room===call);
 $('call').hidden=!viewing;
 $('app').classList.toggle('incall',!!viewing&&call.includes('/v:'));
 /* mini panel so you can leave from any channel */
 $('voicebox').hidden=!call;
 if(call)$('voicebox').replaceChildren(el('button',{class:'where',onclick:()=>openRoom(call)},el('b',null,'Voice connected'),el('small',null,call.startsWith('dm:')?other(call):call.split(':')[1]+' / '+(S.servers[call.split('/')[0]]?.name||''))),btn('hang','Disconnect',()=>leave(),'ic off'));
 if(!call)return;
 const stage=$('stage'),want=[];
 for(const x of S.calls.filter(x=>x.room===call)){
  const me=x.id===myId,p=peers[x.id];
  want.push({key:x.id+':cam',x,track:me?camTrack:p?.tracks[1],on:me?!!camTrack:x.cam,label:here(x.user),me,state:p?.pc.connectionState});
  if(me?scr:x.screen)want.push({key:x.id+':screen',x,track:me?scr.getVideoTracks()[0]:p?.tracks[2],on:true,label:here(x.user)+'\u2019s screen',screen:true,me})}
 for(const t of[...stage.children])if(!want.some(w=>w.key===t.dataset.key)){if(isFull(t)&&document.fullscreenElement)document.exitFullscreen();t.remove()}
 if(!want.some(w=>w.key===focusKey))focusKey=null;
 for(const w of want){
  let t=stage.querySelector(`[data-key="${w.key}"]`);if(!t){t=makeTile(w.key);stage.append(t);if(w.screen&&!w.me)focusKey=w.key}
  const video=t.querySelector('video'),track=w.on?w.track:null;
  if(!track){if(video.srcObject)video.srcObject=null}else if(video.srcObject?.getTracks()[0]!==track){video.srcObject=new MediaStream([track]);video.play().catch(()=>{})}
  t.classList.toggle('novideo',!track);t.classList.toggle('screen',!!w.screen);t.classList.toggle('mirror',w.me&&!w.screen);
  if(w.screen)delete t.dataset.conn;else t.dataset.conn=w.x.id;
  const face=t.querySelector('.face'),u=user(w.x.user),sig=[w.x.user,(u.av||'').length,u.emoji,u.color,u.deco].join();
  if(face.dataset.sig!==sig){face.dataset.sig=sig;face.replaceChildren(avatar(w.x.user,72))}
  t.querySelector('.label').replaceChildren(...[!w.screen&&(w.x.mute||!w.x.speak)?icon('micoff',14):null,!w.screen&&(w.x.deaf||!w.x.hear)?icon('headoff',14):null,w.screen?icon('screen',14):null,w.label,w.state&&!['connected','new'].includes(w.state)?' ('+w.state+')':null].filter(Boolean))}
 for(const t of stage.children)t.classList.toggle('focus',t.dataset.key===focusKey);
 stage.classList.toggle('focused',!!focusKey);
 paintFull();
 const c=(ic,label,fn,cls='')=>btn(ic,label,fn,'ctl '+cls);
 $('controls').replaceChildren(
  c(muted||deaf?'micoff':'mic',muted||deaf?'Unmute':'Mute',toggleMute,muted||deaf?'off':''),
  c(deaf?'headoff':'head',deaf?'Undeafen':'Deafen',toggleDeaf,deaf?'off':''),
  c(camTrack?'cam':'camoff',camTrack?'Turn camera off':'Turn camera on',toggleCam,camTrack?'on':''),
  c('screen',scr?'Stop sharing':'Share your screen',toggleScreen,scr?'on':''),
  c('hang','Leave call',()=>leave(),'leave'))}
