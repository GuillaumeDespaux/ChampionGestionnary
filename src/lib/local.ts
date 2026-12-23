import AsyncStorage from '@react-native-async-storage/async-storage';

import type { Backend, Connection, ScoreFilter, Unsubscribe } from './backend';
import { membershipFromCode, sortParticipants } from './backend';
import type { AccessCode, Contest, MarksReset, Membership, NewContest, NewParticipant, OrgCall, Participant, Penalty, PlacementChange, Score, ScoreChange, ScoredMark } from './types';
import { newId } from './types';

const KEY = 'championnat.localdb.v2';

interface Db {
  contests: Record<string, Contest>;
  participants: Record<string, Record<string, Participant>>;
  scores: Record<string, Record<string, Score>>;
  codes: Record<string, AccessCode>;
  placementLog?: Record<string, PlacementChange[]>;
  scoreLog?: Record<string, ScoreChange[]>;
  resets?: Record<string, MarksReset[]>;
  penalties?: Record<string, Record<string, Penalty>>;
  /** Un seul appareil en démo : un seul appel par concours. */
  calls?: Record<string, OrgCall>;
  callLog?: Record<string, OrgCall[]>;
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

  deviceRenamed() {}

  setEvents() {}

  async setMemberships(list: Membership[]) {
    return list;
  }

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
          (s) =>
            !filter ||
            ('judgeId' in filter ? s.judgeId === filter.judgeId : s.tableId === filter.tableId && s.seatId === filter.seatId),
        ),
      ),
    );
  }

  watchScored(contestId: string, cb: (m: ScoredMark[]) => void) {
    return this.watch(() =>
      cb(
        Object.values(this.db.scores[contestId] ?? {}).map((s) => ({
          id: s.id,
          participantId: s.participantId,
          tableId: s.tableId,
          seatId: s.seatId,
          judgeId: s.judgeId ?? null,
          judgeName: s.judgeName,
        })),
      ),
    );
  }

  watchCodes(contestId: string, cb: (c: AccessCode[]) => void) {
    return this.watch(() => cb(Object.values(this.db.codes).filter((c) => c.contestId === contestId)));
  }

  async isCreator() {
    return true;
  }

  async becomeCreator() {
    return true;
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
      delete db.placementLog?.[id];
      delete db.penalties?.[id];
      delete db.scoreLog?.[id];
      delete db.resets?.[id];
      delete db.calls?.[id];
      delete db.callLog?.[id];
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

  async changePlacements(contestId: string, patch: Partial<Contest>, log: PlacementChange[]) {
    await this.commit((db) => {
      db.contests[contestId] = { ...db.contests[contestId], ...patch };
      db.placementLog = { ...db.placementLog, [contestId]: [...(db.placementLog?.[contestId] ?? []), ...log] };
    });
  }

  watchPlacementLog(contestId: string, cb: (l: PlacementChange[]) => void) {
    return this.watch(() => cb([...(this.db.placementLog?.[contestId] ?? [])].sort((a, b) => b.at - a.at)));
  }

  // En démo il n'y a qu'un appareil : rien à lister ni à déconnecter.
  deviceUid() {
    return null;
  }

  watchDevices(_contestId: string, cb: (d: never[]) => void) {
    cb([]);
    return () => undefined;
  }

  watchBlocked(_contestId: string, cb: (d: never[]) => void) {
    cb([]);
    return () => undefined;
  }

  async disconnect() {}

  async unblock() {}

  async addParticipant(contestId: string, data: NewParticipant, arrived = false) {
    const id = newId();
    await this.commit((db) => {
      db.participants[contestId] ??= {};
      db.participants[contestId][id] = { ...data, id, status: arrived ? 'arrived' : 'registered', arrivedAt: arrived ? Date.now() : null, startedAt: null, endedAt: null };
    });
    return id;
  }

  async updateParticipant(contestId: string, id: string, patch: Partial<Participant>) {
    await this.commit((db) => {
      const cur = db.participants[contestId]?.[id];
      if (cur) db.participants[contestId][id] = { ...cur, ...patch };
    });
  }

  async updateParticipants(contestId: string, changes: { id: string; patch: Partial<Participant> }[]) {
    await this.commit((db) => {
      const all = db.participants[contestId] ?? {};
      for (const { id, patch } of changes) if (all[id]) all[id] = { ...all[id], ...patch };
    });
  }

  watchPenalties(contestId: string, cb: (p: Penalty[]) => void, judgeId?: string) {
    return this.watch(() => cb(Object.values(this.db.penalties?.[contestId] ?? {}).filter((x) => !judgeId || x.judgeId === judgeId)));
  }

  async savePenalty(contestId: string, penalty: Penalty) {
    await this.commit((db) => {
      db.penalties = { ...db.penalties, [contestId]: { ...db.penalties?.[contestId], [penalty.id]: penalty } };
    });
  }

  async deletePenalty(contestId: string, id: string) {
    await this.commit((db) => {
      delete db.penalties?.[contestId]?.[id];
    });
  }

  async deleteParticipant(contestId: string, reset: MarksReset, _scoredIds: string[]) {
    await this.commit((db) => {
      this.erase(db, contestId, reset);
      delete db.participants[contestId]?.[reset.participantId];
    });
  }

  async eraseDeleted(contestId: string, participantIds: string[]) {
    await this.commit((db) => {
      const kept = <X extends { participantId: string }>(list?: X[]) => (list ?? []).filter((x) => !participantIds.includes(x.participantId));
      db.resets = { ...db.resets, [contestId]: kept(db.resets?.[contestId]) };
      db.scoreLog = { ...db.scoreLog, [contestId]: kept(db.scoreLog?.[contestId]) };
    });
  }

  private erase(db: Db, contestId: string, reset: MarksReset) {
    reset.marks.forEach((s) => delete db.scores[contestId]?.[s.id]);
    reset.penalties.forEach((x) => delete db.penalties?.[contestId]?.[x.id]);
    db.resets = { ...db.resets, [contestId]: [...(db.resets?.[contestId] ?? []), reset] };
  }

  async submitScore(contestId: string, score: Score, change?: ScoreChange | null) {
    await this.commit((db) => {
      db.scores[contestId] ??= {};
      db.scores[contestId][score.id] = score;
      if (change) db.scoreLog = { ...db.scoreLog, [contestId]: [...(db.scoreLog?.[contestId] ?? []), change] };
    });
  }

  async resetMarks(contestId: string, reset: MarksReset, _scoredIds: string[], patch: Partial<Participant>) {
    await this.commit((db) => {
      this.erase(db, contestId, reset);
      const cur = db.participants[contestId]?.[reset.participantId];
      if (cur) db.participants[contestId][cur.id] = { ...cur, ...patch };
    });
  }

  watchResets(contestId: string, cb: (r: MarksReset[]) => void) {
    return this.watch(() => cb(this.db.resets?.[contestId] ?? []));
  }

  watchScoreLog(contestId: string, cb: (c: ScoreChange[]) => void) {
    return this.watch(() => cb(this.db.scoreLog?.[contestId] ?? []));
  }

  watchMyCall(contestId: string, cb: (call: OrgCall | null, pending: boolean) => void) {
    return this.watch(() => cb(this.db.calls?.[contestId] ?? null, false));
  }

  async sendCall(contestId: string, call: Omit<OrgCall, 'uid'>) {
    await this.commit((db) => (db.calls = { ...db.calls, [contestId]: { ...call, uid: 'local' } }));
  }

  async cancelCall(contestId: string) {
    await this.commit((db) => delete db.calls?.[contestId]);
  }

  watchCalls(contestId: string, cb: (c: OrgCall[]) => void) {
    return this.watch(() => cb([this.db.calls?.[contestId]].filter((c) => !!c && !c.closedAt) as OrgCall[]));
  }

  watchCallLog(contestId: string, cb: (c: OrgCall[]) => void) {
    return this.watch(() => cb(this.db.callLog?.[contestId] ?? []));
  }

  async takeCall(contestId: string, call: OrgCall, at: number, by: string) {
    await this.commit((db) => (db.calls = { ...db.calls, [contestId]: { ...call, takenAt: at, takenBy: by } }));
  }

  async closeCall(contestId: string, call: OrgCall, at: number) {
    await this.commit((db) => {
      delete db.calls?.[contestId];
      db.callLog = { ...db.callLog, [contestId]: [...(db.callLog?.[contestId] ?? []), { ...call, closedAt: at }] };
    });
  }

  watchConnection(cb: (s: Connection) => void) {
    cb('online');
    return () => undefined;
  }

  watchPending(cb: (count: number) => void) {
    cb(0);
    return () => undefined;
  }

  dispose() {
    this.listeners.clear();
  }
}
