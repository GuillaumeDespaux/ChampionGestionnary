import AsyncStorage from '@react-native-async-storage/async-storage';
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, signInAnonymously } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  initializeFirestore,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type Firestore,
  type Query,
  DocumentReference,
} from 'firebase/firestore';

import type { Backend, ScoreFilter, Unsubscribe } from './backend';
import { membershipFromCode, sortParticipants } from './backend';
import type { AccessCode, Contest, Membership, NewContest, NewParticipant, Participant, Score } from './types';
import { newId } from './types';

export interface FirebaseSettings {
  apiKey: string;
  projectId: string;
  appId: string;
  authDomain?: string;
}

interface WriteOp {
  kind: 'set' | 'update' | 'delete';
  /** Chemin du document, ex. ['contests', 'abc', 'scores', 'p1_t1_s1']. */
  path: string[];
  data?: DocumentData;
}

/** Une écriture (ou un lot atomique) en attente, gardée sur la tablette jusqu'à confirmation du serveur. */
interface PendingOp {
  id: string;
  ops: WriteOp[];
  at: number;
}

/** Erreurs définitives : inutile de réessayer, on retire l'écriture de la file. */
const FATAL_CODES = new Set(['not-found', 'permission-denied', 'invalid-argument', 'failed-precondition']);

/**
 * Firestore :
 *   joinCodes/{code}                         code d'accès (lisible un par un, jamais listable)
 *   contests/{contestId}
 *   contests/{contestId}/members/{uid}       rôle de chaque appareil connecté (vérifié par les règles)
 *   contests/{contestId}/codes/{code}        copie des codes, visible par l'organisateur
 *   contests/{contestId}/participants/{id}
 *   contests/{contestId}/scores/{participantId_tableId_seatId}
 * Les droits de chaque rôle sont imposés par firestore.rules, pas seulement par l'écran.
 */
export class FirebaseBackend implements Backend {
  readonly kind = 'firebase' as const;
  private app: FirebaseApp;
  private db: Firestore;
  private uid: string | null = null;
  /** Résolu quand la connexion anonyme est faite : null si OK, sinon le message d'erreur. */
  readonly authReady: Promise<string | null>;
  /** Résolu quand les accès mémorisés ont été réenregistrés pour ce compte anonyme. */
  private membersReady: Promise<void>;
  private resolveMembers!: () => void;

  /*
   * File d'attente hors ligne (« outbox »).
   * Chaque écriture est d'abord enregistrée sur l'appareil (AsyncStorage, qui est une base SQLite
   * sur Android), puis envoyée à Firestore. Elle n'est supprimée de l'appareil que lorsque le serveur
   * l'a confirmée. Si le Wi-Fi ou Internet tombe, ou si la tablette redémarre, les écritures restent
   * en mémoire et repartent automatiquement au retour du réseau / au prochain lancement.
   */
  private outbox: PendingOp[] = [];
  private outboxKey: string;
  private outboxReady: Promise<void>;
  private pendingListeners = new Set<(n: number) => void>();
  private disposed = false;

  constructor(settings: FirebaseSettings) {
    this.app = initializeApp(
      {
        apiKey: settings.apiKey,
        projectId: settings.projectId,
        appId: settings.appId,
        authDomain: settings.authDomain || `${settings.projectId}.firebaseapp.com`,
      },
      `championnat-${Date.now()}`,
    );
    // Le long-polling auto-détecté rend Firestore fiable sur React Native et sur les Wi-Fi de salle.
    this.db = initializeFirestore(this.app, { experimentalAutoDetectLongPolling: true });
    this.authReady = signInAnonymously(getAuth(this.app))
      .then((cred) => {
        this.uid = cred.user.uid;
        return null;
      })
      .catch((e: unknown) => (e instanceof Error ? e.message : String(e)));
    this.membersReady = new Promise((r) => (this.resolveMembers = r));

    this.outboxKey = `championnat.outbox.v2.${settings.projectId}`;
    this.outboxReady = AsyncStorage.getItem(this.outboxKey)
      .then((raw) => {
        this.outbox = raw ? JSON.parse(raw) : [];
      })
      .catch(() => undefined);
    // Au démarrage : renvoyer dans l'ordre ce qui n'avait pas été confirmé avant l'arrêt de l'app.
    Promise.all([this.outboxReady, this.membersReady]).then(() => {
      this.emitPending();
      this.outbox.forEach((op) => this.send(op));
    });
  }

