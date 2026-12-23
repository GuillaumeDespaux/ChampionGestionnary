import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, writeBatch, collection, getDocs, query, where, updateDoc, deleteDoc } from 'firebase/firestore';
import fs from 'fs';
const env = await initializeTestEnvironment({ projectId: 'demo-champ', firestore: { rules: fs.readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'), host: '127.0.0.1', port: 8085 } });
const db = (uid) => env.authenticatedContext(uid).firestore();
const cid = 'c1';
const code = (c, role, tableId = null, seatId = null) => ({ code: c, contestId: cid, role, tableId, seatId, label: role, createdAt: 1 });
const codes = [code('ORG111', 'organizer'), code('REC111', 'reception'), code('SPK111', 'speaker'), code('PUB111', 'public'), code('JUD111', 'judge', 't1', 's1'), code('JUD222', 'judge', 't1', 's2')];
const mem = (c) => ({ role: c.role, code: c.code, tableId: c.tableId, seatId: c.seatId, joinedAt: 1 });
let ok = 0, ko = 0;
const t = async (name, p) => { try { await p; console.log('PASS', name); ok++; } catch (e) { console.log('FAIL', name, e.message?.slice(0, 120)); ko++; } };

// 0. seul un appareil qui connaît un code créateur peut créer un concours
const CREATOR = 'pizza-lyon-2027';
await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'creatorCodes', CREATOR), { note: 'test' }));
const creator = (d, uid, c = CREATOR) => setDoc(doc(d, 'creators', uid), { code: c, at: 1 });
const x = db('stranger');
const newContest = (d, uid, id) => setDoc(doc(d, 'contests', id), { id, name: 'X', ownerUid: uid });
await t('no creator code: create denied', assertFails(newContest(x, 'stranger', 'cx')));
await t('wrong creator code denied', assertFails(creator(x, 'stranger', 'pizza-lyon-2028')));
await t('short creator code denied', assertFails(creator(x, 'stranger', 'abc')));
await t('path in creator code denied', assertFails(creator(x, 'stranger', '../creatorCodes/pizza-lyon-2027')));
await t('creator sheet of another device denied', assertFails(creator(x, 'someone')));
await t('extra field in creator sheet denied', assertFails(setDoc(doc(x, 'creators', 'stranger'), { code: CREATOR, at: 1, admin: true })));
await t('creator codes unreadable', assertFails(getDoc(doc(x, 'creatorCodes', CREATOR))));
await t('creator codes unlistable', assertFails(getDocs(collection(x, 'creatorCodes'))));
await t('creator code cannot be written', assertFails(setDoc(doc(x, 'creatorCodes', 'my-own-code-1'), { note: 'x' })));
await t('creator status unreadable before code', assertFails(getDoc(doc(x, 'creators', 'stranger'))));
for (const uid of ['owner', 'orgx', 'temp']) await t(`creator code accepted (${uid})`, assertSucceeds(creator(db(uid), uid)));
await t('creator reads own status', assertSucceeds(getDoc(doc(db('temp'), 'creators', 'temp'))));
await t('creator status of another device unreadable', assertFails(getDoc(doc(x, 'creators', 'temp'))));
await t('creator cannot create for someone else', assertFails(newContest(db('temp'), 'stranger', 'cx')));
await t('creator creates contest', assertSucceeds(newContest(db('temp'), 'temp', 'cx')));

// 1. création atomique
const o = db('owner');
const b = writeBatch(o);
b.set(doc(o, 'contests', cid), { id: cid, name: 'X', ownerUid: 'owner' });
b.set(doc(o, 'contests', cid, 'members', 'owner'), mem(codes[0]));
for (const c of codes) { b.set(doc(o, 'joinCodes', c.code), c); b.set(doc(o, 'contests', cid, 'codes', c.code), c); }
await t('owner creates contest batch', assertSucceeds(b.commit()));
await t('owner adds participant', assertSucceeds(setDoc(doc(o, 'contests', cid, 'participants', 'p1'), { id: 'p1', name: 'A', status: 'registered' })));

// owner relaunch (new uid) rejoins with organizer code
const o2 = db('owner2');
await t('organizer code rejoin', assertSucceeds(setDoc(doc(o2, 'contests', cid, 'members', 'owner2'), mem(codes[0]))));
await t('organizer2 reads codes', assertSucceeds(getDocs(collection(o2, 'contests', cid, 'codes'))));

// 2. judge
const j = db('judge');
await t('get code', assertSucceeds(getDoc(doc(j, 'joinCodes', 'JUD111'))));
await t('list codes denied', assertFails(getDocs(collection(j, 'joinCodes'))));
await t('judge cannot read contest before join', assertFails(getDoc(doc(j, 'contests', cid))));
await t('judge join as organizer denied', assertFails(setDoc(doc(j, 'contests', cid, 'members', 'judge'), { ...mem(codes[4]), role: 'organizer' })));
await t('judge join other seat with own code denied', assertFails(setDoc(doc(j, 'contests', cid, 'members', 'judge'), { ...mem(codes[4]), seatId: 's2' })));
await t('judge join ok', assertSucceeds(setDoc(doc(j, 'contests', cid, 'members', 'judge'), mem(codes[4]))));
await t('judge reads contest', assertSucceeds(getDoc(doc(j, 'contests', cid))));
await t('judge reads participants', assertSucceeds(getDocs(collection(j, 'contests', cid, 'participants'))));
const sc = (seat) => ({ id: `p1_t1_${seat}`, participantId: 'p1', tableId: 't1', seatId: seat, roleId: 'r', values: {}, points: 10, submittedAt: 1 });
await t('judge writes own score', assertSucceeds(setDoc(doc(j, 'contests', cid, 'scores', 'p1_t1_s1'), sc('s1'))));
await t('judge writes other seat denied', assertFails(setDoc(doc(j, 'contests', cid, 'scores', 'p1_t1_s2'), sc('s2'))));
await t('judge reads own filtered', assertSucceeds(getDocs(query(collection(j, 'contests', cid, 'scores'), where('tableId', '==', 't1'), where('seatId', '==', 's1')))));
await t('judge reads all scores denied', assertFails(getDocs(collection(j, 'contests', cid, 'scores'))));
await t('judge edits participant denied', assertFails(updateDoc(doc(j, 'contests', cid, 'participants', 'p1'), { status: 'done' })));
await t('judge reads codes denied', assertFails(getDocs(collection(j, 'contests', cid, 'codes'))));
await t('judge updates contest denied', assertFails(updateDoc(doc(j, 'contests', cid), { name: 'Y' })));

