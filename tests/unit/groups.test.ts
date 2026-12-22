import assert from 'node:assert/strict';
import { test } from 'node:test';

import { groupJudges } from '../../src/lib/judges';
import type { Contest, JudgePerson } from '../../src/lib/types';

const j = (id: string, lastName: string, ...roleIds: string[]): JudgePerson => ({ id, lastName, firstName: '', roleIds });
const judges = [j('a', 'Zola', 'fab'), j('b', 'Blanc', 'fab'), j('c', 'Émile', 'fab', 'hyg'), j('d', 'Adam', 'fab', 'piz'), j('e', 'Roux', 'hyg'), j('f', 'Seul')];
const contest = {
  id: 'c',
  roles: [{ id: 'fab', name: 'J Fab' }, { id: 'piz', name: 'J Pizza' }, { id: 'hyg', name: 'J Hygiène' }],
  seats: [{ id: 's1', roleId: 'fab' }],
  roaming: [{ id: 'r1', roleId: 'hyg', tableIds: [] }],
  tables: [{ id: 't1', name: 'Table 1', judges: {} }],
  judges,
  placements: { 't1|s1': 'a', 't1|r1': 'c' },
} as unknown as Contest;
const names = (l: JudgePerson[]) => l.map((x) => x.lastName);

test('juges par type : placés puis réserve, par nom, chacun une seule fois', () => {
  const [fab, piz, hyg, none] = groupJudges(contest, judges);
  assert.deepEqual([names(fab.placed.map((x) => x.judge)), names(fab.reserve)], [['Zola'], ['Adam', 'Blanc']]);
  // Il peut aussi tenir ce type, mais reste compté dans le premier.
  assert.deepEqual([piz.placed.length, names(piz.reserve), names(piz.also)], [0, [], ['Adam']]);
  // Itinérant : rangé au type de son siège, pas à sa première spécialité.
  assert.deepEqual([names(hyg.placed.map((x) => x.judge)), hyg.placed[0].seat.roaming, names(hyg.reserve)], [['Émile'], true, ['Roux']]);
  assert.deepEqual([none.name, names(none.reserve)], ['Sans type', ['Seul']]);
});

test('juges par type : « Sans type » seulement s’il y en a', () => {
  assert.deepEqual(groupJudges(contest, judges.slice(0, 5)).map((g) => g.name), ['J Fab', 'J Pizza', 'J Hygiène']);
});
