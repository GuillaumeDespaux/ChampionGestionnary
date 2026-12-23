import assert from 'node:assert/strict';
import { test } from 'node:test';

import { allSeats } from '../../src/lib/judges';
import { canUnarrive, endPatch, penaltiesOf, prepPatch, stageOf, startPatch, stepPatch, toAdvance } from '../../src/lib/passage';
import { flowOf, stepsOf } from '../../src/lib/phases';
import { buildContest } from '../../src/lib/presets';
import { makeReset } from '../../src/lib/reset';
import { allTimers, busyAt, lastTimer, nextTimer, resumeTimer, runningTimer, startTimer, stopTimer, timersNow } from '../../src/lib/timers';
import type { Contest, Participant, Penalty, Score, StepTimer } from '../../src/lib/types';

const timer = (id: string, seats: string[], over: Partial<StepTimer> = {}): StepTimer => ({ id, name: id, limitMin: 3, points: 10, perMinute: false, seats, ...over });
const make = (over: Partial<Contest> = {}) =>
  ({
    id: 'c',
    roles: ['fab', 'pizza'].map((id) => ({ id, name: id, criteria: [{ id, group: '', name: id, max: 10 }] })),
    steps: [
      { id: '1', name: 'Fabrication', clock: true, roleIds: ['fab'], timers: [timer('inst', ['f'])] },
      { id: '2', name: 'Four', roleIds: [], timers: [timer('cuisson', ['p'], { limitMin: 0 })] },
      { id: '3', name: 'Dégustation', roleIds: ['pizza'], timers: [timer('coupe', ['p'], { perMinute: true })] },
    ],
    seats: [{ id: 'f', roleId: 'fab' }, { id: 'p', roleId: 'pizza' }],
    tables: ['t1', 't2'].map((id) => ({ id, name: id, judges: {} })),
    judges: [],
    placements: {},
    ...over,
  }) as unknown as Contest;
const c = make();
const person = (x: Partial<Participant> = {}) => ({ id: 'x', bib: 1, name: 'X', status: 'arrived', tableId: 't1', startedAt: null, endedAt: null, ...x }) as Participant;
const seat = (key: string) => allSeats(c).find((s) => s.key === key)!;
const mark = (seatId: string, roleId: string) => ({ id: `x_t1_${seatId}`, participantId: 'x', tableId: 't1', seatId, roleId, values: {}, points: 5 }) as unknown as Score;
const MIN = 60_000;

test('installation, puis chrono principal, puis un autre juge : un seul à la fois, dans l’ordre', () => {
  let p = person();
  const f = seat('t1|f');
  const j = seat('t1|p');
  const marks: Score[] = [];
  assert.equal(nextTimer(c, p, f)?.id, 'inst');
  assert.equal(nextTimer(c, p, j), undefined, 'pas confié à ce juge');
  assert.equal(nextTimer(c, p, seat('t2|f')), undefined, 'pas à sa table');
  p = { ...p, ...startTimer(c, p, nextTimer(c, p, f)!, 1000, f) };
  assert.equal(p.timerBy, 'inst|f');
  assert.deepEqual([p.status, runningTimer(c, p)?.id, nextTimer(c, p, f)], ['arrived', 'inst', undefined]);
  assert.equal(canUnarrive(p, []), false);
  p = { ...p, ...stopTimer(p, allTimers(c)[0], 5000, f) };
  assert.deepEqual([lastTimer(c, p, f)?.id, runningTimer(c, p)], ['inst', undefined]);
  p = { ...p, ...resumeTimer(p, allTimers(c)[0], f) };
  assert.deepEqual(p.timer_inst, { startedAt: 1000, endedAt: null });
  p = { ...p, ...stopTimer(p, allTimers(c)[0], 6000, f), ...startPatch('t1', 7000) };
  assert.deepEqual(timersNow(c, p), [], 'en piste : seul le chrono principal');
  marks.push(mark('f', 'fab'));
  p = { ...p, ...endPatch(9000) };
  // Étape sans jury : elle attend l'arrêt de son chrono, puis la suite s'ouvre.
  assert.equal(stageOf(c, marks, p), 'tasting');
  assert.deepEqual(toAdvance(c, marks, [p]), []);
  assert.equal(nextTimer(c, p, j)?.id, 'cuisson');
  p = { ...p, ...startTimer(c, p, nextTimer(c, p, j)!, 10_000, j) };
  assert.deepEqual(toAdvance(c, marks, [p]), []);
  p = { ...p, ...stopTimer(p, allTimers(c)[1], 20_000, j) };
  assert.equal(toAdvance(c, marks, [p]).length, 1);
  p = { ...p, ...stepPatch(c, p) };
  marks.push(mark('p', 'pizza'));
  assert.equal(stageOf(c, marks, p), 'tasting', 'noté, mais son dernier chrono reste à faire');
  p = { ...p, ...startTimer(c, p, nextTimer(c, p, j)!, 21_000, j) };
  p = { ...p, ...stopTimer(p, allTimers(c)[2], 22_000, j) };
  assert.equal(stageOf(c, marks, p), 'done');
});

