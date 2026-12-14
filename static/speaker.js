importScripts('/assets/ort.wasm.min.js');
ort.env.wasm.wasmPaths = '/assets/';
ort.env.wasm.numThreads = 1;
const session = ort.InferenceSession.create('/assets/speaker.onnx',{executionProviders:['wasm']});
const features = import('./voice.mjs');
async function embed(audio){
  const {filterbank} = await features;
  const model = await session;
  const banks = filterbank(audio);
  const input = new ort.Tensor('float32',banks,[1,banks.length/80,80]);
  const output = await model.run({[model.inputNames[0]]:input});
  const v = output[model.outputNames[0]].data;
  const norm = Math.hypot(...v);
  if(!Number.isFinite(norm) || norm<1e-6) throw Error('No clear voice');
  return Array.from(v,x=>x/norm);
}
self.onmessage = async ({data})=>{
  try {
    await session;
    if (!data.audio) return postMessage({ready:true});
    const vector=await embed(data.audio);
    const {voiceMatches,similarity}=await features;
    const {voice,others=[],audio}=data;
    if(!voice){
      const half=Math.floor(audio.length/2);
      const first=await embed(audio.subarray(0,half));
      const second=await embed(audio.subarray(half));
      const accepted=similarity(first,second)>=.50 && others.every(v=>similarity(v,vector)<.57);
      return postMessage({vector,accepted});
    }
    // A full-clip match alone can hide a second speaker. Check overlapping
    // windows as well. Reject the entire utterance on an uncertain match.
    if(!voiceMatches(vector,voice,others)) return postMessage({accepted:false});
    if(audio.length>48000){
      const width=38400, steps=Math.ceil((audio.length-width)/32000);
      for(let i=0;i<=steps;i++){
        const offset=Math.floor(i*(audio.length-width)/steps);
        const part=await embed(audio.subarray(offset,offset+width));
        if(!voiceMatches(part,voice,others)) return postMessage({accepted:false});
      }
    }
    postMessage({accepted:true});
  } catch(e) {postMessage({error:String(e)});}
};
