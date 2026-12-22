import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';

type Values = Record<string, number>;
type Drafts = Record<string, Values>;

/**
 * Notes commencées mais pas encore validées, une par candidat, gardées sur la tablette (survivent à la
 * fermeture de l'app). `key` : propre au concours, au siège et au juge.
 */
export function useDrafts(key: string | null) {
  const [state, setState] = useState<{ key: string | null; map: Drafts }>({ key: null, map: {} });

  useEffect(() => {
    if (!key) return;
    let stopped = false;
    AsyncStorage.getItem(key)
      .then((raw) => (raw ? (JSON.parse(raw) as Drafts) : {}))
      .catch(() => ({}))
      .then((map) => {
        if (!stopped) setState({ key, map });
      });
    return () => {
      stopped = true;
    };
  }, [key]);

  useEffect(() => {
    if (state.key) AsyncStorage.setItem(state.key, JSON.stringify(state.map)).catch(() => undefined);
  }, [state]);

  const ready = state.key === key;
  /** `change` reçoit le brouillon actuel ; null l'efface. */
  const setDraft = (pid: string, change: ((cur: Values | undefined) => Values) | null) =>
    setState((s) => {
      if (s.key !== key) return s;
      const { [pid]: old, ...rest } = s.map;
      return { key: s.key, map: change ? { ...rest, [pid]: change(old) } : rest };
    });

  return { drafts: ready ? state.map : {}, ready, setDraft };
}