// 3. reception
const r = db('rec');
await t('reception join', assertSucceeds(setDoc(doc(r, 'contests', cid, 'members', 'rec'), mem(codes[1]))));
await t('reception updates participant', assertSucceeds(updateDoc(doc(r, 'contests', cid, 'participants', 'p1'), { status: 'arrived' })));
const pr = doc(r, 'contests', cid, 'participants', 'p1');
await t('reception fixes infos', assertSucceeds(updateDoc(pr, { name: 'P1 bis', lastName: 'Bis', bib: 12, fields: { club: 'x' }, club: 'x' })));
await t('reception starts clock denied', assertFails(updateDoc(pr, { status: 'ongoing', startedAt: 1 })));
await t('reception withdraws denied', assertFails(updateDoc(pr, { status: 'withdrawn' })));
await t('reception moves table denied', assertFails(updateDoc(pr, { tableId: 't2' })));
await t('reception changes order denied', assertFails(updateDoc(pr, { order: 1 })));
const late = (extra = {}) => ({ id: 'late', bib: 90, name: 'N', lastName: 'N', firstName: '', fields: {}, quantities: {}, club: '', category: '', tableId: 't1', status: 'arrived', arrivedAt: 1, startedAt: null, endedAt: null, ...extra });
const addLate = (d, x) => setDoc(doc(d, 'contests', cid, 'participants', 'late'), x);
await t('reception adds a registered participant denied', assertFails(addLate(r, late({ status: 'registered', arrivedAt: null }))));
await t('reception adds a started participant denied', assertFails(addLate(r, late({ status: 'ongoing', startedAt: 1 }))));
await t('reception adds with another id denied', assertFails(addLate(r, late({ id: 'p1' }))));
await t('reception adds without a name denied', assertFails(addLate(r, late({ name: '' }))));
await t('reception adds with a running order denied', assertFails(addLate(r, late({ order: 1 }))));
await t('judge adds a latecomer denied', assertFails(addLate(j, late())));
await updateDoc(doc(o, 'contests', cid), { tables: [{ id: 't1' }, { id: 't2' }] });
await t('reception picks the latecomer table denied', assertFails(addLate(r, late())));
await t('reception adds a latecomer without table', assertSucceeds(addLate(r, late({ tableId: null }))));
await t('reception then gives the table denied', assertFails(updateDoc(doc(r, 'contests', cid, 'participants', 'late'), { tableId: 't1' })));
await deleteDoc(doc(o, 'contests', cid, 'participants', 'late'));
await updateDoc(doc(o, 'contests', cid), { tables: [{ id: 't1' }] });
await t('reception adds a latecomer, single table', assertSucceeds(addLate(r, late())));
const lt = (d) => doc(d, 'contests', cid, 'participants', 'late');
const un = (n, extra = {}) => ({ status: 'registered', arrivedAt: null, arrivalUndos: Array.from({ length: n }, (_, i) => ({ at: i + 1, device: '3' })), ...extra });
await t('undo arrival: without history denied', assertFails(updateDoc(lt(r), { status: 'registered', arrivedAt: null })));
await t('undo arrival: with another field denied', assertFails(updateDoc(lt(r), un(1, { name: 'Z' }))));
await t('undo arrival: two lines at once denied', assertFails(updateDoc(lt(r), un(2))));
await t('undo arrival: judge denied', assertFails(updateDoc(lt(j), un(1))));
await t('undo arrival: reception, latecomer included', assertSucceeds(updateDoc(lt(r), un(1))));
await t('reception marks arrived again', assertSucceeds(updateDoc(lt(r), { status: 'arrived', arrivedAt: 5 })));
await t('undo arrival: rewriting history denied', assertFails(updateDoc(lt(r), un(2, { arrivalUndos: [{ at: 9, device: 'x' }, { at: 2, device: '3' }] }))));
await t('undo arrival: erasing history denied', assertFails(updateDoc(lt(r), { arrivalUndos: [] })));
await t('undo arrival: a second time', assertSucceeds(updateDoc(lt(r), un(2))));
await updateDoc(lt(o), { status: 'ongoing', arrivedAt: 5, startedAt: 6 });
await t('undo arrival: once started denied', assertFails(updateDoc(lt(r), un(3))));
await updateDoc(lt(o), { status: 'done', endedAt: 7 });
await t('undo arrival: once finished denied', assertFails(updateDoc(lt(r), un(3))));
await t('reception deletes the latecomer denied', assertFails(deleteDoc(doc(r, 'contests', cid, 'participants', 'late'))));
await t('reception deletes participant denied', assertFails(deleteDoc(pr)));
await t('reception reads scores denied', assertFails(getDocs(collection(r, 'contests', cid, 'scores'))));

// 4. speaker
const s = db('spk');
await t('speaker join', assertSucceeds(setDoc(doc(s, 'contests', cid, 'members', 'spk'), mem(codes[2]))));
await t('speaker reads contest', assertSucceeds(getDoc(doc(s, 'contests', cid))));
await t('speaker reads scores denied', assertFails(getDoc(doc(s, 'contests', cid, 'scores', 'p1_t1_s1'))));
await t('speaker edits participant denied', assertFails(updateDoc(doc(s, 'contests', cid, 'participants', 'p1'), { status: 'done' })));

// 5. organizer reads all scores, deleted code no longer joins
await t('org reads all scores', assertSucceeds(getDocs(collection(o2, 'contests', cid, 'scores'))));
const bd = writeBatch(o2); bd.delete(doc(o2, 'joinCodes', 'JUD222')); bd.delete(doc(o2, 'contests', cid, 'codes', 'JUD222'));
await t('org revokes code', assertSucceeds(bd.commit()));
const j2 = db('j2');
await t('revoked code join denied', assertFails(setDoc(doc(j2, 'contests', cid, 'members', 'j2'), mem(codes[5]))));
// non-org cannot forge codes
await t('judge forges code denied', assertFails(setDoc(doc(j, 'joinCodes', 'HACK11'), code('HACK11', 'organizer'))));

