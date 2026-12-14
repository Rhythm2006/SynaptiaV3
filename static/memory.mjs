import {FaceScanner} from './face-scan.mjs';
import {FaceContinuity,addView,faceMatches} from './tracking.mjs';
import {AudioModel,warmVoice} from './audio-models.mjs';
import {listen} from './listener.mjs';
import {collectLines,selectCues} from './highlights.mjs';
import {conversationHistory,withVisit,recall,visitLabel} from './visits.mjs';

const $=id=>document.getElementById(id);
const video=$('video'), card=$('card'), library=$('library');
const key='synaptia.contacts.v1';
let people=[],stream,models,run=0,front=true,box,side,face;
let shown='',candidate='',hits=0,editing='',wasRunning=false;
let listener,paused=false;
const track=new FaceContinuity();
let reference,views=[],scanner;
let noticeTimer,gapTimer,pendingFace,settingUp=false;
const cameraActive=()=>!document.hidden && !!stream && !stream.getVideoTracks()[0].muted;
const present=()=>cameraActive() && track.fresh(performance.now());
const canBuffer=()=>cameraActive() && track.canBuffer(performance.now());
function waitForFace(){
  if(present()) return Promise.resolve();
  return new Promise(resolve=>{pendingFace=resolve;});
}
function resetGap(){
  clearTimeout(gapTimer);
  gapTimer=null;
  $('tracking').hidden=true;
}
const get=id=>people.find(p=>p.id===id);

function notice(message){
  clearTimeout(noticeTimer);
  $('notice').textContent=message;
  noticeTimer=setTimeout(()=>$('notice').textContent='',4800);
}
function load(){
  try {
    paused=localStorage.getItem('synaptia.muted')==='yes';
    const data=JSON.parse(localStorage.getItem(key)||'[]');
    if(!Array.isArray(data)) throw Error();
    people=data;
  } catch { notice('Storage unavailable. Check browser permissions.'); }
}
function store(next){
  try {
    localStorage.setItem(key,JSON.stringify(next));
    people=next;
    return true;
  } catch {
    notice('Cannot save. Check browser storage.');
    return false;
  }
}
function update(id,change){
  return get(id) && store(people.map(p=>p.id===id?{...p,...change}:p));
}
function control(id,off,label){
  const btn=$(id);
  btn.classList.toggle('off',off);
  btn.title=label;
  btn.setAttribute('aria-label',label);
}
function welcome(title,subtitle='',retry=false){
  $('welcome').hidden=false;
  $('title').textContent=title;
  $('subtitle').textContent=subtitle;
  $('retry').hidden=!retry;
}
function action(label='',fn=null){
  $('action').hidden=!label;
  $('action').textContent=label;
  $('action').onclick=fn;
}
function report(msg,progress){
  if(['Speech matched · see transcript','Other voice ignored','Highlights saved','Try a longer phrase','No words detected · try again'].includes(msg)){
    const active=listener;
    setTimeout(()=>{
      if(active && listener===active && $('state').textContent===msg) report('Listening');
    },2700);
  }
  $('live').hidden=!msg;
  $('live').classList.toggle('listening',msg==='Listening'||msg==='Speak now'||msg==='Hearing speech…');
  $('state').textContent=msg;
  $('level').hidden=!(progress>=0);
  if(progress>=0) $('level').firstElementChild.value=progress;
}
const semantic=new AudioModel('/static/semantic.js','module');
const recent=new Map();
let activeVisit=null,showPrevious=false,revision=0;

function openVisit(person){
  const now=Date.now();
  const prior=recent.get(person.id);
  // A lost camera match and a quick return are still the same conversation.
  if(prior && now-prior.left<60000 && prior.revision===revision){
    activeVisit=prior;
  }else{
    activeVisit={
      id:crypto.randomUUID(),at:now,personId:person.id,previousSeen:person.lastSeen,
      revision,lines:[],ranking:0
    };
    update(person.id,{lastSeen:now});
  }
  recent.delete(person.id);
  showPrevious=!!recall(get(person.id),activeVisit.id).last;
  displayNotes(get(person.id));
}