  // ---------- Accès ----------

  private memberDoc(m: Membership) {
    return { role: m.role, code: m.code, tableId: m.tableId, seatId: m.seatId, joinedAt: Date.now() };
  }

  /**
   * Le compte anonyme change à chaque lancement : on réenregistre chaque accès mémorisé
   * (contests/{id}/members/{uid}). Les règles vérifient que le code existe et correspond au rôle.
   */
  setMemberships(list: Membership[]) {
    this.authReady
      .then(() =>
        Promise.all(
          list.map((m) =>
            setDoc(doc(this.db, 'contests', m.contestId, 'members', this.uid!), this.memberDoc(m)).catch((e) =>
              console.warn('Accès refusé', m.code, e),
            ),
          ),
        ),
      )
      .finally(() => this.resolveMembers());
  }

  async join(code: string) {
    await this.authReady;
    const snap = await getDoc(doc(this.db, 'joinCodes', code.toUpperCase()));
    if (!snap.exists()) return null;
    const m = membershipFromCode(snap.data() as AccessCode);
    await setDoc(doc(this.db, 'contests', m.contestId, 'members', this.uid!), this.memberDoc(m));
    return m;
  }

  // ---------- File d'attente ----------

  private emitPending() {
    this.pendingListeners.forEach((l) => l(this.outbox.length));
  }

  private persistOutbox() {
    return AsyncStorage.setItem(this.outboxKey, JSON.stringify(this.outbox)).catch(() => undefined);
  }

  /** Enregistre l'écriture sur l'appareil puis l'envoie. Rend la main tout de suite, même hors ligne. */
  private async write(ops: WriteOp[]) {
    await this.outboxReady;
    const op: PendingOp = { id: newId(), ops, at: Date.now() };
    this.outbox.push(op);
    await this.persistOutbox();
    this.emitPending();
    this.send(op);
  }

  private ref(path: string[]): DocumentReference {
    return doc(this.db, path[0], ...path.slice(1));
  }

  /** La promesse Firestore ne se résout qu'à la confirmation du serveur : alors seulement on efface. */
  private async send(op: PendingOp) {
    await this.membersReady; // sinon les règles refuseraient l'écriture
    try {
      if (op.ops.length === 1) {
        const w = op.ops[0];
        if (w.kind === 'set') await setDoc(this.ref(w.path), w.data!);
        else if (w.kind === 'update') await updateDoc(this.ref(w.path), w.data!);
        else await deleteDoc(this.ref(w.path));
      } else {
        const batch = writeBatch(this.db);
        for (const w of op.ops) {
          if (w.kind === 'set') batch.set(this.ref(w.path), w.data!);
          else if (w.kind === 'update') batch.update(this.ref(w.path), w.data!);
          else batch.delete(this.ref(w.path));
        }
        await batch.commit();
      }
    } catch (e) {
      const code = (e as { code?: string }).code ?? '';
      if (!FATAL_CODES.has(code)) return; // erreur réseau : on garde, ça repartira
      console.warn('Écriture abandonnée', op, e);
    }
    if (this.disposed) return;
    this.outbox = this.outbox.filter((o) => o.id !== op.id);
    await this.persistOutbox();
    this.emitPending();
  }

  watchPending(cb: (count: number) => void) {
    this.pendingListeners.add(cb);
    cb(this.outbox.length);
    return () => {
      this.pendingListeners.delete(cb);
    };
  }

  // ---------- Lectures en direct ----------

  /** Attend que les accès soient en place, puis écoute ; réessaie si les règles refusent encore. */
  private listen<T>(target: DocumentReference | Query, map: (snap: any) => T, cb: (v: T) => void): Unsubscribe {
    let unsub: Unsubscribe | null = null;
    let stopped = false;
    let tries = 0;
    const start = () => {
      if (stopped) return;
      const onError = (err: { code?: string }) => {
        console.warn('listen', err);
        if (err.code === 'permission-denied' && tries++ < 5) setTimeout(start, 2000 * tries);
      };
      unsub =
        target instanceof DocumentReference
          ? onSnapshot(target, (s) => cb(map(s)), onError)
          : onSnapshot(target, (s) => cb(map(s)), onError);
    };
    this.membersReady.then(start);
    return () => {
      stopped = true;
      unsub?.();
    };
  }

