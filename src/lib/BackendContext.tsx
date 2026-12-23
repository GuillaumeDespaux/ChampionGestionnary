import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Alert } from 'react-native';

import { strongest, type Backend, type Connection, type ScoreFilter } from './backend';
import { FirebaseBackend, type FirebaseSettings } from './firebase';
import { FIREBASE_PROJECT } from './firebaseProject';
import { chronoNow, loadClock, syncClock } from './clock';
import { LocalBackend } from './local';
import { endPatch, stepPatch, toAdvance, toAutoEnd } from './passage';
import type { AccessCode, Contest, MarksReset, Membership, OrgCall, Participant, Penalty, Score, ScoreChange, ScoredMark } from './types';

const SETTINGS_KEY = 'championnat.settings.v1';

export interface AppSettings {
  mode: 'local' | 'firebase';
  firebase: FirebaseSettings;
}

const DEFAULT_SETTINGS: AppSettings = {
  mode: 'firebase',
  firebase: FIREBASE_PROJECT,
};

/** Réglages mémorisés sur l'appareil. Sans configuration Firebase saisie, celle de l'app est proposée. */
function readSettings(raw: string | null): AppSettings {
  if (!raw) return DEFAULT_SETTINGS;
  const saved = { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<AppSettings>) };
  return saved.firebase.projectId ? saved : { ...saved, firebase: FIREBASE_PROJECT };
}

interface Ctx {
  backend: Backend;
  settings: AppSettings;
  saveSettings: (s: AppSettings) => Promise<void>;
  /** Message d'erreur de connexion Firebase, s'il y en a. */
  connectionError: string | null;
  /** Accès (concours + rôle) mémorisés sur cet appareil. */
  memberships: Membership[];
  addMembership: (m: Membership) => Promise<void>;
  removeMembership: (code: string) => Promise<void>;
}

const BackendCtx = createContext<Ctx | null>(null);

function build(settings: AppSettings): Backend {
  const fb = settings.firebase;
  if (settings.mode === 'firebase' && fb.apiKey && fb.projectId && fb.appId) {
    return new FirebaseBackend(fb);
  }
  return new LocalBackend();
}

/** Modifie la liste d'accès mémorisée sur l'appareil et renvoie la nouvelle liste. */
async function editStored(key: string, edit: (list: Membership[]) => Membership[]): Promise<Membership[]> {
  const raw = await AsyncStorage.getItem(key);
  const next = edit(raw ? (JSON.parse(raw) as Membership[]) : []);
  await AsyncStorage.setItem(key, JSON.stringify(next));
  return next;
}

