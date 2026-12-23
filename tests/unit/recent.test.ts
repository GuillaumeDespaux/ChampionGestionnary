import assert from 'node:assert/strict';
import { test } from 'node:test';

import { recentLine, recentScores } from '../../src/lib/recent';
import type { Criterion, Score } from '../../src/lib/types';

const gout: Criterion = { id: 'g', group: '', name: 'Goût', max: 30 };
const bord: Criterion = { id: 'b', group: '', name: 'Bord', max: 5, kind: 'bool' };
const s = (n: number, g: number, b?: number, roleId = 'pizza') =>
  ({ id: `p${n}`, participantId: `p${n}`, roleId, submittedAt: n, points: 0, values: { g, ...(b !== undefined && { b }) } }) as unknown as Score;
const all = [s(3, 70, 0), s(1, 50, 100), s(7, 90, 100), s(2, 60), s(5, 80, 100), s(6, 85, 0), s(4, 75, 100), s(9, 10, 0, 'cuisine')];
const ids = (l: Score[]) => l.map((x) => x.id).join();

test('dernières notes : 5 par défaut, la plus récente d’abord, le même type de jury seulement', () => {
  assert.equal(ids(recentScores({}, all, 'pizza')), 'p7,p6,p5,p4,p3');
});
test('dernières notes : le nombre est choisi par l’organisateur, 0 les cache', () => {
  assert.equal(ids(recentScores({ recentMarks: 2 }, all, 'pizza')), 'p7,p6');
  assert.equal(recentScores({ recentMarks: 50 }, all, 'pizza').length, 7);
  assert.equal(recentScores({ recentMarks: 0 }, all, 'pizza').length, 0);
});
test('dernières notes : celle du candidat affiché n’entre pas dans la moyenne', () => {
  assert.equal(ids(recentScores({ recentMarks: 3 }, all, 'pizza', 'p7')), 'p6,p5,p4');
});
test('moyenne sur 100 par critère, Oui / Non compté, critère sans note ignoré', () => {
  const r = recentScores({ recentMarks: 7 }, all, 'pizza');
  assert.equal(recentLine(gout, r), 'Ta moyenne 73 · 90, 85, 80, 75, 70, 60, 50');
  assert.equal(recentLine(bord, r), 'Tu as mis Oui 4 fois sur 6');
  assert.equal(recentLine({ ...gout, id: 'neuf' }, r), null);
  assert.equal(recentLine(gout, []), null);
});