// 6. badges personnels, remplacements, déconnexion
const cj = 'c2';
const jc = (c, judgeId) => ({ code: c, contestId: cj, role: 'judge', judgeId, tableId: null, seatId: null, label: judgeId, createdAt: 1 });
const orgC = { ...jc('ORG222', null), role: 'organizer' };
const [ca, cb, cr] = [jc('BADGEA', 'A'), jc('BADGEB', 'B'), jc('BADGER', 'R')];
const jm = (c) => ({ role: c.role, code: c.code, judgeId: c.judgeId, tableId: null, seatId: null, device: '1', joinedAt: 1, lastSeenAt: 1 });
const b2 = writeBatch(o);
b2.set(doc(o, 'contests', cj), { id: cj, ownerUid: 'owner', judges: [], placements: { 't1|s1': 'A', 't1|s2': 'B' }, pastPlacements: {} });
b2.set(doc(o, 'contests', cj, 'members', 'owner'), jm(orgC));
for (const c of [orgC, ca, cb, cr]) { b2.set(doc(o, 'joinCodes', c.code), c); b2.set(doc(o, 'contests', cj, 'codes', c.code), c); }
await t('owner creates contest with badges', assertSucceeds(b2.commit()));
const [ja, jb, jr] = ['ja', 'jb', 'jr'].map(db);
const member = (d, uid) => doc(d, 'contests', cj, 'members', uid);
await t('badge with another judgeId denied', assertFails(setDoc(member(ja, 'ja'), { ...jm(ca), judgeId: 'B' })));
await t('badge without judgeId denied', assertFails(setDoc(member(ja, 'ja'), { ...jm(ca), judgeId: null })));
await t('badge A joins', assertSucceeds(setDoc(member(ja, 'ja'), jm(ca))));
await t('badge B joins', assertSucceeds(setDoc(member(jb, 'jb'), jm(cb))));
await t('reserve joins', assertSucceeds(setDoc(member(jr, 'jr'), jm(cr))));
const note = (pid, seat, judgeId) => ({ id: `${pid}_t1_${seat}`, participantId: pid, tableId: 't1', seatId: seat, roleId: 'r', judgeId, judgeName: judgeId, values: {}, points: 10, submittedAt: 1 });
for (let i = 1; i <= 9; i++) await assertSucceeds(setDoc(doc(o, 'contests', cj, 'participants', `p${i}`), { id: `p${i}`, name: `P${i}`, status: 'ongoing', tableId: 't1' }));
const mark = (pid, seat, judgeId) => ({ id: `${pid}_t1_${seat}`, participantId: pid, tableId: 't1', seatId: seat, judgeId, judgeName: judgeId });
const send = (d, n, m = mark(n.participantId, n.seatId, n.judgeId)) => {
  const w = writeBatch(d);
  w.set(doc(d, 'contests', cj, 'scores', n.id), n);
  w.set(doc(d, 'contests', cj, 'scored', m.id), m);
  return w.commit();
};
await t('placed judge scores', assertSucceeds(send(ja, note('p1', 's1', 'A'))));
await t('judge corrects own score', assertSucceeds(send(ja, { ...note('p1', 's1', 'A'), points: 20 })));
await t('judge on another seat denied', assertFails(send(ja, note('p1', 's2', 'A'))));
await t('judge signs for another judge denied', assertFails(send(ja, note('p2', 's1', 'B'))));
await t('mark leaking points denied', assertFails(send(ja, note('p2', 's1', 'A'), { ...mark('p2', 's1', 'A'), points: 10 })));
await t('score under another id denied', assertFails(setDoc(doc(ja, 'contests', cj, 'scores', 'x'), note('p2', 's1', 'A'))));
await t('reserve not placed denied', assertFails(send(jr, note('p2', 's1', 'R'))));
await t('judge moves himself denied', assertFails(updateDoc(doc(jr, 'contests', cj), { placements: { 't1|s1': 'R' } })));
const swap = writeBatch(o);
swap.update(doc(o, 'contests', cj), { placements: { 't1|s1': 'R', 't1|s2': 'B' }, pastPlacements: { 't1|s1': ['A'] } });
swap.set(doc(o, 'contests', cj, 'placementLog', 'l1'), { id: 'l1', at: 1 });
await t('organizer replaces A by reserve', assertSucceeds(swap.commit()));
await t('judge reads history denied', assertFails(getDocs(collection(ja, 'contests', cj, 'placementLog'))));
await t('replacement cannot overwrite score', assertFails(send(jr, note('p1', 's1', 'R'))));
await t('replacement cannot read score', assertFails(getDoc(doc(jr, 'contests', cj, 'scores', 'p1_t1_s1'))));
await t('replacement cannot list by seat', assertFails(getDocs(query(collection(jr, 'contests', cj, 'scores'), where('tableId', '==', 't1'), where('seatId', '==', 's1')))));
await t('replacement sees seat already scored', assertSucceeds(getDocs(collection(jr, 'contests', cj, 'scored'))));
await t('replacement scores next candidate', assertSucceeds(send(jr, note('p2', 's1', 'R'))));
await t('late offline score of replaced judge accepted', assertSucceeds(send(ja, note('p3', 's1', 'A'))));
await t('replaced judge cannot overwrite replacement', assertFails(send(ja, note('p2', 's1', 'A'))));
await t('judge lists own scores', assertSucceeds(getDocs(query(collection(ja, 'contests', cj, 'scores'), where('judgeId', '==', 'A')))));
await t('judge lists all scores denied', assertFails(getDocs(collection(ja, 'contests', cj, 'scores'))));
await t('device updates last activity', assertSucceeds(updateDoc(member(ja, 'ja'), { lastSeenAt: 2, device: '7' })));
await t('device updates its app version', assertSucceeds(updateDoc(member(ja, 'ja'), { lastSeenAt: 2, device: '7', version: '1.1.0' })));
await t('device cannot change its role with its version', assertFails(updateDoc(member(ja, 'ja'), { version: '1.1.0', role: 'organizer' })));
await t('device changes its judge denied', assertFails(updateDoc(member(ja, 'ja'), { judgeId: 'B' })));
await t('device lists devices denied', assertFails(getDocs(collection(ja, 'contests', cj, 'members'))));
await t('organizer lists devices', assertSucceeds(getDocs(collection(o, 'contests', cj, 'members'))));
await t('judge disconnects another device denied', assertFails(deleteDoc(member(ja, 'jb'))));
await t('organizer disconnects device', assertSucceeds(deleteDoc(member(o, 'ja'))));
await t('disconnected device sees it is out', assertSucceeds(getDoc(member(ja, 'ja'))));
await t('disconnected device reads contest denied', assertFails(getDoc(doc(ja, 'contests', cj))));
await t('disconnected device sends score denied', assertFails(send(ja, note('p4', 's1', 'A'))));
await t('activity does not bring device back', assertFails(updateDoc(member(ja, 'ja'), { lastSeenAt: 3 })));
await t('badge scanned again works', assertSucceeds(setDoc(member(ja, 'ja'), jm(ca))));
// Juge itinérant : une clé de placement par table suivie (t1 et t2, pas t3)
const at = (table, pid, judgeId) => ({ ...note(pid, 'r1', judgeId), id: `${pid}_${table}_r1`, tableId: table });
const atMark = (n) => ({ id: n.id, participantId: n.participantId, tableId: n.tableId, seatId: n.seatId, judgeId: n.judgeId, judgeName: n.judgeName });
const roam = (d, table, pid, judgeId) => send(d, at(table, pid, judgeId), atMark(at(table, pid, judgeId)));
await t('organizer places roaming judge', assertSucceeds(updateDoc(doc(o, 'contests', cj), { placements: { 't1|s1': 'R', 't1|r1': 'B', 't2|r1': 'B' } })));
await t('roaming judge scores table 1', assertSucceeds(roam(jb, 't1', 'p1', 'B')));
await t('roaming judge scores table 2', assertSucceeds(roam(jb, 't2', 'p7', 'B')));
await t('roaming judge corrects own score', assertSucceeds(roam(jb, 't2', 'p7', 'B')));
await t('roaming judge on table not followed denied', assertFails(roam(jb, 't3', 'p8', 'B')));
await t('seated judge uses roaming seat denied', assertFails(roam(jr, 't2', 'p9', 'R')));
await t('roaming judge signs for another denied', assertFails(roam(jb, 't1', 'p2', 'R')));
await t('roaming judge lists own scores', assertSucceeds(getDocs(query(collection(jb, 'contests', cj, 'scores'), where('judgeId', '==', 'B')))));
await t('roaming judge reads another score denied', assertFails(getDoc(doc(jb, 'contests', cj, 'scores', 'p2_t1_s1'))));
await t('organizer replaces roaming judge', assertSucceeds(updateDoc(doc(o, 'contests', cj), { placements: { 't1|r1': 'R', 't2|r1': 'R' }, pastPlacements: { 't1|r1': ['B'], 't2|r1': ['B'] } })));
await t('new roaming judge scores', assertSucceeds(roam(jr, 't2', 'p9', 'R')));
await t('new roaming judge cannot overwrite', assertFails(roam(jr, 't2', 'p7', 'R')));
await t('late score of replaced roaming judge accepted', assertSucceeds(roam(jb, 't1', 'p5', 'B')));
const block = writeBatch(o);
block.delete(member(o, 'jb'));
block.set(doc(o, 'contests', cj, 'blocked', 'jb'), { uid: 'jb', at: 1 });
await t('organizer blocks device', assertSucceeds(block.commit()));
await t('blocked device with valid badge denied', assertFails(setDoc(member(jb, 'jb'), jm(cb))));
await t('blocked device unblocks itself denied', assertFails(deleteDoc(doc(jb, 'contests', cj, 'blocked', 'jb'))));
await t('organizer unblocks', assertSucceeds(deleteDoc(doc(o, 'contests', cj, 'blocked', 'jb'))));
await t('unblocked device rejoins', assertSucceeds(setDoc(member(jb, 'jb'), jm(cb))));
const all = writeBatch(o);
for (const u of ['ja', 'jb', 'jr']) all.delete(member(o, u));
await t('organizer disconnects whole team', assertSucceeds(all.commit()));
await t('team is out', assertFails(getDoc(doc(jr, 'contests', cj))));
await t('organizer still in', assertSucceeds(getDoc(doc(o, 'contests', cj))));

