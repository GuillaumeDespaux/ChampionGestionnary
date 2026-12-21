import AsyncStorage from '@react-native-async-storage/async-storage';

import type { Backend, Unsubscribe } from './backend';
import { sortParticipants } from './backend';
import type { Contest, NewContest, NewParticipant, Participant, Score } from './types';
import { newId } from './types';

const KEY = 'championnat.localdb.v1';

interface Db {
  contests: Record<string, Contest>;
  participants: Record<string, Record<string, Participant>>;
  scores: Record<string, Record<string, Score>>;
}

/** Stockage local à l'appareil (AsyncStorage). Utile pour tester sans Firebase. */
export class LocalBackend implements Backend {
  readonly kind = 'local' as const;
  private db: Db = { contests: {}, participants: {}, scores: {} };
  private listeners = new Set<() => void>();
  private ready: Promise<void>;

  constructor() {
    this.ready = AsyncStorage.getItem(KEY)
      .then((raw) => {
        if (raw) this.db = JSON.parse(raw);
      })
      .catch(() => undefined)
      .finally(() => this.emit());
  }

  private emit() {
    this.listeners.forEach((l) => l());
  }

  private async commit(mutate: (db: Db) => void) {
    await this.ready;
    mutate(this.db);
    this.emit();
    await AsyncStorage.setItem(KEY, JSON.stringify(this.db));
  }

  private watch(fn: () => void): Unsubscribe {
    this.listeners.add(fn);
    this.ready.then(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  watchContests(cb: (c: Contest[]) => void) {
    return this.watch(() =>
      cb(Object.values(this.db.contests).sort((a, b) => b.createdAt - a.createdAt)),
    );
  }

  watchContest(id: string, cb: (c: Contest | null) => void) {
    return this.watch(() => cb(this.db.contests[id] ?? null));
  }

  watchParticipants(contestId: string, cb: (p: Participant[]) => void) {
    return this.watch(() => cb(sortParticipants(Object.values(this.db.participants[contestId] ?? {}))));
  }

  watchScores(contestId: string, cb: (s: Score[]) => void) {
    return this.watch(() => cb(Object.values(this.db.scores[contestId] ?? {})));
  }

  async createContest(data: NewContest) {
    const id = newId();
    await this.commit((db) => {
      db.contests[id] = { ...data, id, createdAt: Date.now() };
    });
    return id;
  }

  async updateContest(id: string, patch: Partial<Contest>) {
    await this.commit((db) => {
      if (db.contests[id]) db.contests[id] = { ...db.contests[id], ...patch };
    });
  }

  async deleteContest(id: string) {
    await this.commit((db) => {
      delete db.contests[id];
      delete db.participants[id];
      delete db.scores[id];
    });
  }

  async addParticipant(contestId: string, data: NewParticipant) {
    const id = newId();
    await this.commit((db) => {
      db.participants[contestId] ??= {};
      db.participants[contestId][id] = {
        ...data,
        id,
        status: 'registered',
        arrivedAt: null,
        startedAt: null,
        endedAt: null,
      };
    });
    return id;
  }

  async updateParticipant(contestId: string, id: string, patch: Partial<Participant>) {
    await this.commit((db) => {
      const cur = db.participants[contestId]?.[id];
      if (cur) db.participants[contestId][id] = { ...cur, ...patch };
    });
  }

  async deleteParticipant(contestId: string, id: string) {
    await this.commit((db) => {
      delete db.participants[contestId]?.[id];
    });
  }

  async submitScore(contestId: string, score: Score) {
    await this.commit((db) => {
      db.scores[contestId] ??= {};
      db.scores[contestId][score.id] = score;
    });
  }

  watchPending(cb: (count: number) => void) {
    cb(0);
    return () => undefined;
  }

  dispose() {
    this.listeners.clear();
  }
}
