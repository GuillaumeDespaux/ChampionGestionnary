import AsyncStorage from '@react-native-async-storage/async-storage';
import { deleteApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
// @ts-expect-error getReactNativePersistence n'est typé que dans la version React Native de Firebase Auth, celle que Metro utilise.
import { connectAuthEmulator, getReactNativePersistence, initializeAuth, signInAnonymously } from 'firebase/auth';
import { addNetworkStateListener, getNetworkStateAsync } from 'expo-network';
import {
  collection,
  connectFirestoreEmulator,
  deleteDoc,
  disableNetwork,
  doc,
  enableNetwork,
  getDoc,
  getDocFromServer,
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

import type { Backend, BackendEvents, Connection, ScoreFilter, Unsubscribe } from './backend';
import { membershipFromCode, sortParticipants, strongest } from './backend';
import { getDeviceName } from './device';
import { DiskCache, withPending, type Docs, type PendingWrite } from './offline';
import type {
  AccessCode,
  BlockedDevice,
  Contest,
  Device,
  Membership,
  NewContest,
  NewParticipant,
  OrgCall,
  Participant,
  Penalty,
  PlacementChange,
  Score,
  ScoreChange,
  MarksReset,
  ScoredMark,
} from './types';
import { newId } from './types';
import { APP_VERSION } from './version';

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

const HEARTBEAT = 120_000;
const HEARTBEAT_LOST = 15_000;

/** Erreurs définitives : inutile de réessayer, on retire l'écriture de la file. */
const FATAL_CODES = new Set(['not-found', 'permission-denied', 'invalid-argument', 'failed-precondition']);

/**
 * Firestore :
 *   joinCodes/{code}                         code d'accès (lisible un par un, jamais listable)
 *   creatorCodes/{code}                      codes créateur, écrits dans la console Firebase, illisibles par l'app
 *   creators/{uid}                           appareils qui ont donné un code créateur
 *   contests/{contestId}
 *   contests/{contestId}/members/{uid}       rôle de chaque appareil connecté (vérifié par les règles)
 *   contests/{contestId}/codes/{code}        copie des codes, visible par l'organisateur
 *   contests/{contestId}/participants/{id}
 *   contests/{contestId}/scores/{participantId_tableId_seatId}
 *   contests/{contestId}/scored/{même id}    « ce siège a déjà noté », sans la note (lisible par tous les membres)
 *   contests/{contestId}/placementLog/{id}   historique des changements de juge (organisateur)
 *   contests/{contestId}/calls/{uid}         appel à l'organisation, un seul par appareil (lu par lui et l'organisateur)
 *   contests/{contestId}/callLog/{uid_at}    appels terminés (organisateur)
 *   contests/{contestId}/blocked/{uid}       appareils bloqués (organisateur)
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
  private events: BackendEvents | null = null;
  private memberships: Membership[] = [];
  /** Écoute de ma propre fiche d'accès, par concours. */
  private memberWatch = new Map<string, Unsubscribe>();

  /** Dernières données connues, pour un démarrage sans réseau. */
  private cache: DiskCache;
  private outboxListeners = new Set<() => void>();

  /** La tablette a un réseau (null = pas encore su) / le serveur a répondu (null = pas encore). */
  private hasNetwork: boolean | null = null;
  private serverReached: boolean | null = null;
  private lostTimer: ReturnType<typeof setTimeout> | null = null;
  private connectionListeners = new Set<(s: Connection) => void>();
  private stopNetwork: () => void;
  private heartbeat: ReturnType<typeof setTimeout> | null = null;

  constructor(settings: FirebaseSettings) {
    // Nom fixe : le compte anonyme est mémorisé sous ce nom et reste le même à chaque lancement.
    const appName = `championnat-${settings.projectId}`;
    getApps()
      .filter((a) => a.name === appName)
      .forEach((a) => deleteApp(a).catch(() => undefined));
    this.app = initializeApp(
      {
        apiKey: settings.apiKey,
        projectId: settings.projectId,
        appId: settings.appId,
        authDomain: settings.authDomain || `${settings.projectId}.firebaseapp.com`,
      },
      appName,
    );
    // Le long-polling auto-détecté rend Firestore fiable sur React Native et sur les Wi-Fi de salle.
    this.db = initializeFirestore(this.app, { experimentalAutoDetectLongPolling: true });
    const auth = initializeAuth(this.app, { persistence: getReactNativePersistence(AsyncStorage) });
    // Développement seulement : EXPO_PUBLIC_FIREBASE_EMULATOR=10.0.2.2 vise les émulateurs Firebase du PC.
    const emulator = process.env.EXPO_PUBLIC_FIREBASE_EMULATOR;
    if (__DEV__ && emulator) {
      connectFirestoreEmulator(this.db, emulator, 8085);
      connectAuthEmulator(auth, `http://${emulator}:9099`, { disableWarnings: true });
    }
    this.authReady = signInAnonymously(auth)
      .then((cred) => {
        this.uid = cred.user.uid;
        return null;
      })
      .catch((e: unknown) => (e instanceof Error ? e.message : String(e)));
    this.membersReady = new Promise((r) => (this.resolveMembers = r));

    this.cache = new DiskCache(`championnat.cache.${settings.projectId}`);
    const sub = addNetworkStateListener((s) => this.setNetwork(s.isConnected !== false));
    this.stopNetwork = () => sub.remove();
    getNetworkStateAsync()
      .then((s) => this.setNetwork(s.isConnected !== false))
      .catch(() => undefined);

    this.beat();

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

  // ---------- État de la connexion ----------

  private connection(): Connection {
    if (this.hasNetwork === false || this.serverReached === false) return 'offline';
    return this.serverReached === null && this.memberWatch.size > 0 ? 'connecting' : 'online';
  }

  private emitConnection() {
    const s = this.connection();
    this.connectionListeners.forEach((l) => l(s));
  }

  /** Prévenir Firestore tout de suite : sinon il met jusqu'à une minute à voir la coupure ou le retour. */
  private setNetwork(on: boolean) {
    if (this.disposed || this.hasNetwork === on) return;
    const first = this.hasNetwork === null;
    this.hasNetwork = on;
    if (!on) disableNetwork(this.db).catch(() => undefined);
    else if (!first) enableNetwork(this.db).catch(() => undefined);
    this.emitConnection();
  }

  private setServerReached(ok: boolean) {
    if (this.lostTimer) clearTimeout(this.lostTimer);
    this.lostTimer = null;
    if (ok) {
      this.serverReached = true;
      this.emitConnection();
      return;
    }
    // Une micro-coupure ne doit pas faire clignoter l'en-tête.
    this.lostTimer = setTimeout(() => {
      this.serverReached = false;
      this.emitConnection();
    }, 3000);
  }

  /**
   * Wi-Fi allumé mais sans Internet : ni Android ni Firestore ne le signalent quand il ne se passe rien.
   * Une petite lecture de contrôle toutes les 2 minutes (15 s pendant une coupure) : ~30 lectures par heure et par tablette.
   */
  private beat() {
    const wait = this.serverReached === false ? HEARTBEAT_LOST : HEARTBEAT;
    this.heartbeat = setTimeout(async () => {
      const cid = [...this.memberWatch.keys()][0];
      if (cid && this.uid && this.hasNetwork !== false) {
        const timeout = new Promise<false>((r) => setTimeout(() => r(false), 8000));
        const ok = await Promise.race([
          getDocFromServer(this.memberRef(cid)).then(
            () => true,
            // Un refus est quand même une réponse du serveur.
            (e: { code?: string }) => e.code === 'permission-denied',
          ),
          timeout,
        ]);
        if (this.disposed) return;
        if (!ok && this.serverReached !== false) {
          // Oblige Firestore à refaire sa connexion au lieu d'attendre sur l'ancienne.
          await disableNetwork(this.db).catch(() => undefined);
          if ((this.hasNetwork as boolean | null) !== false) await enableNetwork(this.db).catch(() => undefined);
        }
        this.setServerReached(ok);
      }
      if (!this.disposed) this.beat();
    }, wait);
  }

  watchConnection(cb: (s: Connection) => void) {
    this.connectionListeners.add(cb);
    cb(this.connection());
    return () => {
      this.connectionListeners.delete(cb);
    };
  }

  // ---------- Accès ----------

  setEvents(events: BackendEvents) {
    this.events = events;
  }

  private memberRef(contestId: string) {
    return doc(this.db, 'contests', contestId, 'members', this.uid!);
  }

  private async memberDoc(m: Membership) {
    const now = Date.now();
    return {
      role: m.role,
      code: m.code,
      judgeId: m.judgeId ?? null,
      tableId: m.tableId,
      seatId: m.seatId,
      device: await getDeviceName(),
      version: APP_VERSION,
      joinedAt: now,
      lastSeenAt: now,
    };
  }

  /**
   * Le compte anonyme est gardé sur l'appareil : sa fiche d'accès (contests/{id}/members/{uid}) aussi.
   * On ne la recrée jamais toute seule, sinon une tablette déconnectée par l'organisateur reviendrait au
   * lancement suivant. Seules exceptions : le compte a changé (mise à jour de l'app), ou l'accès le plus
   * fort de cet appareil a changé (un appareil n'a qu'un rôle par concours).
   */
  async setMemberships(list: Membership[]): Promise<Membership[]> {
    const err = await this.authReady;
    const before = this.memberships;
    this.memberships = list;
    // Accès retiré ou changé : les données gardées pour l'ancien rôle ne doivent pas rester sur la tablette.
    for (const cid of new Set(before.map((m) => m.contestId)))
      if (strongest(before, cid)?.code !== strongest(list, cid)?.code) this.cache.clear(cid);
    if (err || !this.uid) {
      this.resolveMembers();
      return list;
    }
    const uid = this.uid;
    const lost = new Set<string>();
    const contests = new Set([...before, ...list].map((m) => m.contestId));
    await Promise.all(
      [...contests].map(async (cid) => {
        const mine = strongest(list, cid);
        const previous = strongest(before, cid);
        if (!mine) {
          this.memberWatch.get(cid)?.();
          this.memberWatch.delete(cid);
          if (!this.memberWatch.size) this.serverReached = null;
          this.emitConnection();
          // Accès retiré sur l'appareil : on libère aussi sa place côté serveur.
          await deleteDoc(this.memberRef(cid)).catch(() => undefined);
          return;
        }
        if (mine.uid !== uid || (previous && previous.code !== mine.code)) {
          try {
            await setDoc(this.memberRef(cid), await this.memberDoc(mine));
          } catch (e) {
            console.warn('Accès refusé', e);
            lost.add(cid);
            return;
          }
        } else if (!previous) this.touch(cid);
        this.watchMember(cid);
      }),
    );
    this.resolveMembers();
    lost.forEach((cid) => this.events?.accessLost(cid));
    return list.filter((m) => !lost.has(m.contestId)).map((m) => ({ ...m, uid }));
  }

  /** Dernière activité de l'appareil. Une mise à jour ne recrée jamais une fiche supprimée. */
  private touch(contestId: string) {
    getDeviceName()
      .then((device) => updateDoc(this.memberRef(contestId), { lastSeenAt: Date.now(), device, version: APP_VERSION }))
      .catch(() => undefined);
  }

  deviceRenamed() {
    new Set(this.memberships.map((m) => m.contestId)).forEach((cid) => this.touch(cid));
  }

  /** Si l'organisateur supprime ma fiche, l'accès est retiré de l'appareil. */
  private watchMember(contestId: string) {
    if (this.memberWatch.has(contestId)) return;
    const check = async () => {
      // Une création de concours peut encore être en route : on revérifie auprès du serveur.
      await new Promise((r) => setTimeout(r, 1500));
      if (this.disposed || !this.memberWatch.has(contestId)) return;
      if (this.outbox.some((o) => o.ops.some((w) => w.path[1] === contestId && w.path[2] === 'members'))) return;
      const snap = await getDocFromServer(this.memberRef(contestId)).catch(() => null);
      if (snap && !snap.exists()) this.events?.accessLost(contestId);
    };
    this.memberWatch.set(
      contestId,
      onSnapshot(
        this.memberRef(contestId),
        { includeMetadataChanges: true },
        (s) => {
          this.setServerReached(!s.metadata.fromCache);
          if (!s.exists() && !s.metadata.fromCache) check();
        },
        () => undefined,
      ),
    );
  }

  deviceUid() {
    return this.uid;
  }

  async join(code: string) {
    const err = await this.authReady;
    if (err) throw new Error(`Connexion Firebase impossible : ${err}`);
    const snap = await getDoc(doc(this.db, 'joinCodes', code.toUpperCase()));
    if (!snap.exists()) return null;
    const m = membershipFromCode(snap.data() as AccessCode);
    // Un accès plus fort existe déjà ici : on ne l'affaiblit pas.
    const others = this.memberships.filter((x) => x.role !== m.role);
    if (strongest([m, ...others], m.contestId) === m) {
      try {
        await setDoc(this.memberRef(m.contestId), await this.memberDoc(m));
      } catch (e) {
        if ((e as { code?: string }).code === 'permission-denied')
          throw new Error("Cette tablette a été bloquée, ou ce code n'est plus valable. Vois avec l'organisateur.");
        throw e;
      }
    }
    return { ...m, uid: this.uid! };
  }

  // ---------- File d'attente ----------

  private emitPending() {
    this.pendingListeners.forEach((l) => l(this.outbox.length));
    this.outboxListeners.forEach((l) => l());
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

  private col(path: string[]) {
    return collection(this.db, path[0], ...path.slice(1));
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
      const score = op.ops.find((w) => w.path[2] === 'scores' && w.kind === 'set');
      if (score) this.events?.scoreRejected(score.data as Score);
      if (op.ops.some((w) => w.path[2] === 'calls' && w.kind === 'set')) this.events?.callRejected();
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
  private listen<T>(
    target: DocumentReference | Query,
    map: (snap: any) => T,
    cb: (v: T) => void,
    includeMetadataChanges = false,
  ): Unsubscribe {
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
          ? onSnapshot(target, { includeMetadataChanges }, (s) => cb(map(s)), onError)
          : onSnapshot(target, { includeMetadataChanges }, (s) => cb(map(s)), onError);
    };
    this.membersReady.then(start);
    return () => {
      stopped = true;
      unsub?.();
    };
  }

  /**
   * Comme `listen`, mais montre d'abord la dernière version gardée sur la tablette (avec les écritures en attente)
   * tant que le serveur n'a pas répondu. Sans réseau et sans copie, on ne sait rien : rien n'est affiché de faux.
   */
  private listenCached(
    contestId: string,
    name: string,
    path: string[],
    target: DocumentReference | Query,
    keep: (d: DocumentData, id: string) => boolean,
    cb: (docs: DocumentData[]) => void,
  ): Unsubscribe {
    let fromServer = false;
    let stopped = false;
    let known: Docs | null = null;
    let saving: ReturnType<typeof setTimeout> | null = null;
    const show = () => {
      if (fromServer || stopped) return;
      const docs = Object.entries(withPending(known ?? {}, path, this.outbox.flatMap((o) => o.ops)))
        .filter(([id, d]) => keep(d, id))
        .map(([, d]) => d);
      if (known || docs.length) cb(docs);
    };
    Promise.all([this.cache.read(contestId, name), this.outboxReady]).then(([docs]) => {
      known = docs;
      show();
    });
    this.outboxListeners.add(show);
    const stop = this.listen(
      target,
      (s) => s,
      (s) => {
        // Avant la première réponse du serveur, Firestore ne connaît que les écritures de cette tablette.
        if (!fromServer && s.metadata.fromCache) return;
        const unchanged = fromServer && s.docChanges && s.docChanges().length === 0;
        fromServer = true;
        if (unchanged) return;
        const list: { id: string; data: () => DocumentData }[] = s.docs ?? (s.exists() ? [s] : []);
        cb(list.map((d) => d.data()));
        if (saving) clearTimeout(saving);
        saving = setTimeout(() => {
          if (this.memberships.some((m) => m.contestId === contestId))
            this.cache.write(contestId, name, Object.fromEntries(list.map((d) => [d.id, d.data()])));
        }, 500);
      },
      true,
    );
    return () => {
      stopped = true;
      this.outboxListeners.delete(show);
      stop();
    };
  }

  watchContest(id: string, cb: (c: Contest | null) => void) {
    return this.listenCached(id, 'contest', ['contests'], doc(this.db, 'contests', id), (_, x) => x === id, (d) =>
      cb((d[0] as Contest) ?? null),
    );
  }

  watchParticipants(contestId: string, cb: (p: Participant[]) => void) {
    const path = ['contests', contestId, 'participants'];
    return this.listenCached(contestId, 'participants', path, this.col(path), () => true, (d) => cb(sortParticipants(d as Participant[])));
  }

  watchScores(contestId: string, cb: (s: Score[]) => void, filter?: ScoreFilter) {
    const path = ['contests', contestId, 'scores'];
    const col = this.col(path);
    const q = !filter
      ? col
      : 'judgeId' in filter
        ? query(col, where('judgeId', '==', filter.judgeId))
        : query(col, where('tableId', '==', filter.tableId), where('seatId', '==', filter.seatId));
    const name = !filter ? 'scores' : 'judgeId' in filter ? `scores.${filter.judgeId}` : `scores.${filter.tableId}.${filter.seatId}`;
    const mine = (d: DocumentData) =>
      !filter || ('judgeId' in filter ? d.judgeId === filter.judgeId : d.tableId === filter.tableId && d.seatId === filter.seatId);
    return this.listenCached(contestId, name, path, q, mine, (d) => cb(d as Score[]));
  }

  private watchList<T>(contestId: string, name: string, cb: (v: T[]) => void) {
    return this.listen(
      collection(this.db, 'contests', contestId, name),
      (s) => s.docs.map((d: { id: string; data: () => object }) => ({ uid: d.id, ...d.data() }) as T),
      cb,
    );
  }

  watchScored(contestId: string, cb: (m: ScoredMark[]) => void) {
    const path = ['contests', contestId, 'scored'];
    return this.listenCached(contestId, 'scored', path, this.col(path), () => true, (d) => cb(d as ScoredMark[]));
  }

  watchPlacementLog(contestId: string, cb: (l: PlacementChange[]) => void) {
    return this.watchList<PlacementChange>(contestId, 'placementLog', (l) => cb(l.sort((a, b) => b.at - a.at)));
  }

  watchDevices(contestId: string, cb: (d: Device[]) => void) {
    return this.watchList<Device>(contestId, 'members', cb);
  }

  watchBlocked(contestId: string, cb: (d: BlockedDevice[]) => void) {
    return this.watchList<BlockedDevice>(contestId, 'blocked', cb);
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

  /** Les règles ne laissent lire cette fiche que si son code créateur est toujours valable. */
  async isCreator() {
    const err = await this.authReady;
    if (err) throw new Error(`Connexion Firebase impossible : ${err}`);
    try {
      return (await getDocFromServer(doc(this.db, 'creators', this.uid!))).exists();
    } catch (e) {
      if ((e as { code?: string }).code === 'permission-denied') return false;
      throw new Error('Il faut Internet pour créer un concours. Vérifie la connexion de la tablette.');
    }
  }

  async becomeCreator(code: string) {
    const err = await this.authReady;
    if (err) throw new Error(`Connexion Firebase impossible : ${err}`);
    try {
      await setDoc(doc(this.db, 'creators', this.uid!), { code, at: Date.now() });
      return true;
    } catch (e) {
      if ((e as { code?: string }).code === 'permission-denied') return false;
      throw e;
    }
  }

  async createContest(data: NewContest, makeCodes: (contestId: string) => AccessCode[]) {
    const err = await this.authReady;
    if (err) throw new Error(`Connexion Firebase impossible : ${err}`);
    if (!(await this.isCreator())) throw new Error("Le code créateur de cette tablette n'est plus valable.");
    const id = newId();
    const codes = makeCodes(id);
    const m = membershipFromCode(codes.find((c) => c.role === 'organizer')!);
    // Lot atomique : concours + accès organisateur de cet appareil + codes.
    await this.write([
      { kind: 'set', path: ['contests', id], data: { ...data, id, ownerUid: this.uid, createdAt: Date.now() } },
      { kind: 'set', path: ['contests', id, 'members', this.uid!], data: await this.memberDoc(m) },
      ...this.codeOps(codes),
    ]);
    return { ...m, uid: this.uid! };
  }

  async updateContest(id: string, patch: Partial<Contest>) {
    await this.write([{ kind: 'update', path: ['contests', id], data: patch }]);
  }

  async deleteContest(id: string) {
    await this.membersReady;
    const base = `contests/${id}`;
    const refs: DocumentReference[] = [];
    // Les fiches d'accès en dernier, avec le concours : elles donnent le droit de supprimer le reste.
    for (const name of ['participants', 'scores', 'scored', 'penalties', 'scoreLog', 'resets', 'placementLog', 'blocked', 'calls', 'callLog', 'codes', 'members'] as const) {
      const snap = await getDocs(collection(this.db, base, name));
      snap.docs.forEach((d) => {
        refs.push(d.ref);
        if (name === 'codes') refs.push(doc(this.db, 'joinCodes', d.id));
      });
    }
    refs.push(doc(this.db, base));
    // Firestore limite un lot à 500 écritures.
    const last = refs.splice(-Math.min(refs.length, 400));
    for (let i = 0; i < refs.length; i += 400) {
      const part = writeBatch(this.db);
      refs.slice(i, i + 400).forEach((r) => part.delete(r));
      await part.commit();
    }
    const batch = writeBatch(this.db);
    last.forEach((r) => batch.delete(r));
    await batch.commit();
  }

  async addCodes(_contestId: string, codes: AccessCode[]) {
    await this.write(this.codeOps(codes));
  }

  async deleteCode(contestId: string, code: string) {
    // Les appareils entrés avec ce code sont déconnectés aussi (jamais celui-ci).
    const users = await getDocs(query(collection(this.db, 'contests', contestId, 'members'), where('code', '==', code)));
    await this.write([
      ...users.docs
        .filter((d) => d.id !== this.uid)
        .map((d) => ({ kind: 'delete' as const, path: ['contests', contestId, 'members', d.id] })),
      { kind: 'delete', path: ['joinCodes', code] },
      { kind: 'delete', path: ['contests', contestId, 'codes', code] },
    ]);
  }

  async changePlacements(contestId: string, patch: Partial<Contest>, log: PlacementChange[]) {
    await this.write([
      { kind: 'update', path: ['contests', contestId], data: patch },
      ...log.map((l) => ({ kind: 'set' as const, path: ['contests', contestId, 'placementLog', l.id], data: l })),
    ]);
  }

  async disconnect(contestId: string, devices: Device[], block?: BlockedDevice) {
    await this.write([
      ...devices.map((d) => ({ kind: 'delete' as const, path: ['contests', contestId, 'members', d.uid] })),
      ...(block ? [{ kind: 'set' as const, path: ['contests', contestId, 'blocked', block.uid], data: block }] : []),
    ]);
  }

  async unblock(contestId: string, uid: string) {
    await this.write([{ kind: 'delete', path: ['contests', contestId, 'blocked', uid] }]);
  }

  async addParticipant(contestId: string, data: NewParticipant, arrived = false) {
    const id = newId();
    const p: Participant = { ...data, id, status: arrived ? 'arrived' : 'registered', arrivedAt: arrived ? Date.now() : null, startedAt: null, endedAt: null };
    await this.write([{ kind: 'set', path: ['contests', contestId, 'participants', id], data: p }]);
    return id;
  }

  async updateParticipant(contestId: string, id: string, patch: Partial<Participant>) {
    await this.write([{ kind: 'update', path: ['contests', contestId, 'participants', id], data: patch }]);
  }

  async updateParticipants(contestId: string, changes: { id: string; patch: Partial<Participant> }[]) {
    // Firestore limite un lot à 500 écritures.
    for (let i = 0; i < changes.length; i += 400)
      await this.write(
        changes.slice(i, i + 400).map(({ id, patch }) => ({ kind: 'update' as const, path: ['contests', contestId, 'participants', id], data: patch })),
      );
  }

  watchPenalties(contestId: string, cb: (p: Penalty[]) => void, judgeId?: string) {
    const path = ['contests', contestId, 'penalties'];
    const col = this.col(path);
    return this.listenCached(
      contestId,
      judgeId ? `penalties.${judgeId}` : 'penalties',
      path,
      judgeId ? query(col, where('judgeId', '==', judgeId)) : col,
      (d) => !judgeId || d.judgeId === judgeId,
      (d) => cb(d as Penalty[]),
    );
  }

  async savePenalty(contestId: string, penalty: Penalty) {
    await this.write([{ kind: 'set', path: ['contests', contestId, 'penalties', penalty.id], data: penalty }]);
  }

  async deletePenalty(contestId: string, id: string) {
    await this.write([{ kind: 'delete', path: ['contests', contestId, 'penalties', id] }]);
  }

  async deleteParticipant(contestId: string, reset: MarksReset, scoredIds: string[]) {
    await this.write([...this.erase(contestId, reset, scoredIds), { kind: 'delete', path: ['contests', contestId, 'participants', reset.participantId] }]);
  }

  async eraseDeleted(contestId: string, participantIds: string[]) {
    await this.membersReady;
    const gone = new Set(participantIds);
    const refs: DocumentReference[] = [];
    // La liste vient des « resets » : ils partent en dernier, pour pouvoir recommencer si le réseau coupe.
    for (const name of ['scoreLog', 'resets'] as const) {
      const snap = await getDocs(this.col(['contests', contestId, name]));
      refs.push(...snap.docs.filter((d) => gone.has(d.data().participantId)).map((d) => d.ref));
    }
    for (let i = 0; i < refs.length; i += 400) {
      const batch = writeBatch(this.db);
      refs.slice(i, i + 400).forEach((r) => batch.delete(r));
      await batch.commit();
    }
  }

  /** La ligne d'historique, puis tout ce qu'elle efface. */
  private erase(contestId: string, reset: MarksReset, scoredIds: string[]): PendingWrite[] {
    const at = (name: string, id: string) => ['contests', contestId, name, id];
    const ids = new Set([...reset.marks.map((s) => s.id), ...scoredIds]);
    return [
      { kind: 'set', path: at('resets', reset.id), data: { ...reset } },
      ...[...ids].flatMap((id) => [
        { kind: 'delete' as const, path: at('scores', id) },
        { kind: 'delete' as const, path: at('scored', id) },
      ]),
      ...reset.penalties.map((x) => ({ kind: 'delete' as const, path: at('penalties', x.id) })),
    ];
  }

  async submitScore(contestId: string, score: Score, change?: ScoreChange | null) {
    const mark: ScoredMark = {
      id: score.id,
      participantId: score.participantId,
      tableId: score.tableId,
      seatId: score.seatId,
      judgeId: score.judgeId ?? null,
      judgeName: score.judgeName,
    };
    // Une seule opération : la note, et la marque « déjà noté » sans la note.
    await this.write([
      { kind: 'set', path: ['contests', contestId, 'scores', score.id], data: score },
      { kind: 'set', path: ['contests', contestId, 'scored', score.id], data: mark },
      ...(change ? [{ kind: 'set' as const, path: ['contests', contestId, 'scoreLog', change.id], data: change }] : []),
    ]);
    this.touch(contestId);
  }

  async resetMarks(contestId: string, reset: MarksReset, scoredIds: string[], patch: Partial<Participant>) {
    await this.write([...this.erase(contestId, reset, scoredIds), { kind: 'update', path: ['contests', contestId, 'participants', reset.participantId], data: patch }]);
  }

  watchResets(contestId: string, cb: (r: MarksReset[]) => void) {
    const path = ['contests', contestId, 'resets'];
    return this.listenCached(contestId, 'resets', path, this.col(path), () => true, (d) => cb(d as MarksReset[]));
  }

  watchScoreLog(contestId: string, cb: (c: ScoreChange[]) => void) {
    const path = ['contests', contestId, 'scoreLog'];
    return this.listenCached(contestId, 'scoreLog', path, this.col(path), () => true, (d) => cb(d as ScoreChange[]));
  }

  watchMyCall(contestId: string, cb: (call: OrgCall | null, pending: boolean) => void) {
    let stop: Unsubscribe = () => undefined;
    let stopped = false;
    // Le document porte l'identifiant du compte anonyme : on attend de le connaître.
    this.membersReady.then(() => {
      if (stopped || !this.uid) return;
      const uid = this.uid;
      const path = ['contests', contestId, 'calls'];
      let call: OrgCall | null = null;
      const emit = () => cb(call, this.outbox.some((o) => o.ops.some((w) => w.path[1] === contestId && w.path[2] === 'calls' && w.path[3] === uid)));
      this.outboxListeners.add(emit);
      const end = this.listenCached(contestId, 'myCall', path, this.ref([...path, uid]), (_, id) => id === uid, (d) => {
        call = (d[0] as OrgCall) ?? null;
        emit();
      });
      stop = () => {
        this.outboxListeners.delete(emit);
        end();
      };
    });
    return () => {
      stopped = true;
      stop();
    };
  }

  async sendCall(contestId: string, call: Omit<OrgCall, 'uid'>) {
    if (!this.uid) return;
    await this.write([{ kind: 'set', path: ['contests', contestId, 'calls', this.uid], data: { ...call, uid: this.uid } }]);
  }

  async cancelCall(contestId: string) {
    if (this.uid) await this.write([{ kind: 'delete', path: ['contests', contestId, 'calls', this.uid] }]);
  }

  watchCalls(contestId: string, cb: (c: OrgCall[]) => void) {
    const path = ['contests', contestId, 'calls'];
    return this.listenCached(contestId, 'calls', path, query(this.col(path), where('closedAt', '==', null)), (d) => !d.closedAt, (d) => cb(d as OrgCall[]));
  }

  watchCallLog(contestId: string, cb: (c: OrgCall[]) => void) {
    const path = ['contests', contestId, 'callLog'];
    return this.listenCached(contestId, 'callLog', path, this.col(path), () => true, (d) => cb(d as OrgCall[]));
  }

  // `at` ne change jamais (règles) : une réponse en retard à un ancien appel est refusée au lieu de toucher le nouveau.
  async takeCall(contestId: string, call: OrgCall, at: number, by: string) {
    await this.write([{ kind: 'update', path: ['contests', contestId, 'calls', call.uid], data: { at: call.at, takenAt: at, takenBy: by } }]);
  }

  async closeCall(contestId: string, call: OrgCall, at: number) {
    await this.write([
      { kind: 'update', path: ['contests', contestId, 'calls', call.uid], data: { at: call.at, closedAt: at } },
      { kind: 'set', path: ['contests', contestId, 'callLog', `${call.uid}_${call.at}`], data: { ...call, closedAt: at } },
    ]);
  }

  dispose() {
    this.disposed = true;
    this.stopNetwork();
    if (this.lostTimer) clearTimeout(this.lostTimer);
    if (this.heartbeat) clearTimeout(this.heartbeat);
    this.connectionListeners.clear();
    this.outboxListeners.clear();
    this.pendingListeners.clear();
    this.memberWatch.forEach((stop) => stop());
    this.memberWatch.clear();
    deleteApp(this.app).catch(() => undefined);
  }
}