// 9. fin automatique d'un passage par la tablette du dernier juge, et pénalités
const pa = (d) => doc(d, 'contests', cid, 'participants', 'auto');
const auto = { status: 'done', endedAt: 5, autoEnded: true };
const stage = (extra = {}) => setDoc(pa(o), { id: 'auto', name: 'A', bib: 9, status: 'ongoing', startedAt: 1, endedAt: null, ...extra });
await t('organizer starts candidate', assertSucceeds(stage()));
await t('judge auto-end with another field denied', assertFails(updateDoc(pa(j), { ...auto, name: 'B' })));
await t('judge manual end denied', assertFails(updateDoc(pa(j), { status: 'done', endedAt: 5 })));
await t('judge withdraws candidate denied', assertFails(updateDoc(pa(j), { ...auto, status: 'withdrawn' })));
await t('speaker auto-end denied', assertFails(updateDoc(pa(s), auto)));
await t('judge auto-ends candidate', assertSucceeds(updateDoc(pa(j), auto)));
await t('second auto-end denied (already done)', assertFails(updateDoc(pa(j), { ...auto, endedAt: 6 })));
await stage({ noAutoEnd: true });
await t('auto-end after organizer undo denied', assertFails(updateDoc(pa(j), auto)));
await stage({ status: 'arrived' });
await t('auto-end of a waiting candidate denied', assertFails(updateDoc(pa(j), auto)));
await stage();
await updateDoc(doc(o, 'contests', cid), { autoEnd: false });
await t('auto-end switched off denied', assertFails(updateDoc(pa(j), auto)));
await updateDoc(doc(o, 'contests', cid), { autoEnd: true });
const pen = (d) => doc(d, 'contests', cid, 'penalties', 'x1');
const penalty = { id: 'x1', participantId: 'p1', kind: 'points', name: 'Retard', points: 10, reason: 'r', at: 1 };
await t('organizer adds penalty', assertSucceeds(setDoc(pen(o), penalty)));
await t('organizer lists penalties', assertSucceeds(getDocs(collection(o, 'contests', cid, 'penalties'))));
for (const [who, d] of [['judge', j], ['reception', r], ['speaker', s], ['stranger', x]]) {
  await t(`${who} reads penalty denied`, assertFails(getDoc(pen(d))));
  await t(`${who} writes penalty denied`, assertFails(setDoc(pen(d), { ...penalty, points: 0 })));
}
await t('organizer removes penalty', assertSucceeds(deleteDoc(pen(o))));