export function BackendProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [connectionError, setConnectionError] = useState<string | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(SETTINGS_KEY)
      .then((raw) => setSettings(readSettings(raw)))
      .catch(() => setSettings(DEFAULT_SETTINGS));
  }, []);

  const backend = useMemo(() => (settings ? build(settings) : null), [settings]);
  const [memberships, setMemberships] = useState<Membership[] | null>(null);
  const membershipKey = settings
    ? `championnat.memberships.${settings.mode === 'firebase' ? settings.firebase.projectId : 'local'}`
    : null;

  // Au changement de backend : relire les accès mémorisés et les réactiver côté serveur.
  useEffect(() => {
    if (!backend || !membershipKey) return;
    setMemberships(null);
    AsyncStorage.getItem(membershipKey)
      .then((raw) => (raw ? (JSON.parse(raw) as Membership[]) : []))
      .catch(() => [] as Membership[])
      .then((list) => {
        setMemberships(list);
        return backend.setMemberships(list).then((kept) => {
          // La liste a pu changer entre-temps : on ne met à jour que le compte associé à chaque accès.
          const uid = new Map(kept.map((m) => [m.code, m.uid]));
          return editStored(membershipKey, (cur) => cur.map((m) => (uid.has(m.code) ? { ...m, uid: uid.get(m.code) } : m))).then(
            setMemberships,
          );
        });
      });
  }, [backend, membershipKey]);

  useEffect(() => {
    setConnectionError(null);
    backend?.setEvents({
      accessLost: (contestId) => {
        if (!membershipKey) return;
        editStored(membershipKey, (cur) => cur.filter((m) => m.contestId !== contestId)).then((next) => {
          setMemberships(next);
          backend.setMemberships(next).catch(() => undefined);
        });
        Alert.alert('Accès retiré', "L'organisateur a déconnecté cette tablette. Scanne à nouveau ton badge pour revenir.");
      },
      scoreRejected: (score) =>
        Alert.alert(
          'Note refusée',
          `Une note de ${score.judgeName || 'ce juge'} n'a pas été acceptée : le classement est déjà publié, le siège a déjà noté ce candidat, ses notes ont été remises à zéro, il a été supprimé, ou l'accès a changé. Si ce candidat est encore à noter sur ton écran, note-le à nouveau. Sinon, préviens l'organisateur.`,
        ),
      callRejected: () =>
        Alert.alert('Appel refusé', "L'organisation n'a pas reçu ton appel. Réessaie, ou va la voir directement."),
    });
    if (backend instanceof FirebaseBackend) {
      backend.authReady.then(setConnectionError);
    }
    return () => backend?.dispose();
  }, [backend, membershipKey]);

  // Heure commune pour les chronos : au lancement, à chaque retour du réseau, puis toutes les 30 min.
  useEffect(() => {
    if (!(backend instanceof FirebaseBackend)) return;
    loadClock().then(syncClock);
    const stop = backend.watchConnection((s) => {
      if (s === 'online') syncClock();
    });
    const timer = setInterval(syncClock, 30 * 60_000);
    return () => {
      stop();
      clearInterval(timer);
    };
  }, [backend]);

  if (!settings || !backend || !memberships || !membershipKey) return null;

  const persist = async (list: Membership[]) => {
    setMemberships(list);
    await AsyncStorage.setItem(membershipKey, JSON.stringify(list));
    // Sans attendre : hors ligne, la réponse du serveur viendra plus tard.
    backend.setMemberships(list).catch(() => undefined);
  };
  // Une tablette = un juge à la fois par concours : le nouveau badge remplace le précédent.
  const replaced = (old: Membership, m: Membership) =>
    old.code === m.code || (m.role === 'judge' && old.role === 'judge' && old.contestId === m.contestId);
  const addMembership = (m: Membership) => persist([m, ...memberships.filter((x) => !replaced(x, m))]);
  const removeMembership = (code: string) => persist(memberships.filter((x) => x.code !== code));

  const saveSettings = async (s: AppSettings) => {
    await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
    setSettings(s);
  };

  return (
    <BackendCtx.Provider
      value={{ backend, settings, saveSettings, connectionError, memberships, addMembership, removeMembership }}>
      {children}
    </BackendCtx.Provider>
  );
}

export function useBackendCtx(): Ctx {
  const ctx = useContext(BackendCtx);
  if (!ctx) throw new Error('BackendProvider manquant');
  return ctx;
}

export function useBackend(): Backend {
  return useBackendCtx().backend;
}

/** undefined = chargement, null = introuvable. */
export function useContest(id: string): Contest | null | undefined {
  const backend = useBackend();
  const [v, setV] = useState<Contest | null>();
  useEffect(() => backend.watchContest(id, setV), [backend, id]);
  return v;
}

export function useParticipants(contestId: string): Participant[] {
  const backend = useBackend();
  const [v, setV] = useState<Participant[]>([]);
  useEffect(() => backend.watchParticipants(contestId, setV), [backend, contestId]);
  return v;
}

