import test from 'node:test';
import assert from 'node:assert/strict';
import { applyEvent, bucketFor, initialState, sampleEvent } from './simulation.js';

const dot = { runs: 0, extra: false, wicket: false, label: '0' };
test('legal balls, wides and strike rotation', () => {
  const start = initialState();
  const wide = applyEvent(start, { runs: 1, extra: true, wicket: false, label: 'WD' });
  assert.equal(wide.state.balls, 0);
  assert.equal(wide.state.runs, 1);
  assert.equal(wide.state.striker, 0);
  const single = applyEvent(wide.state, { runs: 1, extra: false, wicket: false, label: '1' });
  assert.equal(single.state.striker, 1);
  assert.equal(start.runs, 0);
});
test('over ends after six legal balls and rotates bowler', () => {
  let state = initialState();
  for (let i = 0; i < 5; i++) state = applyEvent(state, dot).state;
  const last = applyEvent(state, dot);
  assert.equal(last.over, 1);
  assert.equal(last.overEnded, true);
  assert.equal(last.state.bowler, 7);
  assert.equal(last.state.striker, 1);
  assert.equal(last.state.overRuns, 0);
});
test('ten wickets end innings and chase can finish on an extra', () => {
  let state = initialState();
  for (let i = 0; i < 10; i++) state = applyEvent(state, { ...dot, wicket: true, label: 'W' }).state;
  assert.equal(state.innings, 2);
  assert.equal(state.firstInnings, 0);
  const finish = applyEvent(state, { runs: 1, extra: true, wicket: false, label: 'WD' });
  assert.equal(finish.state.result, 'Second team won');
  assert.equal(finish.inningsEnded, true);
  assert.throws(() => applyEvent(finish.state, dot));
});
test('full innings and tied result', () => {
  let state = initialState();
  for (let i = 0; i < 240; i++) state = applyEvent(state, dot).state;
  assert.equal(state.result, 'Match tied');
});
test('prediction boundaries and event sampling', () => {
  assert.deepEqual([0, 5, 6, 9, 10].map(bucketFor), ['low', 'low', 'medium', 'medium', 'high']);
  assert.equal(sampleEvent(() => 0).wicket, true);
  assert.equal(sampleEvent(() => 0.05).extra, true);
  assert.equal(sampleEvent(() => 0.99).runs, 6);
});