// 9 bis. chrono lancé par le juge que l'organisateur a choisi
const base = { id: 'clk', name: 'C', bib: 3, tableId: 't1', status: 'arrived', startedAt: null, endedAt: null };
const pc = (d, c = cid) => doc(d, 'contests', c, 'participants', 'clk');
const go = (seat = 's1', extra = {}) => ({ status: 'ongoing', tableId: 't1', startedAt: 10, endedAt: null, autoEnded: false, noAutoEnd: false, clockSeat: seat, ...extra });
const halt = (seat = 's1', extra = {}) => ({ status: 'done', endedAt: 20, autoEnded: false, clockSeat: seat, ...extra });
const resume = (seat = 's1', extra = {}) => ({ status: 'ongoing', endedAt: null, autoEnded: false, noAutoEnd: true, clockSeat: seat, ...extra });
await setDoc(pc(o), base);
await t('clock: nobody chosen, judge start denied', assertFails(updateDoc(pc(j), go())));
await updateDoc(doc(o, 'contests', cid), { clockSeats: ['s2'] });
await t('clock: other seat chosen, judge start denied', assertFails(updateDoc(pc(j), go())));
await t('clock: judge claims the chosen seat denied', assertFails(updateDoc(pc(j), go('s2'))));
await updateDoc(doc(o, 'contests', cid), { clockSeats: ['s1'] });
await t('clock: judge chooses himself denied', assertFails(updateDoc(doc(j, 'contests', cid), { clockSeats: ['s1'] })));
await t('clock: start with another field denied', assertFails(updateDoc(pc(j), go('s1', { name: 'Z' }))));
await t('clock: start on another table denied', assertFails(updateDoc(pc(j), go('s1', { tableId: 't2' }))));
await t('clock: reception start denied', assertFails(updateDoc(pc(r), go())));
await t('clock: speaker start denied', assertFails(updateDoc(pc(s), go())));
await updateDoc(pc(o), { status: 'registered' });
await t('clock: not arrived yet denied', assertFails(updateDoc(pc(j), go())));
await updateDoc(pc(o), { status: 'arrived' });
await t('clock: chosen judge starts', assertSucceeds(updateDoc(pc(j), go())));
await t('clock: reception stop denied', assertFails(updateDoc(pc(r), halt())));
await t('clock: stop that moves the start denied', assertFails(updateDoc(pc(j), halt('s1', { startedAt: 15 }))));
await t('clock: chosen judge stops', assertSucceeds(updateDoc(pc(j), halt())));
await t('clock: change a stopped time denied', assertFails(updateDoc(pc(j), halt('s1', { endedAt: 12 }))));
await t('clock: chosen judge resumes', assertSucceeds(updateDoc(pc(j), resume())));
await updateDoc(pc(j), halt());
await updateDoc(doc(o, 'contests', cid), { resultsPublished: true });
await t('clock: resume after publication denied', assertFails(updateDoc(pc(j), resume())));
await updateDoc(doc(o, 'contests', cid), { resultsPublished: false, clockSeats: [] });
await t('clock: no longer chosen denied', assertFails(updateDoc(pc(j), resume())));
await t('clock: organizer always can', assertSucceeds(updateDoc(pc(o), { status: 'ongoing', endedAt: null })));
// Badge personnel : le droit suit le siège, pas la personne. Itinérant : seulement ses tables.
await setDoc(member(ja, 'ja'), jm(ca)); await setDoc(member(jb, 'jb'), jm(cb)); await setDoc(member(jr, 'jr'), jm(cr));
await updateDoc(doc(o, 'contests', cj), { clockSeats: ['s1', 'r1'], placements: { 't1|s1': 'A', 't2|r1': 'B' }, pastPlacements: {} });
const ready = (extra = {}) => setDoc(pc(o, cj), { ...base, ...extra });
await ready();
await t('clock: reserve denied', assertFails(updateDoc(pc(jr, cj), go())));
await t('clock: roaming judge on another table denied', assertFails(updateDoc(pc(jb, cj), go('r1'))));
await t('clock: placed judge starts', assertSucceeds(updateDoc(pc(ja, cj), go())));
await updateDoc(doc(o, 'contests', cj), { placements: { 't1|s1': 'R', 't2|r1': 'B' } });
await t('clock: replacement stops the running clock', assertSucceeds(updateDoc(pc(jr, cj), halt())));
await t('clock: replaced judge denied', assertFails(updateDoc(pc(ja, cj), resume())));
await ready({ tableId: 't2' });
await t('clock: roaming judge starts at his table', assertSucceeds(updateDoc(pc(jb, cj), go('r1', { tableId: 't2' }))));
await ready({ tableId: null });
await updateDoc(doc(o, 'contests', cj), { tables: [{ id: 't1' }, { id: 't2' }] });
await t('clock: candidate without table denied, several tables', assertFails(updateDoc(pc(jr, cj), go())));
await updateDoc(doc(o, 'contests', cj), { tables: [{ id: 't1' }] });
await t('clock: candidate without table takes the only table', assertSucceeds(updateDoc(pc(jr, cj), go())));

// 9 bis b. table attribuée par le juge que l'organisateur a choisi
const seatAt = (tableId, by, extra = {}) => ({ tableId, tableBy: by, ...extra });
await updateDoc(doc(o, 'contests', cj), { tables: [{ id: 't1' }, { id: 't2' }], placements: { 't1|s1': 'A', 't2|r1': 'B' }, pastPlacements: { 't1|s1': ['R'] }, tableSeats: [] });
await ready({ tableId: null });
await t('table: nobody chosen denied', assertFails(updateDoc(pc(ja, cj), seatAt('t2', 't1|s1'))));
await t('table: judge chooses himself denied', assertFails(updateDoc(doc(ja, 'contests', cj), { tableSeats: ['s1'] })));
await updateDoc(doc(o, 'contests', cj), { tableSeats: ['s1'] });
await t('table: other seat denied', assertFails(updateDoc(pc(jb, cj), seatAt('t2', 't2|r1'))));
await t('table: claiming the chosen seat denied', assertFails(updateDoc(pc(jb, cj), seatAt('t2', 't1|s1'))));
await t('table: no seat given denied', assertFails(updateDoc(pc(ja, cj), { tableId: 't2' })));
await t('table: with another field denied', assertFails(updateDoc(pc(ja, cj), seatAt('t2', 't1|s1', { name: 'Z' }))));
await t('table: chosen judge gives another table', assertSucceeds(updateDoc(pc(ja, cj), seatAt('t2', 't1|s1'))));
await t('table: chosen judge changes it', assertSucceeds(updateDoc(pc(ja, cj), seatAt('t1', 't1|s1'))));
await t('table: chosen judge removes it denied', assertFails(updateDoc(pc(ja, cj), seatAt(null, 't1|s1'))));
await updateDoc(doc(o, 'contests', cj), { tableSeats: ['r1'] });
await t('table: roaming judge gives a table', assertSucceeds(updateDoc(pc(jb, cj), seatAt('t2', 't2|r1'))));
await t('table: no longer chosen denied', assertFails(updateDoc(pc(ja, cj), seatAt('t1', 't1|s1'))));
await ready({ status: 'registered', tableId: null });
await t('table: before arrival', assertSucceeds(updateDoc(pc(jb, cj), seatAt('t1', 't2|r1'))));
await ready({ status: 'ongoing', startedAt: 1 });
await t('table: once started denied', assertFails(updateDoc(pc(jb, cj), seatAt('t2', 't2|r1'))));
await ready({ status: 'done', startedAt: 1, endedAt: 2 });
await t('table: once finished denied', assertFails(updateDoc(pc(jb, cj), seatAt('t2', 't2|r1'))));
await t('table: organizer always can', assertSucceeds(updateDoc(pc(o, cj), { tableId: 't2' })));
// Ancien concours : siège écrit dans le code.
await updateDoc(doc(o, 'contests', cid), { tableSeats: ['s1'] });
await updateDoc(pc(o), { status: 'arrived', tableId: null, startedAt: null, endedAt: null });
await t('table: old contest, chosen seat', assertSucceeds(updateDoc(pc(j), seatAt('t1', 't1|s1'))));
await t('table: old contest, another seat denied', assertFails(updateDoc(pc(j), seatAt('t1', 't1|s2'))));
for (const [who, d] of [['reception', r], ['speaker', s], ['stranger', x]]) await t(`table: ${who} denied`, assertFails(updateDoc(pc(d), seatAt('t2', 't1|s1'))));
await updateDoc(pc(o), { status: 'ongoing' });

