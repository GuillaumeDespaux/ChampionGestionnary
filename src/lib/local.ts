import AsyncStorage from '@react-native-async-storage/async-storage';

import type { Backend, ScoreFilter, Unsubscribe } from './backend';
import { membershipFromCode, sortParticipants } from './backend';
import type { AccessCode, Contest, Membership, NewContest, NewParticipant, Participant, Score } from './types';
import { newId } from './types';

const KEY = 'championnat.localdb.v2';

interface Db {
  contests: Record<string, Contest>;
  participants: Record<string, Record<string, Participant>>;
  scores: Record<string, Record<string, Score>>;
  codes: Record<string, AccessCode>;
}

/** Stockage local à l'appareil (AsyncStorage). Utile pour tester sans Firebase. Aucun contrôle d'accès serveur. */
export class LocalBackend implements Backend {
  readonly kind = 'local' as const;
  private db: Db = { contests: {}, participants: {}, scores: {}, codes: {} };
  private listeners = new Set<() => void>();
  private ready: Promise<void>;

  constructor() {
    this.ready = AsyncStorage.getItem(KEY)
      .then((raw) => {
        if (raw) this.db = { ...this.db, ...JSON.parse(raw) };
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

  setMemberships() {}

  async join(code: string) {
    await this.ready;
    const c = this.db.codes[code.toUpperCase()];
    return c ? membershipFromCode(c) : null;
  }

  watchContest(id: string, cb: (c: Contest | null) => void) {
    return this.watch(() => cb(this.db.contests[id] ?? null));
  }

  watchParticipants(contestId: string, cb: (p: Participant[]) => void) {
    return this.watch(() => cb(sortParticipants(Object.values(this.db.participants[contestId] ?? {}))));
  }

  watchScores(contestId: string, cb: (s: Score[]) => void, filter?: ScoreFilter) {
    return this.watch(() =>
      cb(
        Object.values(this.db.scores[contestId] ?? {}).filter(
          (s) => !filter || (s.tableId === filter.tableId && s.seatId === filter.seatId),
        ),
      ),
    );
  }

  watchCodes(contestId: string, cb: (c: AccessCode[]) => void) {
    return this.watch(() => cb(Object.values(this.db.codes).filter((c) => c.contestId === contestId)));
  }

  async createContest(data: NewContest, makeCodes: (contestId: string) => AccessCode[]) {
    const id = newId();
    const codes = makeCodes(id);
    await this.commit((db) => {
      db.contests[id] = { ...data, id, createdAt: Date.now() };
      codes.forEach((c) => (db.codes[c.code] = c));
    });
    return membershipFromCode(codes.find((c) => c.role === 'organizer')!);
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
      Object.values(db.codes)
        .filter((c) => c.contestId === id)
        .forEach((c) => delete db.codes[c.code]);
    });
  }

  async addCodes(_contestId: string, codes: AccessCode[]) {
    await this.commit((db) => codes.forEach((c) => (db.codes[c.code] = c)));
  }

  async deleteCode(_contestId: string, code: string) {
    await this.commit((db) => {
      delete db.codes[code];
    });
  }

  async addParticipant(contestId: string, data: NewParticipant) {
    const id = newId();
    await this.commit((db) => {
      db.participants[contestId] ??= {};
      db.participants[contestId][id] = { ...data, id, status: 'registered', arrivedAt: null, startedAt: null, endedAt: null };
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
