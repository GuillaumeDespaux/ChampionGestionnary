import assert from 'node:assert/strict';
import { test } from 'node:test';

import { allMarksIn, byPassage, canUnarrive, clockOffset, clockText, elapsed, lastStopped, movePassage, nextUp, overSeconds, penaltiesOf, toAutoEnd, unarrivePatch, undoPatch, withdrawPatch } from '../../src/lib/passage';
import { computeResult, ranking } from '../../src/lib/scoring';
import type { Contest, Participant, Penalty, Score } from '../../src/lib/types';

const MIN = 60_000;
const contest = {
  id: 'c',
  roles: [{ id: 'r', name: 'Jury', criteria: [{ id: 'k', group: '', name: 'Goût', max: 100 }] }],
  seats: [{ id: 's1', roleId: 'r' }, { id: 's2', roleId: 'r' }],
  tables: [{ id: 't1', name: 'T1', judges: {} }],
  timing: { limitMin: 10, points: 5, perMinute: false },
} as unknown as Contest;
const person = (id: string, bib: number, extra: Partial<Participant> = {}) =>
  ({ id, bib, name: id, status: 'done', tableId: 't1', arrivedAt: null, startedAt: 1, endedAt: 1 + 5 * MIN, ...extra }) as Participant;
const score = (p: string, seat: string, points: number) =>
  ({ id: `${p}_t1_${seat}`, participantId: p, tableId: 't1', seatId: seat, roleId: 'r', judgeName: '', values: { k: points }, points, submittedAt: 1 }) as Score;
const pen = (participantId: string, x: Partial<Penalty>): Penalty => ({ id: `${participantId}_${x.kind}_${x.points}`, participantId, kind: 'points', name: 'Retard', points: 0, reason: '', at: 1, ...x });

test('chrono : écoulé, dépassement et texte', () => {
  const p = person('a', 1, { status: 'ongoing', endedAt: null });
  assert.equal(elapsed(p, 1 + 4 * MIN), 4 * MIN);
  assert.equal(elapsed({ ...p, status: 'arrived' }, 9), null);
  assert.equal(overSeconds(contest, 10 * MIN), 0);
  assert.equal(overSeconds(contest, 10 * MIN + 1000), 1);
  assert.equal(overSeconds({ ...contest, timing: undefined }, 99 * MIN), 0);
  assert.equal(clockText(65_000), '1:05');
  assert.equal(clockText(3_725_000), '1:02:05');
});

test('temps dépassé : une fois, par minute commencée, annulé, jamais pendant le passage', () => {
  const late = person('a', 1, { endedAt: 1 + 12 * MIN + 1000 });
  assert.equal(penaltiesOf(contest, late, []).points, 5);
  const perMinute = { ...contest, timing: { limitMin: 10, points: 5, perMinute: true } };
  assert.equal(penaltiesOf(perMinute, late, []).points, 15);
  assert.equal(penaltiesOf(perMinute, person('a', 1, { endedAt: 1 + 10 * MIN }), []).points, 0);
  assert.equal(penaltiesOf(contest, { ...late, status: 'ongoing' }, []).points, 0);
  const waived = penaltiesOf(contest, late, [pen('a', { kind: 'timeWaived' })]);
  assert.deepEqual([waived.points, waived.waived], [0, true]);
});

test('fin automatique : le dépassement attend la décision de l organisateur', () => {
  const late = person('a', 1, { endedAt: 1 + 20 * MIN, autoEnded: true });
  const open = penaltiesOf(contest, late, []);
  assert.deepEqual([open.points, open.undecided?.points], [0, 5]);
  const counted = penaltiesOf(contest, late, [pen('a', { kind: 'timeCounted' })]);
  assert.deepEqual([counted.points, counted.undecided], [5, null]);
});

test('classement : pénalités retirées du total, jamais sous zéro, disqualifié hors classement', () => {
  const people = [person('a', 1), person('b', 2), person('d', 3)];
  const scores = [score('a', 's1', 90), score('b', 's1', 85), score('d', 's1', 99)];
  const all = [pen('a', { points: 10 }), pen('d', { kind: 'disqualified', reason: 'triche' })];
  assert.deepEqual(ranking(contest, people, scores, undefined, all).map((r) => [r.participant.id, r.rank, r.gross, r.total]), [['b', 1, 85, 85], ['a', 2, 90, 80]]);
  assert.equal(computeResult(contest, people[0], scores, [pen('a', { points: 500 })]).total, 0);
});

test('fin automatique : seulement quand tous les juges ont noté', () => {
  const p = person('a', 1, { status: 'ongoing', endedAt: null });
  const one = [score('a', 's1', 1)];
  const two = [...one, score('a', 's2', 1)];
  assert.equal(allMarksIn(contest, one, p), false);
  assert.equal(allMarksIn(contest, two, p), true);
  assert.equal(allMarksIn({ ...contest, seats: [] }, two, p), false);
  assert.deepEqual(toAutoEnd(contest, two, [p]).map((x) => x.id), ['a']);
  assert.deepEqual(toAutoEnd({ ...contest, autoEnd: false }, two, [p]), []);
  assert.deepEqual(toAutoEnd(contest, two, [{ ...p, ...undoPatch({ ...p, status: 'done' }) }]), []);
});

