import assert from 'node:assert/strict';
import test from 'node:test';
import {addView,faceMatches,FaceContinuity} from '../static/tracking.mjs';
import {Segmenter,SpeechGap} from '../static/listener.mjs';
import {FaceScanner} from '../static/face-scan.mjs';

const distance=([a],[b])=>Math.abs(a-b);
test('additional poses stay anchored to the original enrollment and are bounded',()=>{
  const views=addView([], [0],[.22],distance);
  assert.deepEqual(views,[[.22]]);
  assert.equal(addView(views,[0],[.27],distance),views);
  assert.equal(addView(views,[0],[.52],distance),views);
  const full=Array(5).fill([.2]);
  assert.equal(addView(full,[0],[.4],distance),full);
});

test('temporary views apply to the held match only and cannot override a tie or a distant face',()=>{
  const people=[{id:'a',face:[0]}];
  assert.equal(faceMatches(people,[.57],'a',[[.24]],distance),'a');
  assert.equal(faceMatches(people,[.57],'',[[.24]],distance),'new');
  people[0].views=[[.24]];
  assert.equal(faceMatches(people,[.57],'',[],distance),'a');
  assert.equal(faceMatches(people,[.66],'a',[],distance),'new');
  people.push({id:'b',face:[.93]});
  assert.equal(faceMatches(people,[.57],'a',[],distance),'');
  assert.equal(faceMatches(people,[.92],'a',[],distance),'b');
});

test('speech spanning a brief detection gap remains a single utterance',()=>{
  const track=new FaceContinuity(), segment=new Segmenter(), gap=new SpeechGap();
  const block=x=>new Float32Array(128).fill(x);
  track.accept(0);
  for(let i=0;i<70;i++) segment.push(block(.01),false);
  track.gap(560,false);
  for(let i=0;i<65;i++) assert.ok(gap.hold(block(.02),track.canBuffer(560+i*8),560+i*8));
  assert.equal(segment.blocks.length,70);
  track.accept(1080);
  gap.resume(b=>segment.push(b,false),1080);
  for(let i=0;i<65;i++) segment.push(block(.03),false);
  const audio=segment.finish();
  assert.equal(audio.length,200*128);
  assert.equal(audio[90*128],Math.fround(.02));
});

test('a long gap, ambiguous detection or another person discards provisional audio',()=>{
  for(const [id,ambiguous,now] of [['b',false,800],['',true,800],['',false,2400]]){
    const track=new FaceContinuity(), gap=new SpeechGap();
    track.accept(0);
    track.gap(500,false);
    gap.hold('earlier',track.canBuffer(500),500);
    track.gap(now,false,id,ambiguous);
    assert.equal(gap.hold('later',track.canBuffer(now),now),false);
    gap.resume(()=>assert.fail('unverified audio escaped'),now+10);
  }
  const gap=new SpeechGap();
  gap.hold('stalled',true,0);
  assert.equal(gap.resume(()=>assert.fail('expired audio'),1800),false);
});

test('the scanner freezes the video once, retries tilted faces and never rescues a group',async t=>{
  const saved={document:globalThis.document,faceapi:globalThis.faceapi};
  t.after(()=>Object.assign(globalThis,saved));
  let frames=0;
  const video={videoWidth:640,videoHeight:480};
  globalThis.document={createElement:()=>({getContext:()=>({
    canvas:{},save(){},restore(){},translate(){},rotate(){},fillRect(){},
    drawImage(image){if(image===video) frames++;}
  })})};
  const face=descriptor=>({descriptor,detection:{box:{x:270,y:190,width:100,height:100},score:.9}});
  const framesToDetect=[[face('retry')],[face('match')],[face('one'),face('two')]];
  globalThis.faceapi={TinyFaceDetectorOptions:class {},detectAllFaces:()=>({
    withFaceLandmarks:()=>({withFaceDescriptors:async()=>framesToDetect.shift()})
  })};
  const scanner=new FaceScanner();
  const [found]=await scanner.scan(video,true,f=>f.descriptor);
  assert.equal(found.descriptor,'match');
  assert.deepEqual(found.detection.box,face().detection.box);
  assert.equal(frames,1);
  assert.equal((await scanner.scan(video,true,()=>assert.fail('multiple faces'))).length,2);
  assert.equal(frames,2);
});
