import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import type { Backend } from './backend';
import { FirebaseBackend, type FirebaseSettings } from './firebase';
import { LocalBackend } from './local';
import type { AccessCode, AccessRole, Contest, Membership, Participant, Score } from './types';
import type { ScoreFilter } from './backend';

const SETTINGS_KEY = 'championnat.settings.v1';

export interface AppSettings {
  mode: 'local' | 'firebase';
  firebase: FirebaseSettings;
}

const DEFAULT_SETTINGS: AppSettings = {
  mode: 'local',
  firebase: { apiKey: '', projectId: '', appId: '' },
};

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

export function BackendProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [connectionError, setConnectionError] = useState<string | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(SETTINGS_KEY)
      .then((raw) => setSettings(raw ? { ...DEFAULT_SETTINGS, ...JSON.parse(raw) } : DEFAULT_SETTINGS))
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
        backend.setMemberships(list);
        setMemberships(list);
      });
  }, [backend, membershipKey]);

  useEffect(() => {
    setConnectionError(null);
    if (backend instanceof FirebaseBackend) {
      backend.authReady.then(setConnectionError);
    }
    return () => backend?.dispose();
  }, [backend]);

  if (!settings || !backend || !memberships || !membershipKey) return null;

  const persist = async (list: Membership[]) => {
    setMemberships(list);
    await AsyncStorage.setItem(membershipKey, JSON.stringify(list));
  };
  const addMembership = (m: Membership) => persist([m, ...memberships.filter((x) => x.code !== m.code)]);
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
  const tableId = filter?.tableId;
  const seatId = filter?.seatId;
  useEffect(() => {
    if (!enabled || filter === null) return;
    return backend.watchScores(contestId, setV, tableId && seatId ? { tableId, seatId } : undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [backend, contestId, tableId, seatId, enabled]);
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
  const order: AccessRole[] = ['organizer', 'reception', 'judge', 'speaker', 'public'];
  const mine = memberships.filter((m) => m.contestId === contestId);
  mine.sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role));
  return mine[0] ?? null;
}

/** Nombre d'écritures pas encore confirmées par le serveur (0 = tout est envoyé). */
export function usePending(): number {
  const backend = useBackend();
  const [n, setN] = useState(0);
  useEffect(() => backend.watchPending(setN), [backend]);
  return n;
}

/** Valeur persistée sur l'appareil (ex. table/slot choisis par un juge). */
export function useDevicePref<T>(key: string, initial: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(initial);
  useEffect(() => {
    AsyncStorage.getItem(`championnat.pref.${key}`).then((raw) => {
      if (raw) setV(JSON.parse(raw));
    });
  }, [key]);
  const set = (nv: T) => {
    setV(nv);
    AsyncStorage.setItem(`championnat.pref.${key}`, JSON.stringify(nv));
  };
  return [v, set];
}