test('chrono d’avant le passage : il faut une table, ou une seule table', () => {
  assert.deepEqual(timersNow(c, person({ tableId: null })), []);
  const one = make({ tables: [{ id: 't1', name: 't1', judges: {} }] });
  const p = person({ tableId: null });
  assert.equal(startTimer(one, p, nextTimer(one, p)!, 1).tableId, 't1');
  const other = person({ id: 'y', ...startTimer(c, person(), allTimers(c)[0], 1) });
  assert.equal(busyAt(c, [other], 't1', 'x')?.id, 'y');
  assert.equal(busyAt(c, [other], 't1', 'y'), undefined);
  // Avec une étape avant, il faut d'abord y être entré.
  const prep = make({ steps: [{ id: '0', name: 'P', roleIds: ['pizza'] }, ...c.steps!] });
  assert.deepEqual(timersNow(prep, person()), []);
  assert.deepEqual(timersNow(prep, person(prepPatch(true, 1))).map((t) => t.id), ['inst']);
});

test('dépassement : chaque chrono a sa pénalité, que l’organisateur annule sans toucher aux autres', () => {
  const k = make({ timing: { limitMin: 10, points: 50, perMinute: false } });
  const p = person({ status: 'done', startedAt: 0, endedAt: 11 * MIN, timer_inst: { startedAt: 1, endedAt: 4 * MIN }, timer_cuisson: { startedAt: 1, endedAt: 99 * MIN }, timer_coupe: { startedAt: 1, endedAt: 4.5 * MIN + 1 } });
  p.startedAt = 1;
  const all = penaltiesOf(k, p, []);
  assert.deepEqual(all.lines.map((l) => [l.id, l.points]), [['x_temps_inst', 10], ['x_temps_coupe', 20], ['x_temps', 50]]);
  const waive = (id: string) => ({ id, participantId: 'x', kind: 'timeWaived', points: 0, reason: '', name: '', at: 1 }) as Penalty;
  const one = penaltiesOf(k, p, [waive('x_temps_inst')]);
  assert.deepEqual([one.points, one.waived, one.waivedTimers], [70, false, [{ id: 'x_temps_inst', name: 'inst' }]]);
  const main = penaltiesOf(k, p, [waive('x_temps')]);
  assert.deepEqual([main.points, main.waived, main.waivedTimers], [30, true, []]);
  assert.equal(penaltiesOf(k, person({ timer_inst: { startedAt: 1, endedAt: null } }), []).points, 0, 'encore en cours');
});

test('passage à refaire : tous les chronos à zéro, gardés dans l’historique', () => {
  const p = person({ status: 'done', startedAt: 5, endedAt: 9, timer_inst: { startedAt: 1, endedAt: 4 } });
  const who = { uid: null, device: '1', reason: 'r', at: 1 };
  const { reset, patch } = makeReset(p, [], [], { penalties: false, redo: true }, who);
  assert.deepEqual([reset.timers, patch.timer_inst, patch.timerBy], [{ inst: { startedAt: 1, endedAt: 4 } }, null, '']);
  assert.equal(nextTimer(c, { ...p, ...patch })?.id, 'inst');
  assert.equal('timers' in makeReset(p, [], [], { penalties: false, redo: false }, who).reset, false);
});

test('règles Firestore et concours pizza : rang et sièges de chaque chrono', () => {
  assert.deepEqual(flowOf(c).timers, { inst: { step: 0, seats: ['f'] }, cuisson: { step: 1, seats: ['p'] }, coupe: { step: 2, seats: ['p'] } });
  const pizza = buildContest('X', '', 'pizza', 2) as Contest;
  assert.deepEqual(allTimers(pizza).map((t) => [t.name, t.limitMin, t.atClock]), [['Installation', 3, true]]);
  assert.deepEqual(stepsOf(pizza).map((s) => s.name), ['Fabrication', 'Dégustation']);
  assert.deepEqual(allTimers(make({ steps: undefined })), [], 'ancien concours');
});
