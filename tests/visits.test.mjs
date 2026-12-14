import test from 'node:test';
import assert from 'node:assert/strict';
import {candidateLines,collectLines,selectCues} from '../static/highlights.mjs';
import {MAX_VISITS,conversationHistory,withVisit,visitLabel,recall} from '../static/visits.mjs';
import {Segmenter} from '../static/listener.mjs';

test('a story can produce highlights without an appointment or a keyword',()=>{
  const lines=collectLines([], 'Our family went to the beach. We built a sand castle. Our family went to the beach!');
  assert.deepEqual(selectCues(lines),['Our family went to the beach','We built a sand castle']);
  const [excerpt]=candidateLines('Our family spent a wonderful week exploring the rolling hills by the sea and playing with our new dog on the beach.');
  assert.ok(excerpt.endsWith('…') && excerpt.length<=90);
  assert.deepEqual(candidateLines('Hello. Thank you so much. Is that your new dog?'),[]);
});

test('semantic similarity prevents a paraphrase from taking both places',()=>{
  const lines=['Our family visited the beach','We went to the seaside','Our dog learned to swim'];
  const scores=[[1,.93,.1],[.93,1,.1],[.1,.1,1]];
  const notes=selectCues(lines,[],scores);
  assert.equal(notes.length,2);
  assert.ok(notes.includes(lines[2]));
  assert.ok(notes.every(x=>lines.includes(x)));
});

test('a plan survives more than 16 subsequent sentences',()=>{
  const pinned=['Meet at the station on Friday'];
  let lines=pinned;
  for(let i=0;i<36;i++) lines=collectLines(lines,'The dog found a stick '+i+'.',pinned);
  assert.equal(lines.length,16);
  assert.ok(selectCues(lines,pinned).includes(pinned[0]));
});

test('a brief quiet utterance can finish on face loss without joining later speech',()=>{
  const segment=new Segmenter();
  for(let i=0;i<160;i++) segment.push(new Float32Array(128).fill(.007),false);
  assert.equal(segment.finish().length,160*128);
  assert.equal(segment.finish(),undefined);
  for(let i=0;i<50;i++) segment.push(new Float32Array(128).fill(.007),false);
  assert.equal(segment.finish(),undefined);
});

test('old undated notes remain accessible and are never labeled as a meeting',()=>{
  const old={notes:['Likes gardening']};
  const [saved]=conversationHistory(old);
  assert.equal(visitLabel(saved),'Saved highlights');
  assert.match(visitLabel(conversationHistory({...old,updated:1000})[0]),/^Saved /);
  const current={id:'current',at:2000,notes:['Planted roses']};
  const person=withVisit(old,current);
  assert.deepEqual(recall(person,'current'),{last:saved,now:current});
  assert.deepEqual(recall(person,'later'),{last:current,now:undefined});
  assert.deepEqual(withVisit(person,{...current,notes:[]}).notes,old.notes);
  assert.deepEqual(old,{notes:['Likes gardening']});
});

test('late results and edits stay in the right conversation and history is bounded',()=>{
  const first={id:'a',at:1000,notes:['The dog learned to swim']};
  const second={id:'b',at:2000,notes:['Lunch together tomorrow']};
  let person=withVisit(withVisit({},second),first);
  person=withVisit(person,{...first,notes:['Our dog loves water']});
  assert.equal(person.visits.length,2);
  assert.deepEqual(person.notes,second.notes);
  assert.equal(recall(person,'b').last.notes[0],'Our dog loves water');
  for(let i=0;i<MAX_VISITS;i++) person=withVisit(person,{...second,id:'later'+i,at:3000+i});
  assert.equal(person.visits.length,MAX_VISITS);
  assert.equal(person.visits.at(-1).id,'later0');
});