test('fin automatique : juges itinérants, un seul ou tous', () => {
  const roaming = { ...contest, seats: [], roaming: [{ id: 'x1', roleId: 'r', tableIds: ['t1'] }, { id: 'x2', roleId: 'r', tableIds: ['t1'] }] } as Contest;
  const p = person('a', 1, { status: 'ongoing' });
  const one = [score('a', 'x1', 1)];
  assert.equal(allMarksIn(roaming, one, p), false);
  assert.equal(allMarksIn({ ...roaming, sharedRoleIds: ['r'] }, one, p), true);
});

test('annuler : le chrono garde son départ, le forfait revient à l état d avant', () => {
  const p = person('a', 1);
  const back = { ...p, ...undoPatch(p) };
  assert.deepEqual([back.status, back.startedAt, back.endedAt], ['ongoing', 1, null]);
  const waiting = person('b', 2, { status: 'registered' });
  const gone = { ...waiting, ...withdrawPatch(waiting) };
  assert.equal({ ...gone, ...undoPatch(gone) }.status, 'registered');
  assert.equal(undoPatch(person('c', 3, { status: 'withdrawn', arrivedAt: 5 })).status, 'arrived');
});

test('ordre de passage : déplacer, nouveaux à la fin, fiches inchangées non réécrites', () => {
  const list = [1, 2, 3].map((n) => person(`p${n}`, n, { status: 'arrived' }));
  const apply = (all: Participant[], ch: ReturnType<typeof movePassage>) => all.map((p) => ({ ...p, ...ch.find((c) => c.id === p.id)?.patch }));
  const once = apply(list, movePassage(list, 'p3', 0));
  assert.deepEqual([...once].sort(byPassage).map((p) => p.id), ['p3', 'p1', 'p2']);
  assert.equal(movePassage(once, 'p2', 1).length, 2);
  const more = [...once, person('p0', 0, { status: 'registered' })];
  assert.deepEqual([...more].sort(byPassage).map((p) => p.id), ['p3', 'p1', 'p2', 'p0']);
  assert.deepEqual(movePassage(list, 'inconnu', 0), []);
});

test('horloge : écart avec le serveur, petite imprécision et réponse lente ignorées', () => {
  const date = 'Tue, 22 Dec 2026 12:00:30 GMT';
  const t = Date.parse(date);
  assert.equal(clockOffset(date, t - 26_000, t - 26_000), 26_500);
  assert.equal(clockOffset(date, t, t + 1000), 0);
  assert.equal(clockOffset(date, t - 60_000, t), null);
  assert.equal(clockOffset(null, t, t), null);
  assert.equal(clockOffset('n importe quoi', t, t), null);
});

test('chrono : le juge voit les arrivés de ses tables, dans l’ordre de passage', () => {
  const at = (id: string, bib: number, extra = {}) => person(id, bib, { status: 'arrived', tableId: 't1', ...extra });
  const list = [at('a', 1), at('b', 2, { order: 1 }), at('c', 3, { tableId: 't2' }), at('d', 4, { status: 'registered' }), at('e', 5, { tableId: null })];
  assert.deepEqual(nextUp({ roles: [], tables: contest.tables }, list, ['t1']).map((p) => p.id), ['b', 'a', 'e']);
  // Plusieurs tables : sans table, il attend qu'on lui en attribue une.
  const two = { roles: [], tables: [...contest.tables, { id: 't2', name: 'T2', judges: {} }] };
  assert.deepEqual(nextUp(two, list, ['t1']).map((p) => p.id), ['b', 'a']);
  assert.deepEqual(nextUp(two, list, ['t1', 't2']).map((p) => p.id), ['b', 'a', 'c']);
});

test('chrono : on reprend seulement le dernier arrêté, si la table est libre', () => {
  const done = (id: string, endedAt: number, tableId = 't1') => person(id, 1, { status: 'done', tableId, startedAt: 1, endedAt });
  const list = [done('a', 10), done('b', 30), done('c', 40, 't2')];
  assert.equal(lastStopped(list, ['t1'])?.id, 'b');
  assert.equal(lastStopped([...list, person('d', 4, { status: 'ongoing', tableId: 't1', startedAt: 50, endedAt: null })], ['t1']), undefined);
});

test('arrivée annulée : seulement avant le passage et sans note, avec une trace', () => {
  const p = person('a', 1, { status: 'arrived', arrivedAt: 3, startedAt: null, endedAt: null });
  assert.equal(canUnarrive(p, []), true);
  assert.equal(canUnarrive(p, [{ participantId: 'b' }]), true);
  assert.equal(canUnarrive(p, [{ participantId: 'a' }]), false);
  assert.equal(canUnarrive({ ...p, status: 'ongoing', startedAt: 4 }, []), false);
  assert.equal(canUnarrive({ ...p, status: 'registered' }, []), false);
  const once = { ...p, ...unarrivePatch(p, 10, '3') };
  assert.deepEqual([once.status, once.arrivedAt, once.tableId], ['registered', null, 't1']);
  assert.deepEqual(unarrivePatch(once, 20, '4').arrivalUndos, [{ at: 10, device: '3' }, { at: 20, device: '4' }]);
});
