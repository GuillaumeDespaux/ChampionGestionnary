import assert from 'node:assert/strict';
import { test } from 'node:test';

import { penaltiesFor, penaltiesOf, penaltyRights } from '../../src/lib/passage';
import type { Contest, Participant, Penalty } from '../../src/lib/types';

const contest = {
  id: 'c',
  roles: [{ id: 'r', name: 'Jury', criteria: [] }],
  seats: [{ id: 's1', roleId: 'r' }],
  tables: [{ id: 't1', name: 'T1', judges: {} }],
  penaltyTypes: [{ id: 'retard', name: 'Retard', points: 10 }],
  penaltyRights: { retard: { seats: ['s1', 'parti'], points: 3 }, dq: { seats: ['parti'], points: 0 }, ancien: { seats: ['s1'], points: 5 } },
} as unknown as Contest;

test('droits de pénalité : sièges et types supprimés retirés, points à jour', () => {
  const saved = penaltyRights(contest);
  assert.deepEqual(saved, { retard: { seats: ['s1'], points: 10 } });
  assert.deepEqual(penaltiesFor({ ...contest, penaltyRights: saved }, 's1').map((x) => x.id), ['retard']);
  assert.deepEqual(penaltiesFor({ ...contest, penaltyRights: undefined }, 's1'), []);
});

test('pénalité donnée par un juge : comptée, avec son nom dans le motif', () => {
  const p = { id: 'a', status: 'done', startedAt: 1, endedAt: 2 } as Participant;
  const x: Penalty = { id: 'k', participantId: 'a', kind: 'points', name: 'Retard', points: 10, reason: 'Absent', at: 0, judgeId: 'j', judgeName: 'Claire MOREAU' };
  const r = penaltiesOf(contest, p, [x]);
  assert.equal(r.points, 10);
  assert.match(r.lines[0].reason, /^Absent, par Claire MOREAU à \d\d:\d\d$/);
});
