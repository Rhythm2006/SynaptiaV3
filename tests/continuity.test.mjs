import test from 'node:test';
import assert from 'node:assert/strict';
import {FaceContinuity,matchId} from '../static/tracking.mjs';
import {AudioModel} from '../static/audio-models.mjs';

test('short dropouts retain the card but pause capture and profile writes',()=>{
  const track=new FaceContinuity();
  track.accept(0);
  assert.equal(track.fresh(500),true);
  assert.equal(track.gap(600,false),false);
  assert.equal(track.fresh(601),false);
  assert.equal(track.gap(2700,false),false);
  track.accept(2800);
  assert.equal(track.fresh(2800),true);
  assert.equal(track.fresh(5000),false);
  assert.equal(track.gap(5300,false),false);
  assert.equal(track.gap(7700,false),true);
});

test('setup retains up to eight seconds of dropout but not a different identity',()=>{
  const track=new FaceContinuity();
  assert.equal(track.gap(0,true),false);
  assert.equal(track.gap(7300,true),false);
  assert.equal(track.gap(8000,true),true);
  track.accept(8100);
  assert.equal(track.gap(8200,true,'other'),false);
  assert.equal(track.gap(8500,true,'other'),true);
});

test('only an existing match has a wider exit threshold, close ties are never accepted',()=>{
  const a={p:{id:'a'},d:.51};
  assert.equal(matchId([a],''),'');
  assert.equal(matchId([a],'a'),'a');
  assert.equal(matchId([a],'b'),'');
  assert.equal(matchId([a,{p:{id:'b'},d:.52}],'a'),'');
  assert.equal(matchId([],'a'),'new');
});

test('one worker survives cancelation and a stale result cannot reach the next user',async t=>{
  const jobs=[];
  let workers=0;
  const original=globalThis.Worker;
  t.after(()=>{globalThis.Worker=original;});
  globalThis.Worker=class {
    constructor(){workers++;}
    postMessage(data){
      if(!data.audio) return queueMicrotask(()=>this.onmessage({data:{ready:true}}));
      jobs.push(()=>this.onmessage({data:{text:data.audio}}));
    }
  };
  const engine=new AudioModel('model','module');
  await Promise.all([engine.warm(),engine.warm()]);
  const old=new AbortController();
  const first=engine.run({audio:'old'},old.signal);
  await new Promise(resolve=>setImmediate(resolve));
  old.abort();
  const second=engine.run({audio:'current'},new AbortController().signal);
  assert.equal(jobs.length,1);
  jobs.shift()();
  await assert.rejects(first,{name:'AbortError'});
  await new Promise(resolve=>setImmediate(resolve));
  jobs.shift()();
  assert.deepEqual(await second,{text:'current'});
  assert.equal(workers,1);
});
