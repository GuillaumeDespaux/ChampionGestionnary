import assert from 'node:assert/strict';
import { test } from 'node:test';

import { resultSheets } from '../../src/lib/exportResults';
import { allSeats, cleanPlacements, planMoves, roamingProgress, unscored } from '../../src/lib/judges';
import { canUnarrive, missingSeats, nextUp, prepMissing, prepPatch, stageLabel, stageOf, startPatch, stepPatch, endPatch, toAdvance, toAutoEnd } from '../../src/lib/passage';
import { canMark, countsFor, currentStep, flowOf, follows, markTable, nextStep, placeOf, PREP, settle, stepsOf, withClock } from '../../src/lib/phases';
import { buildContest } from '../../src/lib/presets';
import { makeDeletion, makeReset } from '../../src/lib/reset';
import { computeResult, hasMarks, strayMarks } from '../../src/lib/scoring';
import { givesTables, seatPatch, tasteFixed, toSeat } from '../../src/lib/tables';
import type { Contest, Participant, Penalty, Score, Step } from '../../src/lib/types';

const crit = (id: string) => [{ id, group: '', name: id, max: 10 }];
const STEPS: Step[] = [
  { id: '1', name: 'Préparation', roleIds: ['prepa'] },
  { id: '2', name: 'Fabrication', clock: true, roleIds: ['fab'] },
  { id: '3', name: 'Dégustation', apart: true, roleIds: ['pizza', 'cuisine'] },
];
/** 2 fours avec un J Fab chacun, un juge Préparation, et des tables de dégustation avec Pizza et Cuisine. */
const make = (over: Partial<Contest> = {}) =>
  ({
    id: 'c',
    name: 'C',
    roles: ['prepa', 'fab', 'pizza', 'cuisine'].map((id) => ({ id, name: id, criteria: crit(id) })),
    steps: STEPS,
    seats: [{ id: 'f', roleId: 'fab' }, { id: 'p', roleId: 'pizza' }, { id: 'q', roleId: 'cuisine' }],
    roaming: [{ id: 'r', roleId: 'prepa', tableIds: ['t2'] }],
    tables: ['t1', 't2'].map((id) => ({ id, name: id, judges: {} })),
    tastingTables: ['d1', 'd2'].map((id) => ({ id, name: id, judges: {} })),
    judges: [{ id: 'A', firstName: '', lastName: 'A', roleIds: ['prepa'] }],
    participantFields: [],
    placements: {},
    ...over,
  }) as unknown as Contest;
const c = make();
const person = (extra: Partial<Participant> = {}) =>
  ({ id: 'x', bib: 1, name: 'X', club: '', category: '', status: 'arrived', tableId: null, startedAt: null, endedAt: null, ...extra }) as Participant;
const mark = (tableId: string, seatId: string, roleId: string, points = 5) =>
  ({ id: `x_${tableId}_${seatId}`, participantId: 'x', tableId, seatId, roleId, judgeName: 'J', values: { [roleId]: points * 10 }, points, submittedAt: 1 }) as Score;
const seat = (id: string, k = c) => allSeats(k).find((s) => s.seatId === id)!;

test('parcours : du comptoir à la dernière note, étape par étape', () => {
  let p = person({ status: 'registered' });
  const marks: Score[] = [];
  const is = (stage: string) => assert.equal(stageOf(c, marks, p), stage);
  is('registered');
  p = { ...p, status: 'arrived' };
  is('arrived');
  assert.deepEqual(nextUp(c, [{ ...p, tableId: 't1' }], ['t1']), [], 'pas de chrono avant la préparation');
  assert.equal(canUnarrive(p, marks), true);
  p = { ...p, ...prepPatch(true, 5, 'r') };
  is('prep');
  assert.equal(canUnarrive(p, marks), false);
  assert.deepEqual(toSeat(c, [p]).length, 1);
  assert.equal(prepMissing(c, marks, p), true);
  marks.push(mark(PREP, 'r', 'prepa'));
  assert.equal(prepMissing(c, marks, p), false);
  p = { ...p, ...seatPatch({ tableId: 't1', tasteId: 'd2' }, seat('r')) };
  assert.equal(p.tableBy, 'prep|r');
  assert.deepEqual(toSeat(c, [p]), []);
  assert.equal(nextUp(c, [p], ['t1']).length, 1);
  assert.equal(nextUp(c, [p], ['t2']).length, 0);
  p = { ...p, ...startPatch('t1', 10) };
  is('ongoing');
  marks.push(mark('t1', 'f', 'fab'));
  assert.deepEqual(toAutoEnd(c, marks, [p]), [], 'la note du four ne termine pas le passage');
  p = { ...p, ...endPatch(20) };
  is('tasting');
  assert.deepEqual(missingSeats(c, marks, p).map((s) => s.key), ['d2|p', 'd2|q']);
  marks.push(mark('d2', 'p', 'pizza'));
  is('tasting');
  marks.push(mark('d2', 'q', 'cuisine'));
  is('done');
  const r = computeResult(c, p, marks);
  assert.deepEqual([r.total, r.received, r.expected, r.complete], [20, 4, 4, true]);
  assert.deepEqual(strayMarks(c, p, marks), []);
});

