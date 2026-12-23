import assert from 'node:assert/strict';
import { test } from 'node:test';

import { scoreChange } from '../../src/lib/lock';
import { makeReset } from '../../src/lib/reset';
import type { Participant, Penalty, Score } from '../../src/lib/types';

const p = { id: 'p1', bib: 7, status: 'done', tableId: 't1', arrivedAt: 1, startedAt: 10, endedAt: 20, autoEnded: true, noAutoEnd: true } as Participant;
const score = (id: string, participantId: string, tableId: string, x: Partial<Score> = {}) => ({ id, participantId, tableId, seatId: 's', values: { a: 80 }, points: 8, submittedAt: 1, ...x }) as Score;
const scores = [score('a', 'p1', 't1'), score('b', 'p1', 't2'), score('c', 'p2', 't1')];
const pen = (id: string, kind: Penalty['kind'], participantId = 'p1') => ({ id, kind, participantId, name: '', points: 5, reason: 'r', at: 1 }) as Penalty;
const penalties = [pen('x', 'points'), pen('dq', 'disqualified'), pen('w', 'timeWaived'), pen('o', 'points', 'p2')];
const who = { uid: 'u', device: '3', reason: 'erreur', at: 5 };
const ids = (l: { id: string }[]) => l.map((x) => x.id);

test('remise à zéro : toutes ses notes, à toutes les tables, et rien d\'autre', () => {
  const { reset, patch } = makeReset(p, scores, penalties, { penalties: false, redo: false }, who);
  assert.deepEqual(ids(reset.marks), ['a', 'b']);
  assert.deepEqual(reset.marks[0].values, { a: 80 });
  assert.deepEqual([reset.penalties, reset.clock, reset.reason, reset.device], [[], null, 'erreur', '3']);
  // Le passage reste terminé : seules les notes sont à refaire.
  assert.deepEqual(patch, { markRound: 1, step: 0 });
});

test('remise à zéro : les pénalités partent sans la décision sur le temps, qui suit le chrono', () => {
  assert.deepEqual(ids(makeReset(p, scores, penalties, { penalties: true, redo: false }, who).reset.penalties), ['x', 'dq']);
  assert.deepEqual(ids(makeReset(p, scores, penalties, { penalties: false, redo: true }, who).reset.penalties), ['w']);
});

test('remise à zéro : passage à refaire, le candidat attend de nouveau', () => {
  const { reset, patch } = makeReset({ ...p, markRound: 2 }, scores, penalties, { penalties: true, redo: true }, who);
  assert.deepEqual(reset.clock, { startedAt: 10, endedAt: 20 });
  assert.deepEqual(patch, { markRound: 3, step: 0, status: 'arrived', startedAt: null, endedAt: null, autoEnded: false, noAutoEnd: false });
});

test('historique : la correction garde son tour de notation', () => {
  const x = scoreChange(score('a', 'p1', 't1', { round: 1 }), score('a', 'p1', 't1', { round: 1, values: { a: 90 } }), 'judge')!;
  assert.equal(x.round, 1);
  assert.equal('round' in scoreChange(score('a', 'p1', 't1'), score('a', 'p1', 't1', { values: { a: 90 } }), 'judge')!, false);
});
