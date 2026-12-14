importScripts('/assets/ort.wasm.min.js');
ort.env.wasm.wasmPaths = '/assets/';
ort.env.wasm.numThreads = 1;
// Version the cache independently of the page. Never put recordings or voice
// descriptors in Cache Storage. A blocked or full cache is non-fatal.
async function loadSpeaker(){
  const url='/assets/speaker.onnx?v=1068e4ac3a76';
  let cache;
  try { cache=await self.caches?.open('synaptia-models-v1'); } catch { /* Private browsing */ }
  const cached=await cache?.match(url).catch(()=>null);
  const create=bytes=>ort.InferenceSession.create(bytes,{executionProviders:['wasm']});
  if(cached){
    try {
      const model=await create(await cached.arrayBuffer());
      postMessage({progress:100});
      return model;
    }
    catch {await cache.delete(url).catch(()=>{});}
  }
  postMessage({progress:0});
  const response=await fetch(url);
  if(!response.ok) throw Error('Voice model download failed.');
  const total=29292449;
  const bytes=new Uint8Array(total);
  const reader=response.body.getReader();
  let offset=0,last=-1;
  while(true){
    const {value,done}=await reader.read();
    if(done) break;
    bytes.set(value,offset);
    offset+=value.length;
    const progress=Math.floor(offset*100/total);
    if(progress!==last) postMessage({progress});
    last=progress;
  }
  if(offset!==total) throw Error('Voice model download incomplete.');
  const model=await create(bytes);
  if(cache) cache.put(url,new Response(bytes)).catch(()=>{});
  return model;
}
const session = loadSpeaker();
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