function displayNotes(person){
  $('visit').hidden=!person;
  if(!person || !activeVisit){
    $('notes').replaceChildren();
    $('when').textContent='';
    return;
  }
  const {last,now}=recall(person,activeVisit.id);
  const selected=showPrevious && last ? last : now || last;
  $('visitSwitch').hidden=!(last && now);
  $('previous').setAttribute('aria-pressed',String(selected===last));
  $('current').setAttribute('aria-pressed',String(selected===now));
  if(selected){
    $('when').textContent=(selected.legacy?'':selected===last?'Last conversation · ':'This visit · ')+visitLabel(selected);
  }else if(activeVisit.previousSeen){
    $('when').textContent='Last seen · '+visitLabel({at:activeVisit.previousSeen});
  }else{
    $('when').textContent=person.added?'First meeting · '+visitLabel({at:person.added}):'No conversation saved yet';
  }
  // Don't re-announce the previous highlights when only the current visit changed.
  const visible=Array.from($('notes').children,li=>li.textContent);
  if(JSON.stringify(visible)===JSON.stringify(selected?.notes||[])) return;
  $('notes').replaceChildren();
  for(const text of selected?.notes||[]){
    const li=document.createElement('li');
    li.textContent=text;
    $('notes').append(li);
  }
}
$('previous').onclick=()=>{showPrevious=true;displayNotes(get(shown));};
$('current').onclick=()=>{
  showPrevious=false;
  $('current').classList.remove('unread');
  displayNotes(get(shown));
};

function transcriptLine(text){
  const p=document.createElement('p');
  p.textContent=text;
  const transcript=$('transcript');
  if(!transcript.children.length) transcript.textContent='';
  if(transcript.lastElementChild?.textContent===text) return;
  transcript.append(p);
  while(transcript.children.length>6) transcript.firstElementChild.remove();
  transcript.scrollTop=transcript.scrollHeight;
}

function acceptSpeech(visit,text){
  if(!visit || visit.revision!==revision || !get(visit.personId)) return;
  const visible=()=>visit===activeVisit && shown===visit.personId;
  if(visible()) transcriptLine(text);
  const previous=recall(get(visit.personId),visit.id).now?.notes||[];
  const lines=collectLines(visit.lines.length?visit.lines:previous,text,previous);
  if(!lines.length || JSON.stringify(visit.lines)===JSON.stringify(lines)){
    if(visible()) report('Speech matched · see transcript');
    return;
  }
  visit.lines=lines;
  const rank=++visit.ranking;
  function save(notes){
    const person=get(visit.personId);
    if(!person || visit.revision!==revision || rank!==visit.ranking || !notes.length) return;
    const existing=recall(person,visit.id).now;
    if(JSON.stringify(existing?.notes)===JSON.stringify(notes)){
      if(visible() && $('state').textContent==='Transcribing…') report('Speech matched · see transcript');
      return;
    }
    const record={id:visit.id,at:visit.at,notes};
    if(!update(person.id,withVisit(person,record))) return;
    if(shown===person.id){
      if(visible() && showPrevious) $('current').classList.add('unread');
      displayNotes(get(person.id));
      if(visible() && !paused && !settingUp) report('Highlights saved');
    }
  }
  save(selectCues(lines,previous));
  if(lines.length<2) return;
  // Never block capture or lose the local selection if MiniLM is still loading.
  // Discard a stale ranking after new speech, an edit, or a deletion.
  clearTimeout(visit.timer);
  visit.timer=setTimeout(async()=>{
    if(visit.revision!==revision || rank!==visit.ranking) return;
    try {
      const {scores}=await semantic.run({lines},AbortSignal.timeout(120000));
      save(selectCues(lines,previous,scores));
    }catch { /* The immediate offline cues are already saved. */ }
  },450);
}
function silence(reason){
  listener?.abort(reason);
  pendingFace?.();
  pendingFace=null;
  settingUp=false;
  listener=null;
  $('mic').classList.remove('active');
  $('live').style.removeProperty('--level');
  report('');
}
function clear(reason='away'){
  silence(reason);
  if(activeVisit){
    const old=activeVisit;
    old.left=Date.now();
    recent.set(old.personId,old);
    setTimeout(()=>{if(recent.get(old.personId)===old && Date.now()-old.left>=60000) recent.delete(old.personId);},61000);
    activeVisit=null;
  }
  $('current').classList.remove('unread');
  $('captions').hidden=true;
  $('captions').open=false;
  $('transcript').replaceChildren();
  track.reset();
  reference=null;
  views=[];
  resetGap();
  shown=candidate='';
  hits=0;
  face=box=side=null;
  card.hidden=true;
  $('profile').hidden=true;
  $('profile').reset();
  $('name').textContent=$('relation').textContent=$('prompt').textContent='';
  displayNotes();
  action();
}

