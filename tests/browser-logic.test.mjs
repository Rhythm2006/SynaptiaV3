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
