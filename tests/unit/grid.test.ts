import assert from 'node:assert/strict';
import { test } from 'node:test';

import { addNode, buildRoles, gridIssues, loadGrid, removeNode, roleTree, shares, toPercentMode, toPointsMode, weightGap, type Grid } from '../../src/lib/grid';
import { PIZZA_ROLES } from '../../src/lib/presets';
import { computeResult, maxTotal, pointsFor, ranking, roleMax } from '../../src/lib/scoring';
import type { Contest, GridNode, Participant, Score } from '../../src/lib/types';

const leaf = (id: string, weight: number, kind: 'percent' | 'bool' = 'percent'): GridNode => ({ id, name: id, weight, kind });
/** L'exemple donné : concours 100 % → Juge Pizza 45 % → Cuisson 20 % → dessus, dessous et tenue se partagent 100 %. */
const example: Grid = {
  weighting: 'percent',
  totalPoints: 100,
  roles: [
    {
      id: 'pizza',
      name: 'Juge Pizza',
      weight: 45,
      criteria: [],
      tree: [
        { id: 'cuisson', name: 'Cuisson', weight: 20, children: [leaf('dessus', 40), leaf('dessous', 40), leaf('tenue', 20)] },
        leaf('gout', 80),
      ],
    },
    { id: 'fab', name: 'Juge Fab', weight: 55, criteria: [], tree: [leaf('veste', 100, 'bool')] },
  ],
};
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≠ ${b}`);
const contest = (g: Grid) =>
  ({
    ...g,
    id: 'c',
    roles: buildRoles(g),
    seats: [
      { id: 's1', roleId: 'pizza' },
      { id: 's2', roleId: 'pizza' },
      { id: 's3', roleId: 'fab' },
    ],
    tables: [{ id: 't1', name: 'T', judges: {} }],
  }) as unknown as Contest;
const person = (id: string) => ({ id, bib: 1, name: id, tableId: 't1', status: 'done' }) as Participant;
const score = (p: string, seatId: string, roleId: string, values: Record<string, number>, points = 0) =>
  ({ id: p + seatId, participantId: p, tableId: 't1', seatId, roleId, values, points, judgeName: '', submittedAt: 1 }) as Score;

test('pourcentages : Pizza 45 % × Cuisson 20 % = 9 % du concours, partagés entre les sous-critères', () => {
  const [pizza, fab] = buildRoles(example);
  assert.deepEqual(pizza.criteria.map((c) => [c.id, c.group, c.max]), [
    ['dessus', 'Cuisson', 3.6],
    ['dessous', 'Cuisson', 3.6],
    ['tenue', 'Cuisson', 1.8],
    ['gout', '', 36],
  ]);
  near(roleMax(pizza), 45);
  near(roleMax(fab), 55);
  assert.equal(fab.criteria[0].kind, 'bool');
  near(maxTotal(contest(example)), 100);
  near(maxTotal(contest({ ...example, totalPoints: 1000 })), 1000);
});

test('pourcentages : moyenne des juges du même type, puis somme des types', () => {
  const all = { dessus: 100, dessous: 50, tenue: 0, gout: 50 };
  const r = computeResult(contest(example), person('a'), [
    score('a', 's1', 'pizza', all),
    score('a', 's2', 'pizza', { dessus: 100, dessous: 100, tenue: 100, gout: 100 }),
    score('a', 's3', 'fab', { veste: 100 }),
  ]);
  // Juge 1 : 3,6 + 1,8 + 0 + 18 = 23,4 ; juge 2 : 45 ; moyenne 34,2 ; Fab 55.
  assert.equal(r.total, 89.2);
});

test('trois parts égales : 33,33 accepté, le total reste 100, ex-aequo conservé', () => {
  assert.deepEqual(shares([1, 1, 1]), [33.34, 33.33, 33.33]);
  assert.equal(weightGap([{ weight: 33.33 }, { weight: 33.33 }, { weight: 33.33 }]), null);
  const g: Grid = { weighting: 'percent', roles: [{ id: 'pizza', name: 'P', weight: 100, criteria: [], tree: ['a', 'b', 'c'].map((x) => leaf(x, 33.33)) }] };
  const c = contest(g);
  near(maxTotal(c), 100);
  const rows = ranking(c, [person('x'), person('y')], [
    score('x', 's1', 'pizza', { a: 10, b: 20, c: 70 }),
    score('y', 's1', 'pizza', { a: 70, b: 10, c: 20 }),
  ]);
  assert.deepEqual(rows.map((r) => r.rank), [1, 1]);
});

test('ancien concours : les catégories deviennent des titres, points et ordre inchangés', () => {
  const tree = roleTree(PIZZA_ROLES[1]);
  assert.deepEqual(tree.map((n) => [n.name, n.children?.length]), [['Présentation', 2], ['Cuisson', 4], ['Technicité', 1], ['Goût', 2]]);
  const rebuilt = buildRoles({ roles: PIZZA_ROLES });
  assert.deepEqual(rebuilt.map((r) => r.criteria), PIZZA_ROLES.map((r) => r.criteria));
});

test('grille Pizza en pourcentages et retour : 25 / 45 / 30 %, mêmes points', () => {
  const p = toPercentMode<Grid>({ roles: PIZZA_ROLES });
  assert.deepEqual(p.roles.map((r) => r.weight), [25, 45, 30]);
  assert.equal(p.totalPoints, 1000);
  assert.deepEqual(gridIssues(p), { blocking: [], weights: [] });
  near(roleMax(buildRoles(p)[1]), 450);
  const back = buildRoles(toPointsMode({ ...p, roles: buildRoles(p) }));
  back.forEach((r, i) => r.criteria.forEach((c, k) => assert.ok(Math.abs(c.max - PIZZA_ROLES[i].criteria[k].max) < 0.1)));
  assert.deepEqual(buildRoles(toPointsMode(p)).map((r) => r.criteria), PIZZA_ROLES.map((r) => r.criteria));
});

test('somme différente de 100 : écart signalé', () => {
  assert.equal(weightGap([{ weight: 45 }, { weight: 45 }]), 'il manque 10 %');
  assert.equal(weightGap([{ weight: 60 }, { weight: 45.5 }]), '5,5 % en trop');
  const bad: Grid = { ...example, roles: [{ ...example.roles[0], weight: 40 }, example.roles[1]] };
  assert.deepEqual(gridIssues(bad), { blocking: [], weights: ['Types de jury : il manque 5 %.'] });
  assert.deepEqual(gridIssues(example), { blocking: [], weights: [] });
});

test('une catégorie sans sous-critère est notée ; avec un sous-critère elle devient un titre', () => {
  const t0: GridNode[] = [{ id: 'cuisson', name: 'Cuisson', max: 60, kind: 'percent' }];
  const crit = (tree: GridNode[]) => buildRoles({ roles: [{ id: 'r', name: 'R', criteria: [], tree }] })[0].criteria.map((c) => [c.id, c.group, c.max]);
  assert.deepEqual(crit(t0), [['cuisson', '', 60]]);
  const t1 = addNode(t0, 'cuisson', { id: 'dessus', name: 'Dessus', max: 60 });
  assert.deepEqual(crit(t1), [['dessus', 'Cuisson', 60]]);
  const t2 = addNode(t1, 'dessus', { id: 'bord', name: 'Bord', max: 60 });
  assert.deepEqual(crit(t2), [['bord', 'Cuisson › Dessus', 60]]);
  assert.deepEqual(crit(removeNode(t1, 'dessus')), [['cuisson', '', 60]]);
});

test('ancienne app qui a changé la liste à plat : elle fait foi au chargement', () => {
  const roles = buildRoles(example);
  const saved: Grid = { ...example, roles };
  assert.equal(loadGrid(saved), saved);
  const edited = loadGrid<Grid>({ ...saved, roles: [{ ...roles[0], criteria: roles[0].criteria.slice(0, 3) }, roles[1]] });
  assert.deepEqual(roleTree(edited.roles[0]).map((n) => n.name), ['Cuisson']);
  assert.deepEqual(gridIssues(edited).weights, []);
});

test('poids changé après une note : recalcul ; critère ajouté après : points d’origine', () => {
  const values = { dessus: 100, dessous: 100, tenue: 100, gout: 100 };
  near(pointsFor(buildRoles(example)[0], values), 45);
  const s = [score('a', 's1', 'pizza', values, 12)];
  const heavier: Grid = { ...example, roles: [{ ...example.roles[0], weight: 50 }, { ...example.roles[1], weight: 50 }] };
  assert.equal(computeResult(contest(heavier), person('a'), s).total, 50);
  const more: Grid = { ...example, roles: [{ ...example.roles[0], tree: addNode(example.roles[0].tree!, null, leaf('new', 10)) }, example.roles[1]] };
  assert.equal(computeResult(contest(more), person('a'), s).total, 12);
});
