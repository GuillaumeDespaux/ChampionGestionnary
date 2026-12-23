import assert from 'node:assert/strict';
import { test } from 'node:test';

import { byLoad, seatPatch, tableFixed, tableSeats, toSeat } from '../../src/lib/tables';
import type { SeatInfo } from '../../src/lib/judges';
import type { Contest, Participant } from '../../src/lib/types';

const contest = {
  id: 'c',
  roles: [{ id: 'r', name: 'Jury', criteria: [] }],
  seats: [{ id: 's1', roleId: 'r' }],
  roaming: [{ id: 'i1', roleId: 'r', tableIds: ['t2'] }],
  tables: ['t1', 't2', 't3'].map((id) => ({ id, name: id, judges: {} })),
  tableSeats: ['s1', 'parti', 'i1'],
} as unknown as Contest;
const p = (id: string, bib: number, extra: Partial<Participant> = {}) => ({ id, bib, name: id, status: 'arrived', tableId: null, ...extra }) as Participant;

test('tables : seuls les sièges qui existent encore attribuent', () => {
  assert.deepEqual(tableSeats(contest), ['s1', 'i1']);
  assert.deepEqual(tableSeats({ ...contest, tableSeats: undefined }), []);
});

test('tables : arrivés sans table, dans l’ordre de passage', () => {
  const list = [p('a', 1), p('b', 2, { order: 1 }), p('c', 3, { tableId: 't1' }), p('d', 4, { status: 'registered' }), p('e', 5, { status: 'withdrawn' })];
  assert.deepEqual(toSeat(contest, list).map((x) => x.id), ['b', 'a']);
});

test('tables : la moins chargée d’abord, forfaits non comptés', () => {
  const list = [p('a', 1, { tableId: 't1' }), p('b', 2, { tableId: 't1', status: 'done' }), p('c', 3, { tableId: 't2', status: 'withdrawn' }), p('d', 4, { tableId: 't3' })];
  assert.deepEqual(byLoad(contest, list).map((x) => [x.table.id, x.count]), [['t2', 0], ['t3', 1], ['t1', 2]]);
});

test('tables : plus de changement après le départ ou une note', () => {
  const a = p('a', 1, { tableId: 't1' });
  assert.equal(tableFixed(a, []), null);
  assert.equal(tableFixed(a, [{ participantId: 'z', tableId: 't1' }]), null);
  assert.match(tableFixed(a, [{ participantId: 'a', tableId: 't1' }])!, /noté/);
  assert.match(tableFixed({ ...a, status: 'ongoing' }, [])!, /commencé/);
  assert.match(tableFixed({ ...a, status: 'withdrawn' }, [])!, /forfait/);
});

test('tables : le juge signe avec un siège qu’il tient', () => {
  const seat = { seatId: 'i1', phase: 'live', tableIds: ['t2', 't3'] } as SeatInfo;
  assert.deepEqual(seatPatch({ tableId: 't1' }, seat), { tableId: 't1', tableBy: 't2|i1' });
  assert.deepEqual(seatPatch({ tableId: 't1' }), { tableId: 't1' });
});