  watchContest(id: string, cb: (c: Contest | null) => void) {
    return this.listen(doc(this.db, 'contests', id), (s) => (s.exists() ? (s.data() as Contest) : null), cb);
  }

  watchParticipants(contestId: string, cb: (p: Participant[]) => void) {
    return this.listen(
      collection(this.db, 'contests', contestId, 'participants'),
      (s) => sortParticipants(s.docs.map((d: { data: () => Participant }) => d.data())),
      cb,
    );
  }

  watchScores(contestId: string, cb: (s: Score[]) => void, filter?: ScoreFilter) {
    const col = collection(this.db, 'contests', contestId, 'scores');
    const q = filter ? query(col, where('tableId', '==', filter.tableId), where('seatId', '==', filter.seatId)) : col;
    return this.listen(q, (s) => s.docs.map((d: { data: () => Score }) => d.data()), cb);
  }

  watchCodes(contestId: string, cb: (c: AccessCode[]) => void) {
    return this.listen(
      collection(this.db, 'contests', contestId, 'codes'),
      (s) => s.docs.map((d: { data: () => AccessCode }) => d.data()),
      cb,
    );
  }

  // ---------- Écritures ----------

  private codeOps(codes: AccessCode[]): WriteOp[] {
    return codes.flatMap((c) => [
      { kind: 'set' as const, path: ['joinCodes', c.code], data: c },
      { kind: 'set' as const, path: ['contests', c.contestId, 'codes', c.code], data: c },
    ]);
  }

  async createContest(data: NewContest, makeCodes: (contestId: string) => AccessCode[]) {
    const err = await this.authReady;
    if (err) throw new Error(`Connexion Firebase impossible : ${err}`);
    const id = newId();
    const codes = makeCodes(id);
    const m = membershipFromCode(codes.find((c) => c.role === 'organizer')!);
    // Lot atomique : concours + accès organisateur de cet appareil + codes.
    await this.write([
      { kind: 'set', path: ['contests', id], data: { ...data, id, ownerUid: this.uid, createdAt: Date.now() } },
      { kind: 'set', path: ['contests', id, 'members', this.uid!], data: this.memberDoc(m) },
      ...this.codeOps(codes),
    ]);
    return m;
  }

  async updateContest(id: string, patch: Partial<Contest>) {
    await this.write([{ kind: 'update', path: ['contests', id], data: patch }]);
  }

  async deleteContest(id: string) {
    await this.membersReady;
    const batch = writeBatch(this.db);
    for (const name of ['participants', 'scores', 'codes'] as const) {
      const snap = await getDocs(collection(this.db, 'contests', id, name));
      snap.docs.forEach((d) => {
        batch.delete(d.ref);
        if (name === 'codes') batch.delete(doc(this.db, 'joinCodes', d.id));
      });
    }
    batch.delete(doc(this.db, 'contests', id));
    await batch.commit();
  }

  async addCodes(_contestId: string, codes: AccessCode[]) {
    await this.write(this.codeOps(codes));
  }

  async deleteCode(contestId: string, code: string) {
    await this.write([
      { kind: 'delete', path: ['joinCodes', code] },
      { kind: 'delete', path: ['contests', contestId, 'codes', code] },
    ]);
  }

  async addParticipant(contestId: string, data: NewParticipant) {
    const id = newId();
    const p: Participant = { ...data, id, status: 'registered', arrivedAt: null, startedAt: null, endedAt: null };
    await this.write([{ kind: 'set', path: ['contests', contestId, 'participants', id], data: p }]);
    return id;
  }

  async updateParticipant(contestId: string, id: string, patch: Partial<Participant>) {
    await this.write([{ kind: 'update', path: ['contests', contestId, 'participants', id], data: patch }]);
  }

  async deleteParticipant(contestId: string, id: string) {
    await this.write([{ kind: 'delete', path: ['contests', contestId, 'participants', id] }]);
  }

  async submitScore(contestId: string, score: Score) {
    await this.write([{ kind: 'set', path: ['contests', contestId, 'scores', score.id], data: score }]);
  }

  dispose() {
    this.disposed = true;
    this.pendingListeners.clear();
    deleteApp(this.app).catch(() => undefined);
  }
}
