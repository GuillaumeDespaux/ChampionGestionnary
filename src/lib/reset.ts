import { requeuePatch } from './passage';
import { runKeys } from './timers';
import { newId, type MarksReset, type Participant, type Penalty, type Score, type TimerRun } from './types';

export interface ResetChoice {
  /** Efface aussi les pénalités et la disqualification. */
  penalties: boolean;
  /** Le passage est à refaire : chrono à zéro, le candidat redevient « Arrivé ». */
  redo: boolean;
}

/** Une décision sur le temps n'a de sens qu'avec son chrono : elle part avec lui, pas avec les autres pénalités. */
const aboutTime = (x: Penalty) => x.kind === 'timeWaived' || x.kind === 'timeCounted';

/** Suppression d'un participant : la ligne d'historique garde son nom, ses notes, ses pénalités et son chrono. */
export const makeDeletion = (p: Participant, scores: Score[], penalties: Penalty[], who: { uid: string | null; device: string; reason: string; at: number }): MarksReset => ({
  ...makeReset(p, scores, penalties, { penalties: true, redo: true }, who).reset,
  deleted: { bib: p.bib, name: p.name },
});

/** Remise à zéro d'un candidat : la ligne d'historique avec tout ce qui est effacé, et la fiche à modifier. */
export function makeReset(
  p: Participant,
  scores: Score[],
  penalties: Penalty[],
  choice: ResetChoice,
  who: { uid: string | null; device: string; reason: string; at: number },
): { reset: MarksReset; patch: Partial<Participant> } {
  const timers = Object.fromEntries(runKeys(p).map((k) => [k.slice('timer_'.length), p[k] as TimerRun]));
  return {
    reset: {
      id: newId(),
      participantId: p.id,
      ...who,
      // À toutes les tables, juges itinérants compris.
      marks: scores.filter((s) => s.participantId === p.id),
      penalties: penalties.filter((x) => x.participantId === p.id && (aboutTime(x) ? choice.redo : choice.penalties)),
      clock: choice.redo ? { startedAt: p.startedAt, endedAt: p.endedAt } : null,
      ...(choice.redo && Object.keys(timers).length && { timers }),
    },
    // Il recommence à la première étape d'avant ou d'après le chrono.
    patch: { markRound: (p.markRound ?? 0) + 1, step: 0, ...(choice.redo && requeuePatch(p)) },
  };
}
