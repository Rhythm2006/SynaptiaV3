import {speaker,speech,warmVoice} from './audio-models.mjs';

export class Segmenter {
  blocks=[];
  active=0;
  silence=0;
  // AudioWorklet gives us 128-sample, 8 ms blocks.
  push(block,setup){
    let sum=0;
    for(const x of block) sum+=x*x;
    this.rms=Math.sqrt(sum/block.length);
    const speech=this.rms>(setup ? .007 : .0035);
    // Enrollment compares two halves. Do not let a long pause consume a
    // whole half or complete the progress bar with mostly room noise.
    if(setup && !speech && (!this.active || this.silence>=20)) return;
    this.blocks.push(block);
    if(speech){ this.active++; this.silence=0; }
    else this.silence++;
    if(this.active<4 && this.blocks.length>32) this.blocks.shift();
    const n=this.blocks.length;
    const pause=n>=450 ? 60 : 100;
    if(setup ? n<535 || this.active<175 : n<1250 && this.silence<pause) return;
    return this.finish(setup);
  }
  finish(setup=false){
    const end=this.blocks.length-Math.max(0,this.silence-18);
    let audio;
    if(end>=(setup?480:145) && this.active>=(setup?160:48)){
      audio=new Float32Array(end*128);
      for(let i=0;i<end;i++) audio.set(this.blocks[i],i*128);
    }
    this.blocks=[]; this.active=this.silence=0;
    return audio;
  }
}

// A temporary gap belongs to this listener only. No provisional audio goes
// to either model unless the same face returns before the deadline.
export class SpeechGap {
  pending=[];
  blocked=false;
  hold(block,allowed,now=performance.now()){
    if(!this.pending.length) this.started=now;
    if(this.blocked || !allowed || this.pending.length>=225 || now-this.started>=1800){
      this.blocked=true;
      this.discard();
      return false;
    }
    this.pending.push(block);
    return true;
  }
  resume(consume,now=performance.now()){
    const expired=this.pending.length>0 && now-this.started>=1800;
    if(!expired) for(const block of this.pending) consume(block);
    this.discard();
    this.blocked=false;
    return !expired;
  }
  discard(){this.pending.length=0;}
}

export function listen({voice,others,signal,report,learn,remember,fail,canCapture,waitForFace,
  canBuffer=()=>false,meter=()=>{}}){
  let media,context,node,timeout;
  let setup=!voice;
  let segment=new Segmenter();
  const queue=[];
  const gap=new SpeechGap();
  let peak=0,blocks=0,quiet=0;
  let processing=false,preparing=false;
  // Capture stops immediately. Already captured utterances may finish locally
  // for their original visit after the person walks away.
  const work=new AbortController();
  let voiceDetected=false;
  function enqueue(audio){
    if(!audio) return;
    if(queue.length>=5){report('Busy · skipped a segment');return;}
    queue.push(audio);
    if(!processing) processQueue().catch(fail);
  }
  signal.addEventListener('abort',()=>{
    clearTimeout(timeout);
    gap.discard();
    media?.getTracks().forEach(t=>t.stop());
    node?.disconnect();
    context?.close();
    if(signal.reason==='away' && !setup){
      enqueue(segment.finish());
    }else{
      work.abort();
      queue.length=segment.blocks.length=0;
    }
  },{once:true});

  async function prepareSpeech(){
    preparing=true;
    report('Preparing models · mic active');
    await Promise.all([speaker.warm(),speech.warm()]);
    work.signal.throwIfAborted();
    preparing=false;
    if(!processing) report('Listening');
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
    while(queue.length && !work.signal.aborted){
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
        if(!queue.length) report('Listening');
        continue;
      }
      if(!preparing) report('Checking voice…');
      const {accepted}=await speaker.run({audio,voice,others},work.signal);
      if(!accepted){report('Other voice ignored');continue;}
      report('Transcribing…');
      const {text}=await speech.run({audio},work.signal);
      work.signal.throwIfAborted();
      if(!text?.trim()){report('No words detected · try again');continue;}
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
    context.onstatechange=()=>{
      if(!signal.aborted && ['interrupted','suspended'].includes(context.state))
        fail(Error('Microphone paused. Tap to resume.'));
    };
    await context.audioWorklet.addModule('/static/capture.js');
    if(signal.aborted) return;
    node=new AudioWorkletNode(context,'capture');
    node.onprocessorerror=()=>fail(Error('Microphone interrupted. Tap to resume.'));
    const consume=data=>{
      const audio=segment.push(data,setup);
      peak=Math.max(peak,segment.rms);
      if(++blocks>=12){
        meter(peak);
        quiet=peak<.001 ? quiet+1 : 0;
        peak=blocks=0;
        if(quiet===90 && !setup && !preparing && !processing) report('Mic is quiet · check microphone');
      }
      if(!setup && !processing && !preparing){
        if(!voiceDetected && segment.active>=30){
          voiceDetected=true;
          report('Hearing speech…');
        }
        if(voiceDetected && !segment.blocks.length){
          if(!audio) report('Try a longer phrase');
          voiceDetected=false;
        }
      }
      if(setup && segment.blocks.length%12===0 && segment.active) report('Speak now',Math.min(segment.blocks.length/535,segment.active/175));
      enqueue(audio);
    };
    node.port.onmessage=({data})=>{
      if(signal.aborted || (setup && processing)) return;
      if(!canCapture()){
        if(setup) return;
        if(gap.hold(data,canBuffer())) return;
        if(segment.blocks.length){
          enqueue(segment.finish());
          voiceDetected=false;
          meter(0);
        }
        return;
      }
      if((gap.pending.length || gap.blocked) && !gap.resume(consume)){
        enqueue(segment.finish());
        voiceDetected=false;
      }
      consume(data);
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
