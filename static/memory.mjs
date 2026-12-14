import {highlights} from './highlights.mjs';

const el = id => document.getElementById(id);
const video = document.querySelector('video');
const key = 'synaptia.contacts.v1';
let contacts = [];
try { contacts = JSON.parse(localStorage.getItem(key) || '[]'); }
catch { el('notice').textContent = 'Local storage unavailable. Check your browser settings.'; }

const current = () => contacts.find(p => p.id === el('people').value);
function list(id, items) {
  el(id).replaceChildren(...items.map(text => {
    const li = document.createElement('li');
    li.textContent = text;
    return li;
  }));
}
function preview() {
  const items = highlights(el('draft').value);
  list('preview',items);
  el('save').disabled = !items.length || !current() || busy;
  el('save').textContent = current() ? 'Save for ' + current().name : 'Save highlights';
}
function choose(id) {
  el('people').replaceChildren(new Option('Select a saved person',''),
    ...contacts.map(p => new Option(p.name,p.id)));
  el('people').value = id || '';
  const person = current();
  list('notes',person?.notes || []);
  el('when').textContent = person?.updated ? 'Saved '+new Date(person.updated).toLocaleString()
    : person ? 'No saved highlights yet.' : 'Recognize a face or select a saved person to recall notes.';
  el('forget').disabled = !person;
  preview();
}
function store(next,id) {
  try { localStorage.setItem(key,JSON.stringify(next)); }
  catch { alert('Could not save changes. Check browser storage and try again.'); return false; }
  contacts = next;
  choose(id);
  return true;
}
el('people').onchange = () => choose(el('people').value);
el('forget').onclick = () => {
  const person = current();
  if (person && confirm('Delete the face and all highlights for '+person.name+' from this browser?')) {
    store(contacts.filter(p => p !== person),'');
    lastMatch = '';
  }
};
el('draft').oninput = preview;
el('clear').onclick = () => {
  el('draft').value = '';
  el('message').textContent = 'Draft cleared.';
  preview();
};
el('save').onclick = () => {
  const person = current();
  const fresh = highlights(el('draft').value);
  if (!person || !fresh.length || busy) return;
  const notes = [...new Set([...fresh,...person.notes])].slice(0,3);
  if (store(contacts.map(p => p === person ? {...p,notes,updated:Date.now()} : p),person.id)) {
    el('draft').value = '';
    el('message').textContent = 'Saved the latest highlights for '+person.name+'.';
    preview();
  }
};

// Require two consecutive matches and a single face before automatic recall.
let stream, models, sample, lastMatch = '', candidate = '', generation = 0;
const status = text => el('status').textContent = text;
async function loadModels() {
  if (!window.faceapi) {
    await new Promise((resolve,reject) => {
      const s = document.createElement('script');
      s.src = '/assets/face-api.min.js';
      s.onload = resolve;
      s.onerror = () => reject(Error('Could not download face recognition software.'));
      document.head.append(s);
    });
  }
  const nets = faceapi.nets;
  await Promise.all([nets.tinyFaceDetector,nets.faceLandmark68Net,nets.faceRecognitionNet]
    .map(net => net.loadFromUri('/assets/face-api')));
}
function stopCamera() {
  generation++;
  stream?.getTracks().forEach(track => track.stop());
  stream = video.srcObject = sample = null;
  candidate = lastMatch = '';
  el('camera').textContent = 'Start camera';
  el('enroll').disabled = true;
  status('Camera off.');
}
function identify(descriptor) {
  const ranked = contacts.map(p => ({p,d:faceapi.euclideanDistance(p.face,descriptor)}))
    .sort((a,b)=>a.d-b.d);
  return ranked[0]?.d < .5 && (!ranked[1] || ranked[1].d-ranked[0].d > .05) ? ranked[0].p : null;
}
async function scan(token) {
  try {
    const faces = await faceapi.detectAllFaces(video,new faceapi.TinyFaceDetectorOptions({inputSize:416}))
      .withFaceLandmarks().withFaceDescriptors();
    if (token !== generation) return;
    sample = faces.length === 1 ? {face:Array.from(faces[0].descriptor),at:Date.now()} : null;
    const match = sample && identify(sample.face);
    el('enroll').disabled = !sample || !!match;
    if (match && match.id === candidate) {
      status('Possible match · '+match.name);
      if (match.id !== lastMatch && !busy && !el('draft').value.trim()) {
        choose(match.id);
        lastMatch = match.id;
      }
    } else {
      status(match ? 'Checking match…' : sample ? 'New face · add a name below' :
        faces.length ? 'More than one face. Frame only one person.' : 'Looking for a face…');
      if (lastMatch && !busy && !el('draft').value.trim() && current()?.id === lastMatch) choose('');
      lastMatch = '';
    }
    candidate = match?.id || '';
    setTimeout(()=>{ if (token === generation) scan(token); },400);
  } catch (e) {
    if (token === generation) { stopCamera(); status('Recognition stopped. '+e.message); }
  }
}
el('camera').onclick = async () => {
  if (el('camera').textContent !== 'Start camera') return stopCamera();
  const token = ++generation;
  el('camera').textContent = 'Stop camera';
  status('Waiting for camera permission…');
  try {
    const media = await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:640}}});
    if (token !== generation) return media.getTracks().forEach(t=>t.stop());
    stream = video.srcObject = media;
    await video.play();
    status('Loading face models…');
    await (models ||= loadModels());
    if (token === generation) scan(token);
  } catch (e) {
    if (token !== generation) return;
    models = null;
    stopCamera();
    status(e.name === 'NotAllowedError' ? 'Allow camera access in this site’s settings and retry.' : 'Camera unavailable. '+e.message);
  }
};
el('enroll').onclick = () => {
  const name = el('name').value.trim();
  const notice = el('notice');
  if (!sample || Date.now()-sample.at > 2500) return notice.textContent = 'Wait for a clear face and retry.';
  if (!name || contacts.some(p=>p.name.toLowerCase() === name.toLowerCase()))
    return notice.textContent = 'Use a new, distinct name.';
  const id = crypto.randomUUID();
  if (store([...contacts,{id,name,face:sample.face,notes:[]}],id)) {
    el('name').value = '';
    el('enroll').disabled = true;
    notice.textContent = 'Saved the face for '+name+'. You can now add conversation highlights.';
  }
};

