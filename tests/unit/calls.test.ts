import assert from 'node:assert/strict';
import { test } from 'node:test';

import { callerOf, callFrom, callState, canCall, sinceText, sortCalls } from '../../src/lib/calls';
import type { Contest, OrgCall } from '../../src/lib/types';

const contest = {
  roles: [{ id: 'fab', name: 'J Fabrication', criteria: [] }],
  seats: [{ id: 's0', roleId: 'fab' }],
  tables: [{ id: 't1', name: 'Table 1', judges: { s0: 'Ancien juge' } }],
  judges: [
    { id: 'F1', firstName: 'Fanny', lastName: 'Four', roleIds: ['fab'] },
    { id: 'R1', firstName: 'Rémi', lastName: 'Réserve', roleIds: ['fab'] },
  ],
  placements: { 't1|s0': 'F1' },
} as unknown as Contest;
const call = (x: Partial<OrgCall> = {}): OrgCall => ({ uid: 'u', at: 0, role: 'reception', who: 'Accueil', place: '', device: '', message: '', takenAt: null, takenBy: '', closedAt: null, ...x });
const at = { tableId: null, seatId: null };

test('qui appelle : nom et siège du juge, rôle pour les autres', () => {
  assert.deepEqual(callerOf(contest, { role: 'judge', judgeId: 'F1', ...at }), { who: 'Fanny FOUR', place: 'Table 1 · J Fabrication' });
  assert.deepEqual(callerOf(contest, { role: 'judge', judgeId: 'R1', ...at }), { who: 'Rémi RÉSERVE', place: 'En réserve' });
  assert.deepEqual(callerOf(contest, { role: 'judge', tableId: 't1', seatId: 's0' }), { who: 'Ancien juge', place: 'Table 1 · J Fabrication' });
  assert.deepEqual(callerOf(contest, { role: 'reception', ...at }), { who: 'Accueil', place: '' });
});

test('texte de l’appel, sans répéter le rôle', () => {
  assert.equal(callFrom(call({ device: '3' })), 'Accueil · Tablette 3');
  assert.equal(callFrom(call({ role: 'judge', who: 'Fanny FOUR', place: 'Table 1' })), 'Fanny FOUR · Juge · Table 1');
});

test('ni l’organisateur ni l’affichage public n’appellent', () => {
  assert.deepEqual((['organizer', 'reception', 'judge', 'speaker', 'public'] as const).map(canCall), [false, true, true, true, false]);
});

test('état de mon appel', () => {
  assert.equal(callState(null, false), 'none');
  assert.equal(callState(call(), true), 'waiting');
  assert.equal(callState(call(), false), 'sent');
  assert.equal(callState(call({ takenAt: 1 }), false), 'taken');
  assert.equal(callState(call({ takenAt: 1, closedAt: 2 }), false), 'none');
});

test('ordre : sans réponse d’abord, puis du plus ancien au plus récent', () => {
  const list = [call({ at: 1, takenAt: 9 }), call({ at: 3 }), call({ at: 2 }), call({ at: 0, closedAt: 5 })];
  assert.deepEqual(sortCalls(list).map((c) => c.at), [2, 3, 1]);
});

test('depuis combien de temps', () => {
  assert.equal(sinceText(0, 59_000), "à l'instant");
  assert.equal(sinceText(0, 125_000), 'il y a 2 min');
  assert.equal(sinceText(0, 65 * 60_000), 'il y a 1 h 05');
  assert.equal(sinceText(10, 0), "à l'instant");
});
