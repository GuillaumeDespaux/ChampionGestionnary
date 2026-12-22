import AsyncStorage from '@react-native-async-storage/async-storage';

type Data = Record<string, unknown>;
export type Docs = Record<string, Data>;

export interface PendingWrite {
  kind: 'set' | 'update' | 'delete';
  path: string[];
  data?: Data;
}

/** Documents connus + écritures de cette tablette pas encore confirmées. `path` : chemin de la collection. */
export function withPending(docs: Docs, path: string[], writes: PendingWrite[]): Docs {
  const out = { ...docs };
  for (const w of writes) {
    if (w.path.length !== path.length + 1 || !path.every((x, i) => w.path[i] === x)) continue;
    const id = w.path[path.length];
    if (w.kind === 'delete') delete out[id];
    else if (w.kind === 'set') out[id] = w.data ?? {};
    else if (out[id]) out[id] = { ...out[id], ...w.data };
  }
  return out;
}

/**
 * Dernière version connue des données d'un concours, gardée sur la tablette. Elle sert seulement quand l'app
 * démarre sans réseau : Firestore n'a pas de cache sur disque dans React Native.
 */
export class DiskCache {
  constructor(private prefix: string) {}

  private key(contestId: string, name: string) {
    return `${this.prefix}.${contestId}.${name}`;
  }

  async read(contestId: string, name: string): Promise<Docs | null> {
    try {
      const raw = await AsyncStorage.getItem(this.key(contestId, name));
      return raw ? (JSON.parse(raw) as Docs) : null;
    } catch {
      return null;
    }
  }

  write(contestId: string, name: string, docs: Docs) {
    return AsyncStorage.setItem(this.key(contestId, name), JSON.stringify(docs)).catch(() => undefined);
  }

  /** L'accès est retiré : plus rien de ce concours ne reste sur la tablette. */
  async clear(contestId: string) {
    try {
      const keys = await AsyncStorage.getAllKeys();
      await AsyncStorage.multiRemove(keys.filter((k) => k.startsWith(`${this.prefix}.${contestId}.`)));
    } catch {
      // sans gravité : le cache sera remplacé à la prochaine connexion
    }
  }
}
