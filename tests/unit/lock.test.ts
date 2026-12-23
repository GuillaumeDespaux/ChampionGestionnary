import assert from 'node:assert/strict';
import { test } from 'node:test';

import { canScore, changeLines, isLocked, reopenPatch, scoreChange } from '../../src/lib/lock';
import type { Contest, JuryRole, Score } from '../../src/lib/types';

const contest = (x: Partial<Contest>) => x as Contest;
const score = (values: Record<string, number>, submittedAt: number) =>
  ({ id: 'p_t_s', participantId: 'p', tableId: 't', seatId: 's', roleId: 'r', judgeId: 'j', judgeName: 'Ana', values, points: 0, submittedAt }) as Score;

test('verrou : terminé et publié, sauf les notes rouvertes', () => {
  assert.equal(isLocked(contest({ status: 'finished', resultsPublished: false })), false);
  assert.equal(isLocked(contest({ status: 'live', resultsPublished: true })), false);
  const locked = contest({ status: 'finished', resultsPublished: true });
  assert.equal(canScore(locked, 'a'), false);
  const open = { ...locked, ...reopenPatch(locked, 'a', true) };
  assert.deepEqual([canScore(open, 'a'), canScore(open, 'b')], [true, false]);
  assert.equal(canScore({ ...open, ...reopenPatch(open, 'a', false) }, 'a'), false);
});

test('historique : seulement les vraies corrections, ancienne et nouvelle valeur', () => {
  assert.equal(scoreChange(undefined, score({ a: 1 }, 1), 'judge'), null);
  assert.equal(scoreChange(score({ a: 1, b: 2 }, 1), score({ b: 2, a: 1 }, 2), 'judge'), null);
  const x = scoreChange(score({ a: 60, b: 0, c: 5 }, 1), score({ a: 80, b: 100, c: 5 }, 2), 'organizer')!;
  assert.deepEqual([x.at, x.by, x.judgeName], [2, 'organizer', 'Ana']);
  const role = { criteria: [{ id: 'a', name: 'Goût' }, { id: 'b', name: 'Toque', kind: 'bool' }] } as JuryRole;
  assert.deepEqual(changeLines(role, x), ['Goût : 60 → 80', 'Toque : Non → Oui']);
});
