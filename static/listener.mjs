import {speaker,speech,warmVoice} from './audio-models.mjs';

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

export function listen({voice,others,signal,report,learn,remember,fail,canCapture,waitForFace}){
  let media,context,node,timeout;
  let setup=!voice;
  let segment=new Segmenter();
  const queue=[];
  let processing=false,preparing=false;
  signal.addEventListener('abort',()=>{
    clearTimeout(timeout);
    media?.getTracks().forEach(t=>t.stop());
    node?.disconnect();
    context?.close();
    queue.length=segment.blocks.length=0;
  },{once:true});

  async function prepareSpeech(){
    preparing=true;
    report('Preparing local models…');
    await Promise.all([speaker.warm(),speech.warm()]);
    signal.throwIfAborted();
    preparing=false;
    report('Listening');
  }

  async function checkSetup(audio){
    clearTimeout(timeout);
    const progress=()=>{
      const n=speaker.progress;
      if(n==null) report('Sample captured · Preparing voice…');
      else if(n<100) report('Sample captured · Loading voice '+n+'%');
      else report('Checking voice…');
    };
    progress();
    const interval=setInterval(progress,500);
    signal.addEventListener('abort',()=>clearInterval(interval),{once:true});
    try {
      const result=await speaker.run({audio,others},signal);
      if(!result.accepted) throw Error('Use one clear voice in a quiet room and retry.');
      return result.vector;
    } finally {clearInterval(interval);}
  }

  async function processQueue(){
    processing=true;
    while(queue.length && !signal.aborted){
      const audio=queue.shift();
      if(setup){
        const vector=await checkSetup(audio);
        await waitForFace();
        signal.throwIfAborted();
        if(!learn(vector)) return;
        // Transition to verification on the same mic and loaded speaker model.
        voice=vector;
        setup=false;
        segment=new Segmenter();
        await prepareSpeech();
        continue;
      }
      const {accepted}=await speaker.run({audio,voice,others},signal);
      if(!accepted){report('Other voice ignored');continue;}
      if(!preparing) report('Listening');
      const {text}=await speech.run({audio},signal);
      await waitForFace();
      signal.throwIfAborted();
      remember(text);
    }
    processing=false;
  }

  async function start(){
    context=new AudioContext({sampleRate:16000});
    context.resume().catch(()=>{});
    // Capture immediately, even on a cold network. Verification still gates
    // enrollment and transcription. The setup timeout only covers recording.
    warmVoice();
    report('Allow microphone access');
    media=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,noiseSuppression:true,echoCancellation:true}});
    if(signal.aborted) return media.getTracks().forEach(t=>t.stop());
    media.getAudioTracks()[0].onended=()=>fail(Error('Microphone disconnected.'));
    if(context.state!=='running'){
      await Promise.race([context.resume(),new Promise(resolve=>setTimeout(resolve,1200))]);
      if(signal.aborted) return;
      if(context.state!=='running') throw Error('Tap to enable listening.');
    }
    await context.audioWorklet.addModule('/static/capture.js');
    if(signal.aborted) return;
    node=new AudioWorkletNode(context,'capture');
    node.port.onmessage=({data})=>{
      if(signal.aborted || (setup && processing)) return;
      if(!canCapture()){
        if(!setup && segment.blocks.length) segment=new Segmenter();
        return;
      }
      const audio=segment.push(data,setup);
      if(setup && segment.blocks.length%12===0 && segment.active) report('Speak now',Math.min(segment.blocks.length/535,segment.active/175));
      if(!audio) return;
      if(queue.length>=2){report('Busy · skipped a segment');return;}
      queue.push(audio);
      if(!processing) processQueue().catch(fail);
    };
    context.createMediaStreamSource(media).connect(node).connect(context.destination);
    if(setup){
      // Once permission is granted, overlap the transcription download with
      // voice setup. Do not send the enrollment audio to Whisper.
      if(!navigator.connection?.saveData) speech.warm().catch(()=>{});
      report('Speak now',0);
      timeout=setTimeout(()=>fail(Error('No clear sample. Speak for six seconds and retry.')),45000);
    }else await prepareSpeech();
  }
  start().catch(fail);
}