// 9 ter. pénalités données par un juge : seulement les types confiés à son siège, seulement les siennes
await updateDoc(doc(o, 'contests', cj), { placements: { 't1|s1': 'A', 't1|s2': 'R', 't2|r1': 'B' }, pastPlacements: {}, penaltyRights: { retard: { seats: ['s1'], points: 10 }, dq: { seats: ['r1'], points: 0 }, temps: { seats: ['s1'], points: 0 } } });
await ready();
const px = (d, id) => doc(d, 'contests', cj, 'penalties', id);
const fine = (extra = {}) => ({ id: 'k1', participantId: 'clk', kind: 'points', name: 'Retard', points: 10, reason: 'motif', at: 1, typeId: 'retard', seatId: 's1', judgeId: 'A', judgeName: 'A', ...extra });
const give = (d, x) => setDoc(px(d, x.id), x);
await t('penalty: allowed judge gives it', assertSucceeds(give(ja, fine())));
await t('penalty: judge changes it denied', assertFails(give(ja, fine({ reason: 'autre' }))));
await t('penalty: other points denied', assertFails(give(ja, fine({ id: 'k2', points: 50 }))));
await t('penalty: no reason denied', assertFails(give(ja, fine({ id: 'k2', reason: '' }))));
await t('penalty: type not entrusted denied', assertFails(give(ja, fine({ id: 'clk_dq', kind: 'disqualified', typeId: 'dq', points: 0 }))));
await t('penalty: unknown type denied', assertFails(give(ja, fine({ id: 'k2', typeId: 'regle' }))));
await t('penalty: disqualification under another type denied', assertFails(give(ja, fine({ id: 'k2', kind: 'disqualified' }))));
await t('penalty: judge without the right denied', assertFails(give(jr, fine({ id: 'k2', judgeId: 'R', seatId: 's2' }))));
await t('penalty: judge claims another seat denied', assertFails(give(jr, fine({ id: 'k2', judgeId: 'R' }))));
await t('penalty: judge signs for another denied', assertFails(give(jr, fine({ id: 'k2' }))));
await t('penalty: judge confirms the time', assertSucceeds(give(ja, fine({ id: 'clk_temps', kind: 'timeCounted', typeId: 'temps', points: 0 }))));
await t('penalty: judge waives the time denied', assertFails(give(ja, fine({ id: 'clk_temps', kind: 'timeWaived', typeId: 'temps', points: 0 }))));
await t('penalty: roaming judge at another table denied', assertFails(give(jb, fine({ id: 'clk_dq', kind: 'disqualified', typeId: 'dq', points: 0, judgeId: 'B', seatId: 'r1' }))));
await updateDoc(pc(o, cj), { tableId: 't2' });
await t('penalty: roaming judge disqualifies at his table', assertSucceeds(give(jb, fine({ id: 'clk_dq', kind: 'disqualified', typeId: 'dq', points: 0, judgeId: 'B', seatId: 'r1' }))));
await t('penalty: judge lists his own', assertSucceeds(getDocs(query(collection(ja, 'contests', cj, 'penalties'), where('judgeId', '==', 'A')))));
await t('penalty: judge lists all denied', assertFails(getDocs(collection(ja, 'contests', cj, 'penalties'))));
await t('penalty: judge cancels another judge\'s denied', assertFails(deleteDoc(px(ja, 'clk_dq'))));
await t('penalty: judge cancels his own', assertSucceeds(deleteDoc(px(ja, 'clk_temps'))));
await updateDoc(doc(o, 'contests', cj), { resultsPublished: true });
await t('penalty: cancel after publication denied', assertFails(deleteDoc(px(ja, 'k1'))));
await t('penalty: give after publication denied', assertFails(give(ja, fine({ id: 'k3' }))));
await updateDoc(doc(o, 'contests', cj), { resultsPublished: false });
await t('penalty: organizer cancels a judge\'s', assertSucceeds(deleteDoc(px(o, 'k1'))));

// 10. notes verrouillées après publication, et historique des corrections
const c1 = doc(o, 'contests', cid);
const sheet = (d, sid = 'p1_t1_s1') => doc(d, 'contests', cid, 'scores', sid);
const logDoc = (d, lid = 'L1') => doc(d, 'contests', cid, 'scoreLog', lid);
const entry = (values, extra = {}) => ({ id: 'L1', scoreId: 'p1_t1_s1', participantId: 'p1', tableId: 't1', seatId: 's1', judgeId: null, judgeName: 'J', by: 'judge', at: 2, before: {}, values, ...extra });
const correct = (d, values, log = entry(values), lid = 'L1') => { const w = writeBatch(d); w.set(sheet(d), { ...sc('s1'), values }); w.set(logDoc(d, lid), log); return w.commit(); };
await t('judge corrects with history', assertSucceeds(correct(j, { k: 80 })));
await t('history line cannot be rewritten', assertFails(correct(j, { k: 81 })));
await t('history with other values denied', assertFails(correct(j, { k: 82 }, entry({ k: 10 }, { id: 'L2' }), 'L2')));
await t('judge signing history as organizer denied', assertFails(correct(j, { k: 83 }, entry({ k: 83 }, { by: 'organizer' }), 'L3')));
await t('judge writes history of another seat denied', assertFails(setDoc(logDoc(j, 'L4'), entry({ k: 80 }, { scoreId: 'p1_t1_s2', seatId: 's2' }))));
for (const [who, d] of [['judge', j], ['reception', r], ['speaker', s]]) await t(`${who} reads history denied`, assertFails(getDoc(logDoc(d))));
await t('judge deletes history denied', assertFails(deleteDoc(logDoc(j))));
await t('organizer reads history', assertSucceeds(getDocs(collection(o, 'contests', cid, 'scoreLog'))));
await updateDoc(c1, { status: 'finished', resultsPublished: false });
await t('finished but not published: judge corrects', assertSucceeds(setDoc(sheet(j), sc('s1'))));
await updateDoc(c1, { status: 'live', resultsPublished: true });
await t('published but not finished: judge corrects', assertSucceeds(setDoc(sheet(j), sc('s1'))));
await updateDoc(c1, { status: 'finished' });
await t('locked: judge correction denied', assertFails(setDoc(sheet(j), sc('s1'))));
await t('locked: new mark denied', assertFails(setDoc(sheet(j, 'p5_t1_s1'), { ...sc('s1'), id: 'p5_t1_s1', participantId: 'p5' })));
await t('locked: organizer correction denied too', assertFails(setDoc(sheet(o), sc('s1'))));
await t('judge reopens a mark denied', assertFails(updateDoc(doc(j, 'contests', cid), { reopened: { p1_t1_s1: true } })));
await t('organizer reopens a mark', assertSucceeds(updateDoc(c1, { reopened: { p1_t1_s1: true } })));
await t('reopened: judge corrects', assertSucceeds(correct(j, { k: 90 }, entry({ k: 90 }, { id: 'L5' }), 'L5')));
await t('reopened: other marks stay locked', assertFails(setDoc(sheet(o, 'p1_t1_s2'), sc('s2'))));
await updateDoc(c1, { reopened: {} });
await t('closed again: denied', assertFails(setDoc(sheet(j), sc('s1'))));

