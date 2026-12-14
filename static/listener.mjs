// Session-local audio. Closing the listener cancels queued and in-flight work.
function engine(path, signal, voice, others) {
  const worker = new Worker(path,{type:path.includes('speaker')?'classic':'module'});
  signal.addEventListener('abort',()=>worker.terminate(),{once:true});
  return audio => new Promise((resolve,reject)=>{
    if(signal.aborted) return reject(signal.reason);
    const done=(error,result)=>{
      clearTimeout(timer);
      signal.removeEventListener('abort',abort);
      if(error) reject(error); else resolve(result);
    };
    const abort=()=>done(signal.reason);
    const timer=setTimeout(()=>done(Error('Model timed out. Please retry.')),150000);
    signal.addEventListener('abort',abort,{once:true});
    worker.onerror=()=>done(Error('Could not start the local model.'));
    worker.onmessage=({data})=>{
      if(data.error) console.warn('Local audio model failed to run.');
      if(!data.progress) done(data.error ? Error('Could not process audio. Retry in Chrome or Edge.') : null,data);
    };
    worker.postMessage({audio,voice,others});
  });
}

export class Segmenter {
  blocks=[];
  active=0;
  silence=0;
  // AudioWorklet gives us 128-sample, 8 ms blocks.
  push(block,setup){
    let sum=0;
    for(const x of block) sum+=x*x;
    const speech=Math.sqrt(sum/block.length)>.009;
    // Enrollment compares two halves. Do not let a long pause consume a
    // whole half or complete the progress bar with mostly room noise.
    if(setup && !speech && (!this.active || this.silence>=20)) return;
    this.blocks.push(block);
    if(speech){ this.active++; this.silence=0; }
    else this.silence++;
    if(this.active<4 && this.blocks.length>32) this.blocks.shift();
    const n=this.blocks.length;
    if(setup ? n<535 || this.active<175 : n<1250 && this.silence<100) return;
    const end=n-Math.max(0,this.silence-18);
    let audio;
    if(end>=(setup?480:185) && this.active>=(setup?160:55)){
      audio=new Float32Array(end*128);
      for(let i=0;i<end;i++) audio.set(this.blocks[i],i*128);
    }
    this.blocks=[]; this.active=this.silence=0;
    return audio;
  }
}

export function listen({voice,others,signal,report,learn,remember,fail}){
  let media,context,node;
  const setup=!voice;
  const segment=new Segmenter();
  const queue=[];
  let processing=false;
  signal.addEventListener('abort',()=>{
    media?.getTracks().forEach(t=>t.stop());
    node?.disconnect();
    context?.close();
    queue.length=segment.blocks.length=0;
  },{once:true});

  async function start(){
    context=new AudioContext({sampleRate:16000});
    context.resume().catch(()=>{});
    const speaker=engine('/static/speaker.js',signal,voice,others);
    if(setup){
      report('Loading voice model…');
      await speaker();
      if(signal.aborted) return;
    }
    report('Allow microphone access');
    media=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,noiseSuppression:true,echoCancellation:true}});
    if(signal.aborted) return media.getTracks().forEach(t=>t.stop());
    media.getAudioTracks()[0].onended=()=>fail(Error('Microphone disconnected.'));
    if(context.state!=='running'){
      await Promise.race([context.resume(),new Promise(resolve=>setTimeout(resolve,1200))]);
      if(signal.aborted) return;
      if(context.state!=='running') throw Error('Tap to enable listening.');
    }
    if(!setup) report('Preparing local models…');
    const speech=setup?null:engine('/static/speech.js',signal);
    // Buffer at most two local utterances during a cold model download.
    const ready=setup?Promise.resolve():Promise.all([speaker(),speech()]);
    ready.catch(fail);
    await context.audioWorklet.addModule('/static/capture.js');

    if(signal.aborted) return;
    async function processQueue(){
      processing=true;
      await ready;
      while(queue.length && !signal.aborted){
        const audio=queue.shift();
        if(setup) report('Checking voice…');
        const {vector,accepted}=await speaker(audio);
        if(signal.aborted) return;
        if(setup) {
          if(!accepted) throw Error('Use one clear voice in a quiet room and retry.');
          learn(vector);
          return;
        }
        if(!accepted){report('Other voice ignored');continue;}
        report('Listening');
        const {text}=await speech(audio);
        if(signal.aborted) return;
        remember(text);
      }
      processing=false;
    }
    node=new AudioWorkletNode(context,'capture');
    node.port.onmessage=({data})=>{
      if(signal.aborted || (setup && processing)) return;
      const audio=segment.push(data,setup);
      if(setup && segment.blocks.length%12===0 && segment.active) report('Speak now',Math.min(segment.blocks.length/535,segment.active/175));
      if(!audio) return;
      if(queue.length>=2){report('Busy · skipped a segment');return;}
      queue.push(audio);
      if(!processing) processQueue().catch(fail);
    };
    context.createMediaStreamSource(media).connect(node).connect(context.destination);
    if(!setup){
      await ready;
      if(!signal.aborted) report('Listening');
    }
    if(setup){
      report('Speak now',0);
      const timeout=setTimeout(()=>fail(Error('No clear sample. Speak for six seconds and retry.')),30000);
      signal.addEventListener('abort',()=>clearTimeout(timeout),{once:true});
    }
  }
  start().catch(fail);
}