/** enabled=false : ne pas lire les notes du tout (accueil, speaker…). */
export function useScores(contestId: string, filter?: ScoreFilter | null, enabled = true): Score[] {
  const backend = useBackend();
  const [v, setV] = useState<Score[]>([]);
  const judgeId = filter && 'judgeId' in filter ? filter.judgeId : undefined;
  const tableId = filter && 'tableId' in filter ? filter.tableId : undefined;
  const seatId = filter && 'tableId' in filter ? filter.seatId : undefined;
  useEffect(() => {
    if (!enabled || filter === null) return;
    return backend.watchScores(contestId, setV, judgeId ? { judgeId } : tableId && seatId ? { tableId, seatId } : undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [backend, contestId, judgeId, tableId, seatId, enabled]);
  return v;
}

/** Sièges qui ont déjà noté (sans les notes). */
export function useScored(contestId: string): ScoredMark[] {
  const backend = useBackend();
  const [v, setV] = useState<ScoredMark[]>([]);
  useEffect(() => backend.watchScored(contestId, setV), [backend, contestId]);
  return v;
}

/** Pénalités (organisateur seulement). undefined : pas encore chargées, donc ne rien publier. */
export function usePenalties(contestId: string, enabled = true, judgeId?: string): Penalty[] | undefined {
  const backend = useBackend();
  const [v, setV] = useState<Penalty[]>();
  useEffect(() => {
    if (!enabled) return;
    return backend.watchPenalties(contestId, setV, judgeId);
  }, [backend, contestId, enabled, judgeId]);
  return v;
}

/** Historique des corrections de notes (organisateur seulement). */
export function useScoreLog(contestId: string, enabled = true): ScoreChange[] {
  const backend = useBackend();
  const [v, setV] = useState<ScoreChange[]>([]);
  useEffect(() => {
    if (!enabled) return;
    return backend.watchScoreLog(contestId, setV);
  }, [backend, contestId, enabled]);
  return v;
}

/** Remises à zéro des notes (organisateur seulement). */
export function useResets(contestId: string, enabled = true): MarksReset[] {
  const backend = useBackend();
  const [v, setV] = useState<MarksReset[]>([]);
  useEffect(() => {
    if (!enabled) return;
    return backend.watchResets(contestId, setV);
  }, [backend, contestId, enabled]);
  return v;
}

/** Fait avancer un candidat quand toutes les notes sont là : étape suivante, ou fin du passage. Chaque tablette qui le voit peut le faire. */
export function useAutoEnd(contest: Contest | null | undefined, participants: Participant[], marks: ScoredMark[], enabled: boolean) {
  const backend = useBackend();
  const sent = useRef(new Set<string>());
  useEffect(() => {
    if (!enabled || !contest) return;
    for (const p of toAutoEnd(contest, marks, participants)) {
      const key = `${p.id}|${p.startedAt}`;
      if (sent.current.has(key)) continue;
      sent.current.add(key);
      backend.updateParticipant(contest.id, p.id, endPatch(chronoNow(), true));
    }
    for (const p of toAdvance(contest, marks, participants)) {
      const patch = stepPatch(contest, p);
      const key = `${p.id}|${p.status}|${p.markRound ?? 0}|${p.prepAt ?? 0}|${p.endedAt ?? 0}|${patch.step}`;
      if (sent.current.has(key)) continue;
      sent.current.add(key);
      backend.updateParticipant(contest.id, p.id, patch);
    }
  }, [backend, contest, participants, marks, enabled]);
}

/** Mon appel à l'organisation, et s'il attend encore le réseau. */
export function useMyCall(contestId: string): { call: OrgCall | null; pending: boolean } {
  const backend = useBackend();
  const [v, setV] = useState<{ call: OrgCall | null; pending: boolean }>({ call: null, pending: false });
  useEffect(() => backend.watchMyCall(contestId, (call, pending) => setV({ call, pending })), [backend, contestId]);
  return v;
}

/** Appels ouverts (organisateur seulement). undefined : pas encore chargés. */
export function useCalls(contestId: string, enabled = true): OrgCall[] | undefined {
  const backend = useBackend();
  const [v, setV] = useState<OrgCall[]>();
  useEffect(() => {
    if (!enabled) return;
    return backend.watchCalls(contestId, setV);
  }, [backend, contestId, enabled]);
  return v;
}

export function useCodes(contestId: string, enabled = true): AccessCode[] {
  const backend = useBackend();
  const [v, setV] = useState<AccessCode[]>([]);
  useEffect(() => {
    if (!enabled) return;
    return backend.watchCodes(contestId, setV);
  }, [backend, contestId, enabled]);
  return v;
}

/** Mon accès à ce concours sur cet appareil (le plus fort s'il y en a plusieurs). */
export function useMyAccess(contestId: string): Membership | null {
  const { memberships } = useBackendCtx();
  return strongest(memberships, contestId) ?? null;
}

/** Nombre d'écritures pas encore confirmées par le serveur (0 = tout est envoyé). */
export function usePending(): number {
  const backend = useBackend();
  const [n, setN] = useState(0);
  useEffect(() => backend.watchPending(setN), [backend]);
  return n;
}

/** Le serveur répond-il ? Faux « tout va bien » impossible : vient du réseau et de Firestore, pas de la file d'attente. */
export function useConnection(): Connection {
  const backend = useBackend();
  const [s, setS] = useState<Connection>('connecting');
  useEffect(() => backend.watchConnection(setS), [backend]);
  return s;
}

const prefListeners = new Map<string, Set<(v: never) => void>>();

/** Valeur persistée sur l'appareil (ex. table/slot choisis par un juge), la même partout où elle est affichée. */
export function useDevicePref<T>(key: string, initial: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(initial);
  useEffect(() => {
    AsyncStorage.getItem(`championnat.pref.${key}`).then((raw) => {
      if (raw) setV(JSON.parse(raw));
    });
    const all = prefListeners.get(key) ?? new Set();
    prefListeners.set(key, all.add(setV));
    return () => {
      all.delete(setV);
    };
  }, [key]);
  const set = (nv: T) => {
    prefListeners.get(key)?.forEach((l) => (l as (v: T) => void)(nv));
    AsyncStorage.setItem(`championnat.pref.${key}`, JSON.stringify(nv));
  };
  return [v, set];
}