test('parcours : chacun note à son moment, pas avant', () => {
  const at = (p: Participant) => [0, 1, 2].map((x) => canMark(c, x, p));
  assert.deepEqual(at(person()), [false, false, false]);
  assert.deepEqual(at(person({ prepAt: 1 })), [true, false, false]);
  assert.deepEqual(at(person({ status: 'ongoing' })), [true, true, false]);
  assert.deepEqual(at(person({ status: 'done' })), [true, true, true]);
  assert.deepEqual(at(person({ status: 'withdrawn' })), [false, false, false]);
});

test('sièges : le four a son juge, la dégustation a les siens, la préparation suit tout le monde', () => {
  assert.deepEqual(allSeats(c).map((s) => s.key), ['t1|f', 't2|f', 'd1|p', 'd1|q', 'd2|p', 'd2|q', 'itinerant|r']);
  assert.deepEqual(seat('r').tableIds, ['t1', 't2']);
  const placed = { ...c, ...planMoves(c, [{ seat: seat('r'), to: c.judges![0] }], '').patch };
  assert.deepEqual(placed.placements, { 'prep|r': 'A', 't1|r': 'A', 't2|r': 'A' });
  assert.deepEqual(cleanPlacements(placed), placed.placements);
  assert.equal(follows(c, seat('r'), person()), true);
  const p = person({ status: 'done', tableId: 't1', tasteId: 'd2' });
  const pizza = allSeats(c).filter((s) => s.seatId === 'p');
  assert.deepEqual(pizza.map((s) => unscored(c, [p], [], s).length), [0, 1]);
  assert.equal(roamingProgress(c, [p], [mark(PREP, 'r', 'prepa')])[0].done, 1);
});

test('sans table à part, chaque four a sa table : four 1, table 1', () => {
  const same = make({ tastingTables: [] });
  assert.deepEqual(allSeats(same).filter((s) => s.tableId === 't1').map((s) => s.seatId), ['f', 'p', 'q']);
  const p = person({ status: 'done', tableId: 't1', tasteId: 'd2' });
  assert.equal(placeOf(same, true, p), 't1');
  assert.equal(markTable(same, { phase: 'tasting', apart: true }, p), 't1');
  assert.equal(stageOf(same, [mark(PREP, 'r', 'prepa'), mark('t1', 'f', 'fab'), mark('t1', 'p', 'pizza')], p), 'tasting');
});

test('une seule table de dégustation : rien à choisir, et les notes comptent', () => {
  const one = make({ tables: c.tables.slice(0, 1), tastingTables: c.tastingTables!.slice(0, 1) });
  const p = person({ prepAt: 1, status: 'done', tableId: 't1' });
  assert.equal(givesTables(one), false);
  assert.equal(placeOf(one, true, p), 'd1');
  assert.equal(countsFor(one, mark('d1', 'p', 'pizza'), p), true);
  assert.deepEqual(toSeat(one, [p]), []);
});

test('table de dégustation : modifiable jusqu’à la première note de dégustation', () => {
  const p = person({ status: 'ongoing', tableId: 't1', tasteId: 'd1' });
  assert.equal(tasteFixed(p, [mark('t1', 'f', 'fab'), mark(PREP, 'r', 'prepa')]), null);
  assert.match(tasteFixed(p, [mark('d1', 'p', 'pizza')])!, /déjà noté/);
  assert.equal(hasMarks(p, [mark(PREP, 'r', 'prepa')]), false, 'une note de préparation ne bloque pas le changement de four');
  // Pas encore choisie : à placer, même en piste ou à l'arrêt, et jamais « terminé ».
  const lost = person({ status: 'done', tableId: 't1' });
  assert.equal(toSeat(c, [lost]).length, 1);
  assert.equal(stageOf(c, [mark(PREP, 'r', 'prepa'), mark('t1', 'f', 'fab')], lost), 'tasting');
});

