import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { parseQuantities } from '../../src/lib/fields';
import { gridIssues } from '../../src/lib/grid';
import { stepsOf } from '../../src/lib/phases';
import { buildContest, resizeTables } from '../../src/lib/newContest';
import { allTimers } from '../../src/lib/timers';
import type { Contest } from '../../src/lib/types';

test('nouveau concours : neutre, sans grille, sans champ et sans chrono en plus', () => {
  const c = { ...buildContest('Trophée', 'Mécanique', 7), id: 'c', createdAt: 0 } as Contest;
  assert.deepEqual([c.roles, c.seats, c.participantFields, c.tastingTables], [[], [], [], undefined]);
  assert.deepEqual(stepsOf(c).map((s) => [s.name, !!s.clock]), [['Passage', true]]);
  assert.deepEqual(allTimers(c), []);
  assert.deepEqual(c.flow, { clock: 0, last: 0, roles: {}, manual: {}, timers: {} });
  assert.equal(c.tables.length, 7);
  assert.equal(new Set(c.tables.map((t) => t.id)).size, 7);
  assert.equal(c.tables[6].name, 'Table 7');
  assert.deepEqual(gridIssues(c).blocking, ['Ajoute au moins un type de jury.'], 'impossible à lancer sans grille');
});

test('nombre de tables : les noms choisis restent', () => {
  const two = resizeTables([], 2).map((t, i) => ({ ...t, name: ['Pont A', 'Pont B'][i] }));
  assert.deepEqual(resizeTables(two, 4).map((t) => t.name), ['Pont A', 'Pont B', 'Table 3', 'Table 4']);
  assert.deepEqual(resizeTables(two, 1), [two[0]]);
  assert.deepEqual(resizeTables([two[0]], 2, two), two, 'un « − » de trop puis « + » reprend la même table');
  assert.equal(resizeTables([{ id: 'x', name: 'Table 2', judges: {} }], 2)[1].name, 'Table 3', 'jamais deux fois le même nom');
});

test('quantités : aussi en longueur', () => {
  assert.deepEqual(parseQuantities('Tuyau 2 m; Vis 12 pièces', 'pièces'), { names: ['Tuyau', 'Vis'], quantities: { tuyau: '2 m', vis: '12' } });
});

test("aucun mot de cuisine dans les textes de l'app", () => {
  const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f));
  const found = files.filter((f) => /pizza|cuisin|cuisson|ingr[ée]dient|d[ée]gustation|fabrication|mozzarella|tomate/i.test(readFileSync(join('src', f), 'utf8')));
  assert.deepEqual(found, []);
});
