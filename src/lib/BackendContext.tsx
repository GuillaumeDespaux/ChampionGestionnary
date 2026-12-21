import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import type { Backend } from './backend';
import { FirebaseBackend, type FirebaseSettings } from './firebase';
import { LocalBackend } from './local';
import type { Contest, Participant, Score } from './types';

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

  useEffect(() => {
    setConnectionError(null);
    if (backend instanceof FirebaseBackend) {
      backend.authReady.then(setConnectionError);
    }
    return () => backend?.dispose();
  }, [backend]);

  if (!settings || !backend) return null;

  const saveSettings = async (s: AppSettings) => {
    await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
    setSettings(s);
  };

  return (
    <BackendCtx.Provider value={{ backend, settings, saveSettings, connectionError }}>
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

export function useContests(): Contest[] | undefined {
  const backend = useBackend();
  const [v, setV] = useState<Contest[]>();
  useEffect(() => backend.watchContests(setV), [backend]);
  return v;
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

export function useScores(contestId: string): Score[] {
  const backend = useBackend();
  const [v, setV] = useState<Score[]>([]);
  useEffect(() => backend.watchScores(contestId, setV), [backend, contestId]);
  return v;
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
