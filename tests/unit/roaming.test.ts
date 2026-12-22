import assert from 'node:assert/strict';
import { test } from 'node:test';

import { allSeats, cleanPlacements, planMoves, replan, roamingProgress, seatOf, unscored } from '../../src/lib/judges';
import { computeResult } from '../../src/lib/scoring';
import type { Contest, Participant, Score } from '../../src/lib/types';

const crit = (id: string) => [{ id, group: '', name: id, max: 10 }];
const make = (over: Partial<Contest> = {}) =>
  ({
    id: 'c',
    roles: [
      { id: 'fab', name: 'Fab', criteria: crit('a') },
      { id: 'hyg', name: 'Hygiène', criteria: crit('b') },
    ],
    seats: [{ id: 's1', roleId: 'fab' }],
    tables: ['t1', 't2', 't3'].map((id) => ({ id, name: id, judges: {} })),
    judges: ['A', 'B'].map((id) => ({ id, lastName: id, firstName: '', roleIds: ['fab', 'hyg'] })),
    placements: {},
    pastPlacements: {},
    roaming: [
      { id: 'r1', roleId: 'hyg', tableIds: ['t1', 't2'] },
      { id: 'r2', roleId: 'hyg', tableIds: [] },
    ],
    ...over,
  }) as unknown as Contest;
const person = (id: string, tableId: string, status = 'done') => ({ id, bib: 1, name: id, tableId, status }) as Participant;
const score = (p: string, tableId: string, seatId: string, roleId: string, points: number) =>
  ({ id: `${p}_${tableId}_${seatId}`, participantId: p, tableId, seatId, roleId, judgeName: '', values: {}, points, submittedAt: 1 }) as Score;
const seat = (c: Contest, id: string) => allSeats(c).find((s) => s.seatId === id)!;

test('placer un juge itinérant ouvre toutes ses tables, le remplacer garde ses notes en attente', () => {
  let c = make();
  assert.equal(allSeats(c).length, 5);
  c = { ...c, ...planMoves(c, [{ seat: seat(c, 'r1'), to: c.judges![0] }], '').patch };
  assert.deepEqual(c.placements, { 't1|r1': 'A', 't2|r1': 'A' });
  assert.equal(seatOf(c, 'A')?.seatId, 'r1');
  c = { ...c, ...planMoves(c, [{ seat: seat(c, 'r1'), to: c.judges![1] }], '').patch };
  assert.deepEqual(c.placements, { 't1|r1': 'B', 't2|r1': 'B' });
  assert.deepEqual(c.pastPlacements, { 't1|r1': ['A'], 't2|r1': ['A'] });
});

test('changer ses tables le garde placé, et une note en route reste acceptée', () => {
  const c = make({ placements: { 't1|r1': 'A', 't2|r1': 'A' } });
  const next = replan(c, { ...c, roaming: [{ id: 'r1', roleId: 'hyg', tableIds: ['t2', 't3'] }] });
  assert.deepEqual(next.placements, { 't2|r1': 'A', 't3|r1': 'A' });
  assert.deepEqual(next.pastPlacements, { 't1|r1': ['A'] });
  assert.deepEqual(cleanPlacements({ ...c, roaming: [] }), {});
});

test('tous : moyenne des juges itinérants, complet quand chacun a noté', () => {
  const c = make();
  const p = person('p', 't1');
  const one = [score('p', 't1', 's1', 'fab', 8), score('p', 't1', 'r1', 'hyg', 4)];
  assert.deepEqual([computeResult(c, p, one).expected, computeResult(c, p, one).complete], [3, false]);
  const r = computeResult(c, p, [...one, score('p', 't1', 'r2', 'hyg', 6)]);
  assert.deepEqual([r.total, r.complete], [13, true]);
  // r1 ne suit pas la table 3 : une seule note Hygiène y est attendue.
  assert.equal(computeResult(c, person('q', 't3'), []).expected, 2);
});

test('un seul : la première note suffit', () => {
  const c = make({ sharedRoleIds: ['hyg'] });
  const p = person('p', 't1');
  const marks = [score('p', 't1', 's1', 'fab', 8), score('p', 't1', 'r2', 'hyg', 4)];
  assert.deepEqual([computeResult(c, p, marks).total, computeResult(c, p, marks).complete], [12, true]);
  assert.equal(computeResult(c, p, marks.slice(0, 1)).complete, false);
  assert.deepEqual(unscored(c, [p], marks, seat(c, 'r1')), []);
  assert.equal(unscored(make(), [p], marks, seat(c, 'r1')).length, 1);
});

test('avancement par juge, sur ses tables seulement', () => {
  const people = [person('p', 't1'), person('q', 't2', 'ongoing'), person('r', 't3'), person('x', 't1', 'arrived')];
  const list = roamingProgress(make(), people, [score('p', 't1', 'r1', 'hyg', 4)]);
  assert.deepEqual(list.map((x) => [x.seat.seatId, x.done, x.total]), [['r1', 1, 2], ['r2', 0, 3]]);
});

test('sans juge itinérant, rien ne change', () => {
  const c = make({ roaming: undefined, seats: [{ id: 's1', roleId: 'fab' }, { id: 's2', roleId: 'hyg' }] });
  assert.equal(allSeats(c).length, 6);
  assert.equal(computeResult(c, person('p', 't1'), []).expected, 2);
});
