import AsyncStorage from '@react-native-async-storage/async-storage';
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, signInAnonymously } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  initializeFirestore,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  type DocumentData,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';

import type { Backend } from './backend';
import { sortParticipants } from './backend';
import type { Contest, NewContest, NewParticipant, Participant, Score } from './types';
import { newId } from './types';

export interface FirebaseSettings {
  apiKey: string;
  projectId: string;
  appId: string;
  authDomain?: string;
}

/** Une écriture en attente, gardée sur la tablette jusqu'à confirmation du serveur. */
interface PendingOp {
  id: string;
  kind: 'set' | 'update' | 'delete';
  /** Chemin du document, ex. ['contests', 'abc', 'scores', 'p1_t1_1']. */
  path: string[];
  data?: DocumentData;
  at: number;
}

/** Erreurs définitives : inutile de réessayer, on retire l'écriture de la file. */
const FATAL_CODES = new Set(['not-found', 'permission-denied', 'invalid-argument', 'failed-precondition']);

/**
 * Firestore :
 *   contests/{contestId}
 *   contests/{contestId}/participants/{participantId}
 *   contests/{contestId}/scores/{participantId_tableId_slot}
 * onSnapshot pousse chaque modification à tous les appareils connectés en < 1 s.
 */
export class FirebaseBackend implements Backend {
  readonly kind = 'firebase' as const;
  private app: FirebaseApp;
  private db: Firestore;
  /** Résolu quand la connexion anonyme est faite (ou a échoué : on tente quand même). */
  readonly authReady: Promise<string | null>;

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
      .then(() => null)
      .catch((e: unknown) => (e instanceof Error ? e.message : String(e)));

    this.outboxKey = `championnat.outbox.${settings.projectId}`;
    this.outboxReady = AsyncStorage.getItem(this.outboxKey)
      .then((raw) => {
        this.outbox = raw ? JSON.parse(raw) : [];
      })
      .catch(() => undefined);
    // Au démarrage : renvoyer dans l'ordre ce qui n'avait pas été confirmé avant l'arrêt de l'app.
    Promise.all([this.outboxReady, this.authReady]).then(() => {
      this.emitPending();
      this.outbox.forEach((op) => this.send(op));
    });
  }

  private emitPending() {
    this.pendingListeners.forEach((l) => l(this.outbox.length));
  }

  private persistOutbox() {
    return AsyncStorage.setItem(this.outboxKey, JSON.stringify(this.outbox)).catch(() => undefined);
  }

  /** Enregistre l'écriture sur l'appareil puis l'envoie. Rend la main tout de suite, même hors ligne. */
  private async write(kind: PendingOp['kind'], path: string[], data?: DocumentData) {
    await this.outboxReady;
    const op: PendingOp = { id: newId(), kind, path, data, at: Date.now() };
    this.outbox.push(op);
    await this.persistOutbox();
    this.emitPending();
    this.send(op);
  }

  /** La promesse Firestore ne se résout qu'à la confirmation du serveur : alors seulement on efface. */
  private async send(op: PendingOp) {
    await this.authReady; // évite un refus des règles si la connexion anonyme n'est pas encore faite
    const ref = doc(this.db, op.path[0], ...op.path.slice(1));
    try {
      if (op.kind === 'set') await setDoc(ref, op.data!);
      else if (op.kind === 'update') await updateDoc(ref, op.data!);
      else await deleteDoc(ref);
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

  private contestRef(id: string) {
    return doc(this.db, 'contests', id);
  }

  private sub(contestId: string, name: 'participants' | 'scores') {
    return collection(this.db, 'contests', contestId, name);
  }

  watchContests(cb: (c: Contest[]) => void) {
    return onSnapshot(
      query(collection(this.db, 'contests'), orderBy('createdAt', 'desc')),
      (snap) => cb(snap.docs.map((d) => d.data() as Contest)),
      (err) => console.warn('watchContests', err),
    );
  }

  watchContest(id: string, cb: (c: Contest | null) => void) {
    return onSnapshot(
      this.contestRef(id),
      (snap) => cb(snap.exists() ? (snap.data() as Contest) : null),
      (err) => console.warn('watchContest', err),
    );
  }

  watchParticipants(contestId: string, cb: (p: Participant[]) => void) {
    return onSnapshot(
      this.sub(contestId, 'participants'),
      (snap) => cb(sortParticipants(snap.docs.map((d) => d.data() as Participant))),
      (err) => console.warn('watchParticipants', err),
    );
  }

  watchScores(contestId: string, cb: (s: Score[]) => void) {
    return onSnapshot(
      this.sub(contestId, 'scores'),
      (snap) => cb(snap.docs.map((d) => d.data() as Score)),
      (err) => console.warn('watchScores', err),
    );
  }

  async createContest(data: NewContest) {
    const id = newId();
    await this.write('set', ['contests', id], { ...data, id, createdAt: Date.now() });
    return id;
  }

  async updateContest(id: string, patch: Partial<Contest>) {
    await this.write('update', ['contests', id], patch);
  }

  async deleteContest(id: string) {
    const batch = writeBatch(this.db);
    for (const name of ['participants', 'scores'] as const) {
      const snap = await getDocs(this.sub(id, name));
      snap.docs.forEach((d) => batch.delete(d.ref));
    }
    batch.delete(this.contestRef(id));
    await batch.commit();
  }

  async addParticipant(contestId: string, data: NewParticipant) {
    const id = newId();
    const p: Participant = {
      ...data,
      id,
      status: 'registered',
      arrivedAt: null,
      startedAt: null,
      endedAt: null,
    };
    await this.write('set', ['contests', contestId, 'participants', id], p);
    return id;
  }

  async updateParticipant(contestId: string, id: string, patch: Partial<Participant>) {
    await this.write('update', ['contests', contestId, 'participants', id], patch);
  }

  async deleteParticipant(contestId: string, id: string) {
    await this.write('delete', ['contests', contestId, 'participants', id]);
  }

  async submitScore(contestId: string, score: Score) {
    await this.write('set', ['contests', contestId, 'scores', score.id], score);
  }

  dispose() {
    this.disposed = true;
    this.pendingListeners.clear();
    deleteApp(this.app).catch(() => undefined);
  }
}