// 11. notes remises à zéro par l'organisateur
await updateDoc(c1, { status: 'live', resultsPublished: false });
const rz = (d, id = 'z1') => doc(d, 'contests', cid, 'resets', id);
const zero = (d, uid, round, extra = {}, id = 'z1') => {
  const w = writeBatch(d);
  w.set(rz(d, id), { id, participantId: 'p1', uid, device: '1', at: 1, reason: 'erreur', marks: [sc('s1')], penalties: [], clock: null, ...extra });
  w.delete(sheet(d));
  w.delete(doc(d, 'contests', cid, 'scored', 'p1_t1_s1'));
  w.update(doc(d, 'contests', cid, 'participants', 'p1'), { markRound: round });
  return w.commit();
};
await assertSucceeds(setDoc(sheet(j), sc('s1')));
for (const [who, d, uid] of [['judge', j, 'judge'], ['reception', r, 'rec'], ['speaker', s, 'spk'], ['stranger', x, 'stranger']]) {
  await t(`reset: ${who} denied`, assertFails(zero(d, uid, 1)));
  await t(`reset: ${who} deletes a mark denied`, assertFails(deleteDoc(sheet(d))));
  await t(`reset: ${who} deletes a scored flag denied`, assertFails(deleteDoc(doc(d, 'contests', cid, 'scored', 'p1_t1_s1'))));
  await t(`reset: ${who} changes the round denied`, assertFails(updateDoc(doc(d, 'contests', cid, 'participants', 'p1'), { markRound: 1 })));
}
await t('reset: no reason denied', assertFails(zero(o, 'owner', 1, { reason: '' })));
await t('reset: signed by another device denied', assertFails(zero(o, 'owner2', 1)));
await t('reset: organizer resets', assertSucceeds(zero(o, 'owner', 1)));
await t('reset: history cannot be rewritten', assertFails(updateDoc(rz(o), { reason: 'autre' })));
for (const [who, d] of [['judge', j], ['reception', r], ['speaker', s]]) await t(`reset: ${who} reads history denied`, assertFails(getDoc(rz(d))));
await t('reset: organizer reads history', assertSucceeds(getDocs(collection(o, 'contests', cid, 'resets'))));
await t('reset: old mark waiting on a tablet denied', assertFails(setDoc(sheet(j), sc('s1'))));
await t('reset: judge marks again', assertSucceeds(setDoc(sheet(j), { ...sc('s1'), round: 1 })));
await t('reset: organizer resets again', assertSucceeds(zero(o, 'owner', 2, {}, 'z2')));
await t('reset: mark of the previous round denied', assertFails(setDoc(sheet(j), { ...sc('s1'), round: 1 })));

// 14. parcours : préparation, passage, dégustation à une table à part
await updateDoc(doc(o, 'contests', cj), {
  tables: [{ id: 't1' }, { id: 't2' }], tastingTables: [{ id: 'd1' }, { id: 'd2' }], flow: { clock: 1, last: 2, roles: { rp: 0, rt: 2 }, manual: {} }, resultsPublished: false, status: 'live',
  placements: { 'prep|r1': 'B', 't1|r1': 'B', 't2|r1': 'B', 'd1|s9': 'A', 't1|s1': 'R' }, pastPlacements: {}, tableSeats: ['r1'], clockSeats: ['s1'],
  penaltyRights: { regle: { seats: ['r1', 's9'], points: 20 } },
});
const way = (d) => doc(d, 'contests', cj, 'participants', 'way');
const setWay = (x) => setDoc(way(o), { id: 'way', name: 'W', bib: 90, status: 'arrived', tableId: null, startedAt: null, endedAt: null, arrivedAt: 1, ...x });
const grade = (d, tableId, seatId, judgeId, roleId) => {
  const id = `way_${tableId}_${seatId}`;
  const w = writeBatch(d);
  w.set(doc(d, 'contests', cj, 'scores', id), { id, participantId: 'way', tableId, seatId, roleId, judgeId, judgeName: judgeId, values: {}, points: 1, submittedAt: 1 });
  w.set(doc(d, 'contests', cj, 'scored', id), { id, participantId: 'way', tableId, seatId, judgeId, judgeName: judgeId });
  return w.commit();
};
const enter = (d, prepAt = 5, prepSeat = 'r1', extra = {}) => updateDoc(way(d), { prepAt, prepSeat, ...extra });
await setWay({ status: 'registered', arrivedAt: null });
await t('prep: not arrived yet denied', assertFails(enter(jb)));
await setWay({});
await t('prep: mark before entering denied', assertFails(grade(jb, 'prep', 'r1', 'B', 'rp')));
await t('prep: another judge lets in denied', assertFails(enter(ja, 5, 's9')));
await t('prep: another judge borrows the seat denied', assertFails(enter(ja)));
await t('prep: judge lets in and changes the status denied', assertFails(enter(jb, 5, 'r1', { status: 'ongoing' })));
await t('prep: prep judge lets in', assertSucceeds(enter(jb)));
await t('prep: judge cancels the entry', assertSucceeds(enter(jb, null)));
await t('prep: judge lets in again', assertSucceeds(enter(jb, 6)));
await t('prep: mark before the table and the clock', assertSucceeds(grade(jb, 'prep', 'r1', 'B', 'rp')));
await t('prep: another judge marks for it denied', assertFails(grade(ja, 'prep', 'r1', 'A', 'rp')));
await t('tasting: mark before the start denied', assertFails(grade(ja, 'd1', 's9', 'A', 'rt')));
const place = (d, x) => updateDoc(way(d), { tableBy: 'prep|r1', ...x });
await t('tables: prep judge gives both at once', assertSucceeds(place(jb, { tableId: 't1', tasteId: 'd2' })));
await t('tables: other judge denied', assertFails(updateDoc(way(ja), { tableBy: 'd1|s9', tasteId: 'd1' })));
await t('tables: erasing the tasting table denied', assertFails(place(jb, { tasteId: null })));
await t('oven: clock judge starts', assertSucceeds(updateDoc(way(jr), { status: 'ongoing', tableId: 't1', startedAt: 10, endedAt: null, autoEnded: false, noAutoEnd: false, clockSeat: 's1' })));
await t('tasting: mark while the clock runs denied', assertFails(grade(ja, 'd1', 's9', 'A', 'rt')));
await t('prep: entry after the start denied', assertFails(enter(jb, 20)));
await t('prep: late mark while the clock runs', assertSucceeds(grade(jb, 'prep', 'r1', 'B', 'rp')));
await t('tables: oven changed after the start denied', assertFails(place(jb, { tableId: 't2' })));
await t('tables: tasting table changed while cooking', assertSucceeds(place(jb, { tasteId: 'd1' })));
await t('oven: judge marks', assertSucceeds(grade(jr, 't1', 's1', 'R', 'rf')));
await t('oven: clock judge stops', assertSucceeds(updateDoc(way(jr), { status: 'done', endedAt: 30, autoEnded: false, clockSeat: 's1' })));
await t('tasting: mark after the stop', assertSucceeds(grade(ja, 'd1', 's9', 'A', 'rt')));
await t('tasting: seat of another table denied', assertFails(grade(ja, 'd2', 's9', 'A', 'rt')));
const flag = (d, id, seatId, judgeId) => setDoc(doc(d, 'contests', cj, 'penalties', id), { id, participantId: 'way', kind: 'points', name: 'Règle', points: 20, reason: 'x', at: 1, typeId: 'regle', seatId, judgeId, judgeName: judgeId });
await t('penalty: tasting judge at the chosen table', assertSucceeds(flag(ja, 'w1', 's9', 'A')));
await t('penalty: prep judge', assertSucceeds(flag(jb, 'w2', 'r1', 'B')));
await updateDoc(way(o), { tasteId: 'd2' });
await t('penalty: tasting judge of another table denied', assertFails(flag(ja, 'w3', 's9', 'A')));
await updateDoc(way(o), { tasteId: 'd1' });

