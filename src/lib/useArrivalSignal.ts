import { useAudioPlayer } from 'expo-audio';
import { useEffect, useRef } from 'react';
import { Vibration } from 'react-native';

const CHIME = require('../../assets/sounds/candidat.wav');

/**
 * Son et vibration quand un nouveau candidat entre en piste (beaucoup de tablettes ne vibrent pas).
 * Rien à l'ouverture de l'écran : `ids` vaut null tant que la liste n'est pas chargée.
 */
export function useArrivalSignal(ids: string[] | null, sound: boolean) {
  const player = useAudioPlayer(CHIME);
  const known = useRef<Set<string> | null>(null);
  const key = ids?.join('|') ?? null;
  useEffect(() => {
    if (key === null) return;
    const now = new Set(key.split('|').filter(Boolean));
    const fresh = known.current && [...now].some((x) => !known.current!.has(x));
    known.current = now;
    if (!fresh) return;
    Vibration.vibrate([0, 300, 150, 300]);
    if (!sound) return;
    player.seekTo(0).catch(() => undefined);
    player.play();
  }, [key, sound, player]);
}
