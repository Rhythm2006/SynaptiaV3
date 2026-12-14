// WeSpeaker's 16 kHz Kaldi log filterbanks. 25 ms Hamming window, 10 ms hop,
// 80 triangular bands, zero dither and utterance mean normalization.
const window400 = Float64Array.from({length:400},(_,i)=>.54-.46*Math.cos(2*Math.PI*i/399));
const mel = hz => 1127*Math.log1p(hz/700);
const bands = Array.from({length:80},(_,b)=>{
  const weights = [];
  for(let k=1;k<256;k++){
    const position = (mel(k*16000/512)-mel(20))*81/(mel(8000)-mel(20));
    const w = 1-Math.abs(position-b-1);
    if(w>0) weights.push([k,w]);
  }
  return weights;
});
const reversed = Array.from({length:512},(_,i)=>parseInt(i.toString(2).padStart(9,'0').split('').reverse().join(''),2));
const cosine = Array.from({length:256},(_,i)=>Math.cos(-2*Math.PI*i/512));
const sine = Array.from({length:256},(_,i)=>Math.sin(-2*Math.PI*i/512));
export function filterbank(audio){
  const frames = 1+Math.floor((audio.length-400)/160);
  const output = new Float32Array(frames*80), mean = new Float64Array(80);
  const re = new Float64Array(512), im = new Float64Array(512);
  for(let f=0;f<frames;f++){
    const start=f*160;
    let dc=0;
    for(let i=0;i<400;i++) dc+=audio[start+i]/400;
    re.fill(0); im.fill(0);
    for(let i=0;i<400;i++){
      const previous=audio[start+Math.max(0,i-1)]-dc;
      re[reversed[i]]=(audio[start+i]-dc-.97*previous)*32768*window400[i];
    }
    for(let n=2;n<=512;n*=2){
      for(let i=0;i<512;i+=n){
        for(let j=0;j<n/2;j++){
          const l=i+j,r=l+n/2,k=j*512/n;
          const x=re[r]*cosine[k]-im[r]*sine[k],y=re[r]*sine[k]+im[r]*cosine[k];
          re[r]=re[l]-x; im[r]=im[l]-y;
          re[l]+=x; im[l]+=y;
        }
      }
    }
    for(let i=0;i<256;i++) re[i]=re[i]**2+im[i]**2;
    for(let i=0;i<80;i++){
      let power=0;
      for(const [k,w] of bands[i]) power+=re[k]*w;
      const log=Math.log(Math.max(1.192e-7,power));
      output[f*80+i]=log;
      mean[i]+=log/frames;
    }
  }
  for(let i=0;i<output.length;i++) output[i]-=mean[i%80];
  return output;
}

export function similarity(a,b){
  if(!a?.length || a.length!==b?.length) return -1;
  return a.reduce((sum,v,i)=>sum+v*b[i],0);
}

export function voiceMatches(vector,reference,others=[]){
  const score=similarity(vector,reference);
  return score>=.57 && others.every(v=>score-similarity(vector,v)>.08);
}
