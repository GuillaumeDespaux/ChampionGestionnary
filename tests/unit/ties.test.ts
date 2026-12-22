import assert from 'node:assert/strict';
import { test } from 'node:test';

import { judgeGaps } from '../../src/lib/gaps';
import { ranking } from '../../src/lib/scoring';
import type { Contest, Participant, Score } from '../../src/lib/types';

const contest = {
  id: 'c',
  roles: [
    { id: 'f', name: 'Fab', criteria: [{ id: 'x', group: '', name: 'Geste', max: 50 }] },
    { id: 'c', name: 'Cuisine', criteria: [{ id: 'g', group: '', name: 'Goût', max: 30 }, { id: 'v', group: '', name: 'Visuel', max: 20 }] },
  ],
  seats: [{ id: 's1', roleId: 'f' }, { id: 's2', roleId: 'c' }, { id: 's3', roleId: 'c' }, { id: 's4', roleId: 'c' }],
  tables: [{ id: 't1', name: 'T1', judges: {} }],
} as unknown as Contest;
const people = ['a', 'b', 'd'].map((id, i) => ({ id, bib: i + 1, name: id, tableId: 't1', status: 'done' }) as Participant);
const mark = (p: string, seat: string, roleId: string, values: Record<string, number>, judgeName = seat) =>
  ({ id: `${p}_t1_${seat}`, participantId: p, tableId: 't1', seatId: seat, roleId, judgeName, values, points: 0, submittedAt: 1 }) as Score;
// Tous à 60 : a = 30 + 30 (goût 20, visuel 10), b = 20 + 40, d = 30 + 30 (goût 15, visuel 15).
const scores = [
  mark('a', 's1', 'f', { x: 60 }), mark('a', 's2', 'c', { g: 200 / 3, v: 50 }),
  mark('b', 's1', 'f', { x: 40 }), mark('b', 's2', 'c', { g: 100, v: 50 }),
  mark('d', 's1', 'f', { x: 60 }), mark('d', 's2', 'c', { g: 50, v: 75 }),
];
const order = (tieBreak?: string[]) => ranking({ ...contest, tieBreak }, people, scores).map((r) => `${r.participant.id}${r.rank}`);

test('égalité : sans règle, tous au même rang', () => assert.deepEqual(order(), ['a1', 'b1', 'd1']));
test('égalité : type de jury, puis critère', () => {
  assert.deepEqual(order(['role:c']), ['b1', 'a2', 'd2']);
  assert.deepEqual(order(['role:c', 'crit:g']), ['b1', 'a2', 'd3']);
  assert.deepEqual(order(['role:f', 'crit:v']), ['d1', 'a2', 'b3']);
  assert.deepEqual(order(['role:disparu']), ['a1', 'b1', 'd1']);
});
test('égalité : le départage est expliqué, et ne passe jamais avant le total', () => {
  const by = ranking({ ...contest, tieBreak: ['role:c'] }, people, scores).map((r) => r.tieBrokenBy);
  assert.deepEqual(by, ['Cuisine', 'Cuisine', undefined]);
  const better = [...scores.filter((s) => s.id !== 'a_t1_s1'), mark('a', 's1', 'f', { x: 70 })];
  const rows = ranking({ ...contest, tieBreak: ['role:c'] }, people, better);
  assert.deepEqual([rows[0].participant.id, rows[0].tieBrokenBy], ['a', undefined]);
});

test('écart : le juge éloigné est nommé, sous le seuil rien', () => {
  const p = [people[0]];
  const three = (last: number) => [70, 74, last].map((v, i) => mark('a', `s${i + 2}`, 'c', { g: v, v }, ['Ana', 'Bob', 'Cléo'][i]));
  const [g] = judgeGaps(contest, p, three(30));
  assert.deepEqual([g.judge, g.gap, g.roleName], ['Cléo', 42, 'Cuisine']);
  assert.equal(judgeGaps(contest, p, three(60)).length, 0);
  assert.equal(judgeGaps({ ...contest, gapAlert: 10 }, p, three(60)).length, 1);
  assert.equal(judgeGaps({ ...contest, gapAlert: 0 }, p, three(0)).length, 0);
});
test('écart : deux juges, aucun n est désigné ; un seul juge ou un forfait, pas d alerte', () => {
  const two = [mark('a', 's2', 'c', { g: 90, v: 90 }), mark('a', 's3', 'c', { g: 50, v: 50 })];
  assert.deepEqual(judgeGaps(contest, people, two).map((g) => [g.judge, g.gap]), [[null, 40]]);
  assert.equal(judgeGaps(contest, people, two.slice(1)).length, 0);
  assert.equal(judgeGaps(contest, [{ ...people[0], status: 'withdrawn' }], two).length, 0);
});