// Position in the visible, mirrored object-fit:cover image. Retain the side
// while there is room to avoid jumping as someone moves near the center.
function position(){
  if(!box || card.hidden || !video.videoWidth) return;
  const w=innerWidth,h=innerHeight,pad=16,cw=card.offsetWidth,ch=card.offsetHeight;
  const scale=Math.max(w/video.videoWidth,h/video.videoHeight);
  const cx=w/2+(front?-1:1)*(box.x+box.width/2-video.videoWidth/2)*scale;
  const cy=h/2+(box.y+box.height/2-video.videoHeight/2)*scale;
  const r=box.width*scale/2;
  const left=cx-r-cw-30,right=cx+r+30;
  if(!side) side=cx>w/2?'left':'right';
  if(side==='left' && left<pad && right+cw<w-pad) side='right';
  if(side==='right' && right+cw>w-pad && left>=pad) side='left';
  let x=side==='left'?left:right,y=cy-ch*.42;
  if(left<pad && right+cw>w-pad){
    x=w/2-cw/2;
    y=cy+box.height*scale*.58+24;
  }
  const bound=(a,min,max)=>Math.max(min,Math.min(a,max));
  x=bound(x,pad,w-cw-pad);
  y=bound(y,h<541?12:88,h-ch-(h<541?12:108));
  card.style.transform='translate3d('+Math.round(x)+'px,'+Math.round(y)+'px,0)';
}
new ResizeObserver(position).observe(card);
window.addEventListener('resize',position);
function anchor(){
  $('welcome').hidden=true;
  card.hidden=false;
  card.classList.add('fixed');
  position();
  requestAnimationFrame(()=>requestAnimationFrame(()=>card.classList.remove('fixed')));
}
function enroll(){
  if(shown!=='new') return;
  if(!paused) warmVoice();
  $('profile').hidden=false;
  $('prompt').textContent='';
  $('name').textContent='Add someone';
  action();
  $('person').focus();
}
function unknown(){
  shown='new';
  card.classList.add('new');
  $('kind').textContent='New face';
  $('name').textContent='Unrecognized';
  $('prompt').textContent='No matching face is saved here. Would you like to add this person?';
  action('Add person',enroll);
  anchor();
}
$('cancel').onclick=()=>{
  $('profile').hidden=true;
  $('profile').reset();
  unknown();
};
$('profile').onsubmit=e=>{
  e.preventDefault();
  const name=$('person').value.trim();
  if(!name || people.some(p=>p.name.toLowerCase()===name.toLowerCase())) return notice('Choose a distinct name.');
  if(shown!=='new'||!face||!present()) return notice('Wait for a clear face.');
  const id=crypto.randomUUID();
  if(store([...people,{id,name,role:$('role').value.trim(),face:reference,views,added:Date.now(),notes:[],visits:[]}])){
    clear();
    welcome('Checking face…');
  }
};
function audioFor(id){
  silence();
  const person=get(id);
  $('prompt').textContent='';
  action();
  if(paused){
    report('Automatic notes paused');
    return;
  }
  if(!person.voice){
    warmVoice();
    $('prompt').textContent='With their consent, save a voiceprint to automatically capture their highlights on this device.';
    action('Set up voice',()=>begin(id,true));
    return;
  }
  begin(id,false);
}
function begin(id,setup){
  if(id!==shown || !get(id) || paused) return;
  if(setup && !present()) return notice('Look at the camera before starting.');
  silence();
  action();
  settingUp=setup;
  const visit=activeVisit;
  const controller=listener=new AbortController();
  const {signal}=controller;
  const current=()=>!signal.aborted && shown===id && get(id) && !document.hidden;
  const fail=err=>{
    if(!current()) return;
    silence();
    const denied=err.name==='NotAllowedError';
    $('prompt').textContent=denied?'Allow microphone access in your browser settings.':err.message;
    const needsVoice=!get(id).voice;
    action(needsVoice?'Retry voice setup':'Enable listening',()=>begin(id,needsVoice));
  };
  $('mic').classList.add('active');
  $('captions').hidden=setup;
  if(!$('transcript').children.length) $('transcript').textContent='Speech matching this voice will appear after a pause.';
  $('prompt').textContent=setup?'When “Speak now” appears, ask '+get(id).name+' to read alone. “It’s good to see you again. Let’s walk in the garden and talk about our day.”':'';
  listen({
    meter:rms=>{
      if(current()) $('live').style.setProperty('--level',Math.min(1,Math.sqrt(rms*12)).toFixed(2));
    },
    signal,canCapture:present,canBuffer,waitForFace,voice:get(id).voice,others:people.filter(p=>p.id!==id && p.voice).map(p=>p.voice),
    report:(msg,n)=>{if(current()) report(msg,n);},fail,
    learn:voice=>{
      if(!current()) return;
      if(!update(id,{voice,views:[...(get(id).views||[]),...views].slice(0,5)})) return fail(Error('Voice was not saved.'));
      settingUp=false;
      $('captions').hidden=false;
      $('prompt').textContent='';
      return true;
    },
    remember:text=>acceptSpeech(visit,text)
  });
}
function recognize(p){
  shown=p.id;
  card.classList.remove('new');
  $('kind').textContent='Recognized';
  $('name').textContent=p.name;
  $('relation').textContent=p.role||'';
  openVisit(p);
  anchor();
  audioFor(p.id);
}
function classify(desc){
  return faceMatches(people,desc,shown,views,faceapi.euclideanDistance);
}
function checkOrientation(result){
  const desc=Array.from(result.descriptor);
  const id=classify(desc);
  if(id && id!=='new') return !shown || shown===id ? 'match' : 'conflict';
  if(!id) return 'ambiguous';
  if(shown==='new' && reference && faceapi.euclideanDistance(desc,reference)<=.49) return 'match';
  return 'retry';
}
function hold(other='',ambiguous=false){
  const extended=settingUp || !$('profile').hidden;
  if(track.gap(performance.now(),extended,other,ambiguous)) return false;
  if(!gapTimer){
    gapTimer=setTimeout(()=>{
      if(track.missingAt===null) return;
      $('tracking').hidden=false;
      gapTimer=setTimeout(()=>{
        if(track.missingAt!==null){
          clear();
          welcome('Looking for a face…');
        }
      },extended?7300:1700);
    },700);
  }
  return true;
}
function observe(faces){
  if(faces.length>1){
    clear();
    return welcome('One person at a time');
  }
  const result=faces[0];
  const desc=result && Array.from(result.descriptor);
  const id=result ? classify(desc) : '';
  const changedUnknown=id==='new' && candidate==='new' && faceapi.euclideanDistance(desc,reference)>.49;
  if(!id || changedUnknown || (candidate && id!==candidate)){
    // Retain the UI through a brief dropout, never the authorization to
    // process a new voice. Switch profiles only after repeated evidence.
    if(shown && hold(changedUnknown?'different':id,!!result && !id)) return;
    if(candidate || shown) clear();
    if(!id) return welcome(result?'Move a little closer':'Looking for a face…');
  }
  resetGap();
  track.accept(performance.now());
  if(!box || ($('profile').hidden && !settingUp)) box=result.detection.box;
  face=desc;
  reference ||= get(id)?.face || desc;
  if(result.detection.score>=.5) views=addView(views,reference,desc,faceapi.euclideanDistance);
  if(candidate!==id){
    candidate=id;
    hits=1;
    return welcome('Checking face…');
  }
  if(++hits>=2 && shown!==id) id==='new'?unknown():recognize(get(id));
  if(shown===id && pendingFace){
    pendingFace();
    pendingFace=null;
  }
  position();
}
async function loadModels(){
  const {tf,nets}=window.faceapi;
  tf.setWasmPaths('/assets/');
  await tf.setBackend('wasm');
  await Promise.all([nets.tinyFaceDetector,nets.faceLandmark68Net,nets.faceRecognitionNet]
    .map(n=>n.loadFromUri('/assets/face-api')));
}
async function scan(token){
  if(token!==run) return;
  try{
    const camera=stream.getVideoTracks()[0];
    if(camera.muted || video.readyState<2){
      observe([]);
      setTimeout(()=>scan(token),250);
      return;
    }
    const started=performance.now();
    const faces=await scanner.scan(video,!!shown,shown || people.length ? checkOrientation : null);
    if(token!==run) return;
    observe(camera.muted ? [] : faces);
    setTimeout(()=>scan(token),Math.max(65,320-(performance.now()-started)));
  }catch(e){
    if(token===run){console.warn(e);stop('Recognition paused','Try restarting the camera.');}
  }
}
function stop(title='Camera off',subtitle='Start the camera to recall someone’s highlights.'){
  run++;
  clear();
  recent.clear();
  stream?.getTracks().forEach(t=>t.stop());
  stream=video.srcObject=scanner=null;
  document.body.classList.remove('ready');
  control('camera',true,'Start camera');
  welcome(title,subtitle,true);
}
async function start(){
  if(document.hidden || library.open) return;
  const token=++run;
  control('camera',false,'Stop camera');
  welcome('Opening camera…','Allow camera access to recognize someone on this device.');
  try{
    const media=await navigator.mediaDevices.getUserMedia({video:{facingMode:front?'user':'environment',width:{ideal:960},height:{ideal:720}}});
    if(token!==run) return media.getTracks().forEach(t=>t.stop());
    stream=video.srcObject=media;
    const camera=stream.getVideoTracks()[0];
    camera.onmute=()=>{if(run===token) observe([]);};
    camera.onended=()=>{if(run===token) stop('Camera disconnected');};
    video.classList.toggle('front',front);
    await video.play();
    if(token!==run) return;
    document.body.classList.add('ready');
    welcome('Loading face recognition…');
    await (models ||= loadModels());
    if(run!==token) return;
    scanner=new FaceScanner();
    scan(token);
  }catch(e){
    if(token!==run) return;
    models=null;
    if(e.name==='NotAllowedError') stop('Camera permission needed','Allow the camera in site settings, then try again.');
    else if(stream) stop('Face models unavailable','Check your connection and reload the page.');
    else stop('Camera unavailable','Connect a camera or close other apps using it.');
  }
}
function micLabel(){
  control('mic',paused,paused?'Enable automatic memories':'Pause automatic memories');
}
$('mic').onclick=()=>{
  paused=!paused;
  micLabel();
  try{localStorage.setItem('synaptia.muted',paused?'yes':'no');}catch{}
  if(get(shown)) audioFor(shown);
  else notice(paused?'Automatic notes paused':'Listening starts after face and voice setup.');
};
$('camera').onclick=()=>$('retry').hidden?stop():start();
$('retry').onclick=start;
$('flip').onclick=()=>{front=!front;stop();start();};
function entries(){
  $('edit').hidden=true;
  $('entries').replaceChildren(...people.map(p=>{
    const button=document.createElement('button');
    button.textContent=p.name;
    button.onclick=()=>{
      editing=p.id;
      for(const item of $('entries').children) item.classList.toggle('selected',item===button);
      $('editRole').value=p.role||'';
      const history=conversationHistory(get(p.id));
      $('history').replaceChildren(...history.map(v=>new Option(visitLabel(v),v.id)),new Option('Add a note for today',''));
      $('history').onchange=editVisit;
      editVisit();
      $('voiceReset').hidden=!p.voice;
      $('edit').hidden=false;
      $('edit').scrollIntoView({block:'nearest'});
    };
    return button;
  }));
  if(!people.length) $('entries').textContent='No saved people yet.';
}
$('people').onclick=()=>{
  wasRunning=$('retry').hidden;
  stop();
  entries();
  library.showModal();
};
$('close').onclick=()=>library.close();
library.onclose=()=>{if(wasRunning) start();};
function selectedRecord(){
  return conversationHistory(get(editing)).find(v=>v.id===$('history').value);
}
function editVisit(){
  const record=selectedRecord();
  $('editNotes').value=(record?.notes||[]).join('\n');
  $('deleteVisit').hidden=!record;
}
$('deleteVisit').onclick=()=>{
  const record=selectedRecord();
  if(!record || !confirm('Delete these highlights?')) return;
  revision++;
  if(update(editing,withVisit(get(editing),{...record,notes:[]}))) entries();
};
$('edit').onsubmit=e=>{
  e.preventDefault();
  const notes=$('editNotes').value.split('\n').map(s=>s.trim()).filter(Boolean);
  if(notes.length>2 || notes.some(n=>n.length>90)) return alert('Use up to two reminders of 90 characters each.');
  const record=selectedRecord();
  if(record && !notes.length) return alert('Use Delete this conversation to remove all its highlights.');
  const note=record||{id:crypto.randomUUID(),at:Date.now(),legacy:true};
  revision++;
  if(update(editing,{role:$('editRole').value.trim(),...withVisit(get(editing),{...note,notes})})) library.close();
};
$('voiceReset').onclick=()=>{
  if(confirm('Remove the voice sample? Listening will stay off for this person until setup is repeated.') && update(editing,{voice:null})){
    revision++;
    entries();
  }
};
$('forget').onclick=()=>{
  if(confirm('Forget '+get(editing).name+' and delete their face, voice and notes?') && store(people.filter(p=>p.id!==editing))) entries();
};
window.addEventListener('storage',e=>{
  if(!e.key || e.key===key || e.key==='synaptia.muted'){
    revision++;
    clear('storage');recent.clear();load();
    micLabel();
    if(library.open) entries();
  }
});
document.addEventListener('visibilitychange',()=>{if(document.hidden) stop();});
window.addEventListener('pagehide',()=>stop());
window.addEventListener('pageshow',e=>{if(e.persisted) start();});
load();
micLabel();
start();