test('anciens concours : rien ne change', () => {
  const old = make({ steps: undefined, tastingTables: undefined });
  const p = person({ status: 'ongoing', tableId: 't1' });
  assert.equal(stageOf(old, [], { ...p, status: 'done' }), 'done');
  assert.equal(canMark(old, 0, p), true);
  assert.deepEqual(stepsOf(old).map((s) => [s.clock, s.roleIds.length]), [[true, 4]]);
  assert.deepEqual(settle(old).seats, old.seats);
  assert.deepEqual(toAdvance(old, [], [p, { ...p, status: 'done' }]), []);
});

test('nouveau concours pizza : dégustation à part ; grille simple : inchangée', () => {
  const pizza = { ...buildContest('n', 'd', 'pizza', 3), id: 'n', createdAt: 0 };
  assert.equal(allSeats(pizza).length, 3 + 3);
  assert.deepEqual(pizza.steps!.map((s) => s.name), ['Préparation', 'Fabrication', 'Dégustation']);
  assert.deepEqual(stepsOf(pizza).map((s) => s.name), ['Fabrication', 'Dégustation'], 'une étape sans jury est sautée');
  assert.equal(buildContest('n', 'd', 'simple', 2).tastingTables, undefined);
});

test('export : la note de préparation est nommée et comptée', () => {
  const p = person({ status: 'done', tableId: 't1', tasteId: 'd1' });
  const cells = JSON.stringify(resultSheets(c, [p], [mark(PREP, 'r', 'prepa'), mark('d1', 'p', 'pizza')]));
  assert.match(cells, /Préparation/);
  assert.match(cells, /d1/);
  assert.doesNotMatch(cells, /hors classement/i);
});

test('suppression : tout part avec le participant et reste dans l’historique', () => {
  const p = person({ status: 'done', startedAt: 1, endedAt: 2, tableId: 't1' });
  const pen = [{ id: 'k', participantId: 'x', kind: 'points' }, { id: 'w', participantId: 'x', kind: 'timeWaived' }, { id: 'o', participantId: 'autre', kind: 'points' }] as Penalty[];
  const d = makeDeletion(p, [mark('t1', 'f', 'fab')], pen, { uid: 'u', device: '1', reason: 'Doublon', at: 9 });
  assert.deepEqual(d.deleted, { bib: 1, name: 'X' });
  assert.deepEqual([d.marks.length, d.penalties.map((x) => x.id), d.clock], [1, ['k', 'w'], { startedAt: 1, endedAt: 2 }]);
});

/** Parcours choisi : Hygiène, puis Préparation, le chrono, Pizza, puis Cuisine à la table du passage. */
const ordered = (over: Partial<Step>[] = []) =>
  make({
    roles: ['hyg', 'prepa', 'fab', 'pizza', 'cuisine'].map((id) => ({ id, name: id, criteria: crit(id) })) as Contest['roles'],
    steps: [
      { id: '0', name: 'Hygiène', roleIds: ['hyg'] },
      { id: '1', name: 'Préparation', roleIds: ['prepa'] },
      { id: '2', name: 'Fabrication', clock: true, roleIds: ['fab'] },
      { id: '3', name: 'Pizza', apart: true, roleIds: ['pizza'] },
      { id: '4', name: 'Cuisine', roleIds: ['cuisine'] },
    ].map((s, i) => ({ ...s, ...over[i] })),
    roaming: [{ id: 'h', roleId: 'hyg', tableIds: [] }, { id: 'r', roleId: 'prepa', tableIds: [] }],
  });

