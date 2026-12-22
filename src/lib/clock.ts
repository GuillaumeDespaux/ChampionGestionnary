import AsyncStorage from '@react-native-async-storage/async-storage';

import { clockOffset } from './passage';

const KEY = 'championnat.clock.v1';
/** Heure du serveur moins heure de la tablette, en ms. */
let offset = 0;

/** L'heure du chrono, la même sur toutes les tablettes même si l'une d'elles est mal réglée. */
export const chronoNow = () => Date.now() + offset;

/** Dernier écart connu : sert encore sans réseau. */
export async function loadClock() {
  const saved = Number(await AsyncStorage.getItem(KEY).catch(() => null));
  if (saved && !offset) offset = saved;
}

/** Compare l'heure de la tablette à celle du serveur (en-tête « Date » de la réponse). Sans réseau : ne change rien. */
export async function syncClock() {
  try {
    const before = Date.now();
    const res = await fetch('https://firestore.googleapis.com/', { method: 'HEAD', cache: 'no-store' });
    const found = clockOffset(res.headers.get('date'), before, Date.now());
    if (found === null) return;
    offset = found;
    await AsyncStorage.setItem(KEY, String(offset));
  } catch {
    // Hors ligne : on garde le dernier écart connu.
  }
}
