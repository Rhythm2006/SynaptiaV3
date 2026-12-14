// Load only after the first conversation, off the microphone's critical path.
import {env,pipeline} from '/assets/transformers.min.js';
env.allowRemoteModels=false;
env.localModelPath='/assets/';
env.backends.onnx.wasm.wasmPaths='/assets/';
env.backends.onnx.wasm.numThreads=1;
let encoder;
self.onmessage=async ({data})=>{
  try {
    encoder ||= await pipeline('feature-extraction','minilm',{quantized:true});
    if(!data.lines) return postMessage({ready:true});
    const embeddings=await encoder(data.lines,{pooling:'mean',normalize:true});
    const vectors=embeddings.tolist();
    // Only return similarities, never store embeddings of a conversation.
    const scores=vectors.map(a=>vectors.map(b=>a.reduce((s,x,i)=>s+x*b[i],0)));
    postMessage({scores});
  } catch {postMessage({error:'Local ranking unavailable'});}
};
