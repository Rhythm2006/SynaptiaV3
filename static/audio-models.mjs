// Model lifetime is independent of camera matches. Only one job can be in
// flight per worker. A canceled job must finish before a new user gets a turn.
export class AudioModel {
  constructor(path, type) {
    this.path=path;
    this.type=type;
    this.tail=Promise.resolve();
  }
  request(payload) {
    return new Promise((resolve,reject)=>{
      const worker=this.worker ||= new Worker(this.path,{type:this.type});
      const finish=(error,result)=>{
        clearTimeout(timer);
        worker.onmessage=worker.onerror=worker.onmessageerror=null;
        if(error){
          worker.terminate();
          this.worker=this.ready=null;
          this.progress=null;
          reject(error);
        }else resolve(result);
      };
      const timer=setTimeout(()=>finish(Error('Audio model timed out. Please retry.')),150000);
      worker.onerror=worker.onmessageerror=()=>finish(Error('Could not start the local audio model.'));
      worker.onmessage=({data})=>{
        if(data.progress!=null){
          this.progress=data.progress;
          return;
        }
        if(data.error) finish(Error('Voice processing unavailable. Check your connection and retry.'));
        else finish(null,data);
      };
      worker.postMessage(payload);
    });
  }
  warm() {
    if(!this.ready){
      this.ready=this.request({}).catch(error=>{
        this.ready=null;
        throw error;
      });
    }
    return this.ready;
  }
  run(payload,signal) {
    const job=this.tail.then(async()=>{
      signal.throwIfAborted();
      await this.warm();
      signal.throwIfAborted();
      const result=await this.request(payload);
      signal.throwIfAborted();
      return result;
    });
    this.tail=job.then(()=>{},()=>{});
    return job;
  }
}

export const speaker=new AudioModel('/static/speaker.js','classic');
export const speech=new AudioModel('/static/speech.js','module');
export function warmVoice(){
  // A speculative load can fail. Retry when the user actually requests it.
  speaker.warm().catch(()=>{});
}
