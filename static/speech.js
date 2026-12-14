// Run the model outside the UI thread. Only local static files are allowed.
import { env, pipeline } from '/assets/transformers.min.js';
env.allowRemoteModels = false;
env.localModelPath = '/assets/';
env.backends.onnx.wasm.wasmPaths = '/assets/';
env.backends.onnx.wasm.numThreads = 1;
let transcriber;
self.onmessage = async ({data}) => {
  try {
    if (!transcriber) {
      transcriber = await pipeline('automatic-speech-recognition', 'whisper', {
        quantized: true,
        progress_callback: p => {
          if (p.status === 'progress' && p.total > 1000000)
            postMessage({progress: p.file.split('/').pop().split('_')[0] + ' ' + Math.round(p.progress) + '%'});
        }
      });
    }
    if (!data.audio) return postMessage({ready:true});
    const {text} = await transcriber(data.audio, {max_new_tokens:100});
    postMessage({text:text.trim()});
  } catch (e) {
    postMessage({error:String(e.message || e)});
  }
};
