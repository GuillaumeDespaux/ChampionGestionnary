import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, writeBatch, collection, getDocs, query, where, updateDoc } from 'firebase/firestore';
import fs from 'fs';
const env = await initializeTestEnvironment({ projectId: 'demo-champ', firestore: { rules: fs.readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'), host: '127.0.0.1', port: 8085 } });
const db = (uid) => env.authenticatedContext(uid).firestore();
const cid = 'c1';
const code = (c, role, tableId = null, seatId = null) => ({ code: c, contestId: cid, role, tableId, seatId, label: role, createdAt: 1 });
const codes = [code('ORG111', 'organizer'), code('REC111', 'reception'), code('SPK111', 'speaker'), code('PUB111', 'public'), code('JUD111', 'judge', 't1', 's1'), code('JUD222', 'judge', 't1', 's2')];
const mem = (c) => ({ role: c.role, code: c.code, tableId: c.tableId, seatId: c.seatId, joinedAt: 1 });
let ok = 0, ko = 0;
const t = async (name, p) => { try { await p; console.log('PASS', name); ok++; } catch (e) { console.log('FAIL', name, e.message?.slice(0, 120)); ko++; } };

// 1. création atomique
const o = db('owner');
const b = writeBatch(o);
b.set(doc(o, 'contests', cid), { id: cid, name: 'X', ownerUid: 'owner' });
b.set(doc(o, 'contests', cid, 'members', 'owner'), mem(codes[0]));
for (const c of codes) { b.set(doc(o, 'joinCodes', c.code), c); b.set(doc(o, 'contests', cid, 'codes', c.code), c); }
await t('owner creates contest batch', assertSucceeds(b.commit()));
await t('owner adds participant', assertSucceeds(setDoc(doc(o, 'contests', cid, 'participants', 'p1'), { id: 'p1', name: 'A' })));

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
console.log(`\n${ok} pass, ${ko} fail`);
await env.cleanup();
process.exit(ko ? 1 : 0);