let worker, busy = false, mic, context, timer, node, chunks = [], frames = 0;
const speech = text => el('speech').textContent = text;
function release() {
  clearTimeout(timer);
  mic?.getTracks().forEach(t=>t.stop());
  node?.disconnect();
  context?.close();
  mic = context = node = null;
}
function idle() {
  release();
  chunks = [];
  frames = 0;
  busy = el('record').disabled = el('clear').disabled = el('people').disabled = false;
  el('record').textContent = 'Record speech';
  preview();
}
function failure(message) {
  worker?.terminate();
  worker = null;
  idle();
  speech('Speech unavailable. '+message+' Retry or type a note.');
}
function finish() {
  release();
  el('record').disabled = true;
  if (frames < 8000) { idle(); return speech('Please record at least half a second.'); }
  const audio = new Float32Array(frames);
  let offset = 0, energy = 0;
  for (const block of chunks) {
    audio.set(block,offset);
    offset += block.length;
    for (const x of block) energy += x*x;
  }
  if (Math.sqrt(energy/frames) < .003) { idle(); return speech('Too quiet. Speak closer to the microphone.'); }
  speech('Transcribing on this device…');
  worker.postMessage({audio},[audio.buffer]);
  timer = setTimeout(()=>failure('Transcription timed out.'),120000);
}
async function capture() {
  const audioContext = context;
  speech('Allow microphone access to start recording.');
  const media = await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true}});
  if (context !== audioContext) return media.getTracks().forEach(t=>t.stop());
  mic = media;
  await context.audioWorklet.addModule('/static/capture.js');
  if (context !== audioContext) return;
  node = new AudioWorkletNode(context,'capture');
  node.port.onmessage = ({data}) => {
    if (!mic) return;
    chunks.push(data);
    frames += data.length;
    if (frames % 16000 === 0) speech('Recording · '+frames/16000+' / 25 seconds');
    if (frames >= 400000) finish();
  };
  context.createMediaStreamSource(mic).connect(node).connect(context.destination);
  speech('Recording · stop when finished, up to 25 seconds.');
  el('record').textContent = 'Stop recording';
  el('record').disabled = false;
  timer = setTimeout(finish,26000);
}
el('record').onclick = async () => {
  if (mic) return finish();
  if (busy) return;
  busy = el('record').disabled = el('clear').disabled = el('people').disabled = true;
  preview();
  try {
    context = new AudioContext({sampleRate:16000});
    await context.resume();
    speech('Preparing Whisper Tiny…');
    worker ||= new Worker('/static/speech.js',{type:'module'});
    worker.onerror = e => failure(e.message || 'Could not start model.');
    worker.onmessage = ({data}) => {
      if (data.progress) return speech('Loading '+data.progress);
      if (data.error) return failure(data.error);
      if (data.ready) {
        clearTimeout(timer);
        return capture().catch(e=>failure(e.message));
      }
      if (data.text) el('draft').value = [el('draft').value,data.text].filter(Boolean).join('\n');
      idle();
      speech(data.text ? 'Transcribed locally. Review before saving.' : 'No speech detected. Try again.');
    };
    timer = setTimeout(()=>failure('Model loading timed out.'),180000);
    worker.postMessage({});
  } catch (e) { failure(e.message); }
};
function shutdown() {
  stopCamera();
  worker?.terminate();
  worker = null;
  idle();
}
window.addEventListener('pagehide',shutdown);
document.addEventListener('visibilitychange',()=>{if (document.hidden && (stream || busy)) {
  shutdown();
  speech('Recording stopped when the page was hidden.');
}});
choose('');