// 15. suppression d'un participant
const drop = (d, uid, extra = {}) => {
  const w = writeBatch(d);
  w.set(doc(d, 'contests', cj, 'resets', 'del'), { id: 'del', participantId: 'way', uid, device: '1', at: 1, reason: 'Sans motif', marks: [], penalties: [], clock: null, deleted: { bib: 90, name: 'W' }, ...extra });
  w.delete(doc(d, 'contests', cj, 'scores', 'way_d1_s9'));
  w.delete(doc(d, 'contests', cj, 'scored', 'way_d1_s9'));
  w.delete(way(d));
  return w.commit();
};
for (const [who, d, uid] of [['judge', ja, 'uA'], ['stranger', x, 'stranger']]) await t(`delete: ${who} denied`, assertFails(drop(d, uid)));
await t('delete: reception deletes a participant denied', assertFails(deleteDoc(doc(r, 'contests', cid, 'participants', 'p1'))));
await t('delete: organizer deletes with the history', assertSucceeds(drop(o, 'owner')));
await t('delete: mark waiting on a tablet denied', assertFails(grade(ja, 'd1', 's9', 'A', 'rt')));
await t('delete: judge cannot erase history', assertFails(deleteDoc(doc(ja, 'contests', cj, 'resets', 'del'))));
await t('delete: history cannot be rewritten', assertFails(updateDoc(doc(o, 'contests', cj, 'resets', 'del'), { reason: 'autre' })));
await t('delete: organizer erases the history', assertSucceeds(deleteDoc(doc(o, 'contests', cj, 'resets', 'del'))));
await t('delete: mark waiting on a tablet still denied', assertFails(grade(ja, 'd1', 's9', 'A', 'rt')));

// 16. ordre des étapes choisi par l'organisateur : hygiène, préparation, chrono, pizza, puis cuisine
const steps5 = { clock: 2, last: 4, roles: { rh: 0, rp: 1, rf: 2, rt: 3, rc: 4 }, manual: {} };
const setFlow = (x = {}) => updateDoc(doc(o, 'contests', cj), { flow: { ...steps5, ...x }, resultsPublished: false });
const openStep = (d, step, extra = {}) => updateDoc(way(d), { step, ...extra });
await setFlow();
await setWay({});
await t('steps: opening before the entry denied', assertFails(openStep(jb, 1)));
await assertSucceeds(enter(jb));
await t('steps: second step before the first denied', assertFails(grade(jb, 'prep', 'r1', 'B', 'rp')));
await t('steps: first step', assertSucceeds(grade(jb, 'prep', 'r1', 'B', 'rh')));
await t('steps: jumping two steps denied', assertFails(openStep(jb, 2)));
await t('steps: reception opens a step denied', assertFails(updateDoc(doc(r, 'contests', cid, 'participants', 'p2'), { step: 1 })));
await t('steps: next step with another field denied', assertFails(openStep(jb, 1, { bib: 3 })));
await t('steps: a judge tablet opens the next one', assertSucceeds(openStep(jb, 1)));
await t('steps: a second tablet at the same time', assertSucceeds(openStep(ja, 1)));
await t('steps: second step is open', assertSucceeds(grade(jb, 'prep', 'r1', 'B', 'rp')));
await t('steps: a judge skips the clock denied', assertFails(openStep(jb, 2)));
await updateDoc(way(o), { tableId: 't1', tasteId: 'd1' });
await t('steps: clock starts', assertSucceeds(updateDoc(way(jr), { status: 'ongoing', tableId: 't1', startedAt: 10, endedAt: null, autoEnded: false, noAutoEnd: false, clockSeat: 's1' })));
await t('steps: opening while the clock runs denied', assertFails(openStep(ja, 3)));
await t('steps: clock stops', assertSucceeds(updateDoc(way(jr), { status: 'done', endedAt: 30, autoEnded: false, clockSeat: 's1' })));
await t('steps: last step before pizza denied', assertFails(grade(jr, 't1', 's1', 'R', 'rc')));
await t('steps: pizza first', assertSucceeds(grade(ja, 'd1', 's9', 'A', 'rt')));
await t('steps: beyond the last step denied', assertFails(openStep(ja, 5)));
await setFlow({ manual: { 3: ['s9'] } });
await t('steps: by hand, without a seat denied', assertFails(openStep(ja, 4)));
await t('steps: by hand, another judge denied', assertFails(openStep(jr, 4, { stepBy: 't1|s1' })));
await t('steps: by hand, borrowed seat denied', assertFails(openStep(jr, 4, { stepBy: 'd1|s9' })));
await t('steps: by hand, chosen judge', assertSucceeds(openStep(ja, 4, { stepBy: 'd1|s9' })));
await t('steps: going back denied', assertFails(openStep(ja, 3, { stepBy: 'd1|s9' })));
await t('steps: last step is open', assertSucceeds(grade(jr, 't1', 's1', 'R', 'rc')));
await t('steps: organizer moves anyone', assertSucceeds(openStep(o, 3)));
await updateDoc(way(o), { status: 'withdrawn' });
await t('steps: judge moves a withdrawn candidate denied', assertFails(openStep(ja, 4, { stepBy: 'd1|s9' })));

console.log(`\n${ok} pass, ${ko} fail`);
await env.cleanup();
process.exit(ko ? 1 : 0);
