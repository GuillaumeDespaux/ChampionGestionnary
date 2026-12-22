import assert from 'node:assert/strict';
import { test } from 'node:test';

import { compareVersions } from '../../src/lib/compareVersions';
import { parseCell } from '../../src/lib/fields';
import { PRESETS, buildContest } from '../../src/lib/presets';
import { computeResult, fmt, maxTotal, pointsFor, ranking, toPoints } from '../../src/lib/scoring';
import type { Contest, Criterion, Participant, ParticipantField, Score } from '../../src/lib/types';

const crit = (id: string, max: number, kind?: 'bool') => ({ id, group: 'G', name: id, max, ...(kind ? { kind } : {}) }) as Criterion;
const contest = {
  id: 'c',
  roles: [
    { id: 'fab', name: 'Fab', criteria: [crit('rondeur', 30), crit('veste', 6, 'bool')] },
    { id: 'cui', name: 'Cuisine', criteria: [crit('gout', 40)] },
  ],
  seats: [
    { id: 's1', roleId: 'fab' },
    { id: 's2', roleId: 'cui' },
    { id: 's3', roleId: 'cui' },
  ],
  tables: [{ id: 't1', name: 'Table 1', judges: {} }],
} as unknown as Contest;
const person = (id: string, status = 'done') => ({ id, bib: 1, name: id, tableId: 't1', status }) as Participant;
const score = (p: string, seat: string, roleId: string, points: number, tableId = 't1') =>
  ({ id: `${p}_${tableId}_${seat}`, participantId: p, tableId, seatId: seat, roleId, judgeName: seat, values: {}, points, submittedAt: 1 }) as Score;

test('points : 80 % de Rondeur sur 30 = 24, Oui = tous les points, Non = 0', () => {
  assert.equal(toPoints(crit('rondeur', 30), 80), 24);
  assert.equal(toPoints(crit('veste', 6, 'bool'), 100), 6);
  assert.equal(toPoints(crit('veste', 6, 'bool'), 0), 0);
  assert.equal(toPoints(crit('veste', 6), undefined), 0);
  assert.equal(pointsFor(contest.roles[0], { rondeur: 80, veste: 100 }), 30);
});

test('grille Pizza : 1000 points au total', () => {
  assert.ok('pizza' in PRESETS);
  assert.equal(maxTotal({ ...buildContest('X', '', 'pizza', 1), id: 'x' } as Contest), 1000);
});

test('deux juges du même type : moyenne, puis somme des types', () => {
  const r = computeResult(contest, person('a'), [score('a', 's1', 'fab', 30), score('a', 's2', 'cui', 20), score('a', 's3', 'cui', 31)]);
  assert.equal(r.total, 55.5);
  assert.deepEqual(r.perRole.map((x) => x.average), [30, 25.5]);
  assert.equal(r.complete, true);
});

test('un juge manquant : total provisoire, marqué incomplet', () => {
  const r = computeResult(contest, person('a'), [score('a', 's2', 'cui', 20)]);
  assert.deepEqual([r.total, r.received, r.expected, r.complete], [20, 1, 3, false]);
  assert.equal(r.perRole[0].average, null);
});

test('aucune note : pas de total ; note d’une autre table : pas comptée', () => {
  assert.equal(computeResult(contest, person('a'), []).total, null);
  assert.equal(computeResult(contest, person('a'), [score('a', 's1', 'fab', 30, 't2')]).total, null);
});

test('classement : décroissant, ex-aequo au même rang, le suivant saute une place', () => {
  const people = ['a', 'b', 'c', 'd'].map((x) => person(x));
  const rows = ranking(contest, people, [score('a', 's1', 'fab', 10), score('b', 's1', 'fab', 30), score('c', 's1', 'fab', 30), score('d', 's1', 'fab', 20)]);
  assert.deepEqual(rows.map((r) => [r.participant.id, r.rank]), [['b', 1], ['c', 1], ['d', 3], ['a', 4]]);
});

test('classement : forfait et candidats sans note absents, filtre appliqué', () => {
  const people = [person('a'), person('b', 'withdrawn'), person('c'), person('d')];
  const scores = [score('a', 's1', 'fab', 10), score('b', 's1', 'fab', 36), score('d', 's1', 'fab', 20)];
  assert.deepEqual(ranking(contest, people, scores).map((r) => r.participant.id), ['d', 'a']);
  assert.deepEqual(ranking(contest, people, scores, (p) => p.id === 'a').map((r) => r.rank), [1]);
});

test('affichage des points : au plus 2 décimales, sans zéros inutiles', () => {
  assert.deepEqual([fmt(24), fmt(25.5), fmt(33.333), fmt(null), fmt(100)], ['24', '25.5', '33.33', '–', '100']);
});

test('import : oui, x, 1 et yes allument une icône, le reste non', () => {
  const f = { id: 'i', name: 'Interview', kind: 'icon' } as ParticipantField;
  assert.deepEqual(['oui', 'X', '1', 'yes', 'TRUE'].map((v) => parseCell(f, v)), Array(5).fill('Oui'));
  assert.deepEqual(['non', '0', '', 'false'].map((v) => parseCell(f, v)), Array(4).fill(''));
});

test('versions', () => {
  assert.ok(compareVersions('1.9.0', '1.10.0') < 0);
  assert.equal(compareVersions('1.1', '1.1.0'), 0);
  assert.ok(compareVersions(undefined, '0.0.1') < 0);
  assert.ok(compareVersions('2.0.0', '1.99.99') > 0);
});
