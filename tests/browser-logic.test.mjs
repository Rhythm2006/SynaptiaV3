import test from 'node:test';
import assert from 'node:assert/strict';
import {exercise,matches,nextLevel} from '../static/training.mjs';
import {highlights} from '../static/highlights.mjs';

test('local exercises have a solution and three hints in all 15 combinations', () => {
  for (const type of ['riddle','math','logic','wordplay','trivia']) {
    for (const level of ['easy','medium','hard']) {
      const task = exercise(type,level);
      assert.equal(task.hints.length,3);
      assert.ok(task.explanation && task.question);
      assert.ok(matches(task.answer.toUpperCase(),task.answer));
      assert.ok(!matches('incorrect',task.answer));
    }
  }
  assert.equal(matches('a towel','towel'),true);
  assert.equal(matches('-20','20'),false);
});
test('adaptive changes require three completed exercises at the same level', () => {
  const won = {difficulty:'medium',solved:true};
  const skipped = {...won,solved:false};
  assert.equal(nextLevel([won,won],'medium'),'medium');
  assert.equal(nextLevel([won,won,won],'medium'),'hard');
  assert.equal(nextLevel([skipped,won,skipped],'medium'),'easy');
});
test('highlights prioritize plans, remove repeats and cap length', () => {
  assert.deepEqual(highlights('Hi. Visit on Friday. Okay. Visit on Friday!'),['Visit on Friday!']);
  const lines = highlights('Call me tomorrow. Nice day. New job. Bring food. '+ 'Example '.repeat(40));
  assert.equal(lines.length,3);
  assert.ok(lines.includes('Call me tomorrow.'));
  assert.ok(lines.every(s=>s.split(/\s+/).length<=25));
});

import {refreshNotes} from '../static/highlights.mjs';
import {voiceMatches} from '../static/voice.mjs';
import {Segmenter} from '../static/listener.mjs';

test('automatic notes retain plans across chatter, duplicates and uncertain speech',()=>{
  const original=['Meet at the station on Friday','Lives in Brighton'];
  for(const transcript of ['Hello there. How are you?', "We'll meet at the station on Friday.",
    'I think we might meet tomorrow.', 'Okay thanks for watching!', 'Please bring my medicine if you can.',
    'Visit us at', 'Can we meet next year?', 'I like this song.', 'I like '+ 'very '.repeat(16)+'long sentences.']){
    assert.strictEqual(refreshNotes(original,transcript),original,transcript);
  }
  assert.deepEqual(refreshNotes(original,"Well, we'll meet on Saturday. Then send a letter."),
    ['Meet on Saturday','Lives in Brighton']);
  assert.deepEqual(refreshNotes([], "I live in Brighton. I work at the museum. How are you?"),
    ['Lives in Brighton','Works at the museum']);
});
test('different or ambiguous voices never pass the voice gate',()=>{
  assert.ok(voiceMatches([1,0],[1,0]));
  assert.ok(!voiceMatches([0,1],[1,0]));
  assert.ok(!voiceMatches([1,0],[1,0],[[.96,.28]]));
  assert.ok(!voiceMatches([1,0],null));
  assert.ok(!voiceMatches([NaN,0],[1,0]));
});
test('silence and short sounds fail closed, and a pause ends an utterance',()=>{
  const segment = new Segmenter();
  const push=(count,x)=>Array.from({length:count},()=>segment.push(new Float32Array(128).fill(x),false)).filter(Boolean);
  assert.equal(push(600,0).length,0);
  push(30,.1);
  assert.equal(push(100,0).length,0);
  assert.equal(push(250,.1).length,0);
  assert.equal(push(100,0).length,1);
  assert.equal(push(250,0).length,0);
});

test('voice enrollment ignores a long gap and waits for both halves',()=>{
  const segment=new Segmenter();
  const send=(n,x)=>Array.from({length:n},()=>segment.push(new Float32Array(128).fill(x),true)).filter(Boolean);
  assert.equal(send(1000,0).length,0);
  assert.equal(send(270,.1).length,0);
  assert.equal(send(500,0).length,0);
  assert.equal(send(260,.1).length,1);
});