test('ordre choisi : chaque étape attend la précédente, avant et après le chrono', () => {
  const k = ordered();
  let p = person({ prepAt: 1, tableId: 't1', tasteId: 'd2' });
  const marks: Score[] = [];
  const open = () => [0, 1, 2, 3, 4].filter((i) => canMark(k, i, p));
  const go = () => {
    const ready = toAdvance(k, marks, [p]);
    if (ready.length) p = { ...p, ...stepPatch(k, p) };
    return ready.length;
  };
  assert.deepEqual(open(), [0]);
  assert.equal(go(), 0);
  assert.equal(nextUp(k, [p], ['t1']).length, 0, 'pas de chrono avant la dernière étape de préparation');
  marks.push(mark(PREP, 'h', 'hyg'));
  assert.equal(go(), 1);
  assert.deepEqual([open(), stageLabel(k, marks, p)], [[0, 1], 'Préparation']);
  assert.equal(nextUp(k, [p], ['t1']).length, 1);
  marks.push(mark(PREP, 'r', 'prepa'));
  assert.equal(go(), 0, 'la suite est le chrono : il ne part pas tout seul');
  p = { ...p, ...startPatch('t1', 10) };
  assert.deepEqual(open(), [0, 1, 2]);
  marks.push(mark('t1', 'f', 'fab'));
  assert.equal(go(), 0);
  p = { ...p, ...endPatch(20) };
  assert.deepEqual([open(), stageLabel(k, marks, p)], [[0, 1, 2, 3], 'Pizza']);
  assert.equal(go(), 0);
  marks.push(mark('d2', 'p', 'pizza'));
  assert.equal(go(), 1);
  assert.deepEqual([open(), stageLabel(k, marks, p), go()], [[0, 1, 2, 3, 4], 'Cuisine', 0]);
  marks.push(mark('t1', 'q', 'cuisine'));
  assert.equal(stageLabel(k, marks, p), 'Terminé');
  assert.equal(computeResult(k, p, marks).complete, true);
  // Remise à zéro sans refaire le passage : on repart de la première étape d'après le chrono.
  const again = { ...p, ...makeReset(p, marks, [], { penalties: false, redo: false }, { uid: 'u', device: '1', reason: 'x', at: 1 }).patch };
  assert.equal(currentStep(k, again), 3);
});

test('ordre choisi : table à part pas encore donnée, ou étape à la main, rien n\u2019avance tout seul', () => {
  const p = person({ status: 'done', tableId: 't1' });
  const all = [mark(PREP, 'h', 'hyg'), mark(PREP, 'r', 'prepa'), mark('t1', 'f', 'fab')];
  assert.deepEqual(toAdvance(ordered(), all, [p]), []);
  const manual = ordered([{}, {}, {}, { manual: true, nextSeats: ['f'] }]);
  const placed = { ...p, tasteId: 'd1' };
  assert.deepEqual(toAdvance(manual, [...all, mark('d1', 'p', 'pizza')], [placed]), []);
  assert.equal(nextStep(manual, placed)!.name, 'Cuisine');
  assert.deepEqual(stepPatch(manual, placed, allSeats(manual).find((s) => s.key === 't1|f')), { step: 4, stepBy: 't1|f' });
  assert.deepEqual(flowOf(manual), { clock: 2, last: 4, roles: { hyg: 0, prepa: 1, fab: 2, pizza: 3, cuisine: 4 }, manual: { 3: ['f'] }, timers: {} });
});

test('ordre choisi : un jury placé avant le chrono quitte les tables, et les retrouve si on revient en arrière', () => {
  const k = make({ roaming: [], sharedRoleIds: [] });
  const moved = settle(k);
  assert.deepEqual(moved.roaming!.map((r) => [r.id, r.roleId]), [['avant-prepa', 'prepa']]);
  const fabFirst = { ...k, steps: [STEPS[0], { ...STEPS[1], clock: undefined }, { id: 'x', name: 'Passage', clock: true, roleIds: [] }, STEPS[2]] };
  assert.deepEqual(settle(fabFirst).seats.map((s) => s.id), ['p', 'q']);
  assert.deepEqual(settle({ ...fabFirst, steps: STEPS }).seats.map((s) => s.id), ['f', 'p', 'q']);
});

test('chrono déplacé sur une autre étape : un seul chrono, les jurys restent où ils sont', () => {
  // Ancien concours : « Passage » renommée « Préparation », puis « Fabrication » ajoutée dessous.
  const steps: Step[] = [{ id: 'a', name: 'Préparation', clock: true, roleIds: ['prepa'] }, { id: 'b', name: 'Fabrication', roleIds: ['fab'] }, STEPS[2]];
  const moved = withClock(steps, 'b');
  assert.deepEqual(moved.map((s) => [s.name, !!s.clock, s.roleIds.length]), [['Préparation', false, 1], ['Fabrication', true, 1], ['Dégustation', false, 2]]);
  assert.deepEqual(flowOf(make({ steps: moved })), { clock: 1, last: 2, roles: { prepa: 0, fab: 1, pizza: 2, cuisine: 2 }, manual: {}, timers: {} });
});
