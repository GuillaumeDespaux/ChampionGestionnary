import { contestFields, fieldText, iconFields, splitName } from './fields';
import { penaltiesOf, stageLabel, type PenaltyResult } from './passage';
import { allPlaces, countsFor, momentOf, PREP, stepsOf } from './phases';
import { computeResult, maxTotal, ranking, roleMax, scorePoints, strayMarks, toPoints, type Result } from './scoring';
import { type Contest, type Criterion, type Participant, type Penalty, type Score } from './types';

export type Cell = string | number | null;
export interface Sheet {
  name: string;
  rows: Cell[][];
}

const round = (n: number | null | undefined) => (n === null || n === undefined ? null : Math.round(n * 100) / 100);
const tableName = (c: Contest, id: string | null) => allPlaces(c).find((t) => t.id === id)?.name ?? '';

/** Candidats classés, puis ceux qui n'ont pas de note (sans rang). */
function allRows(contest: Contest, participants: Participant[], scores: Score[], penalties: Penalty[]) {
  const ranked = ranking(contest, participants, scores, undefined, penalties);
  const has = new Set(ranked.map((r) => r.participant.id));
  return { ranked, others: participants.filter((p) => !has.has(p.id)).sort((a, b) => a.bib - b.bib) };
}

const reasons = (x: PenaltyResult) =>
  [x.disqualified && `Disqualifié : ${x.disqualified}`, ...x.lines.map((l) => `${l.name} −${round(l.points)}${l.reason ? ` (${l.reason})` : ''}`)]
    .filter(Boolean)
    .join(' ; ');

function answer(c: Criterion, v: number | undefined): Cell {
  if (v === undefined) return null;
  return c.kind === 'bool' ? (v === 100 ? 'Oui' : 'Non') : v;
}

/** Deux feuilles : le classement, et une ligne par juge et par critère. */
export function resultSheets(contest: Contest, participants: Participant[], scores: Score[], penalties: Penalty[] = []): Sheet[] {
  const fields = contestFields(contest);
  const { ranked, others } = allRows(contest, participants, scores, penalties);
  const person = (p: Participant): Cell[] => {
    const { lastName, firstName } = splitName(p);
    return [p.bib, lastName, firstName, ...fields.map((f) => fieldText(p, f)), tableName(contest, p.tableId), stageLabel(contest, scores, p)];
  };
  const rankingRows: Cell[][] = [
    [
      'Rang',
      'Dossard',
      'Nom',
      'Prénom',
      ...fields.map((f) => f.name),
      'Table',
      'Statut',
      ...contest.roles.map((r) => `${r.name} (sur ${round(roleMax(r))})`),
      'Total avant pénalités',
      'Pénalités',
      'Motifs',
      `Total (sur ${round(maxTotal(contest))})`,
      'Notes reçues',
      'Notes attendues',
      'Égalité départagée par',
    ],
    ...ranked.map((r) => [r.rank, ...person(r.participant), ...r.perRole.map((x) => round(x.average)), round(r.gross), round(-r.penalties.points) || 0, reasons(r.penalties), round(r.total), r.received, r.expected, r.tieBrokenBy ?? '']),
    ...others.map((p) => {
      const r = computeResult(contest, p, scores, penalties);
      return [null, ...person(p), ...r.perRole.map((x) => round(x.average)), round(r.gross), round(-r.penalties.points) || 0, reasons(r.penalties), null, r.received, r.expected, ''];
    }),
  ];

  const detail: Cell[][] = [
    ['Dossard', 'Candidat', 'Table', 'Type de jury', 'Juge', 'Catégorie', 'Critère', 'Note', 'Points', 'Points max', 'Compte dans le classement'],
  ];
  for (const p of [...ranked.map((r) => r.participant), ...others]) {
    const stray = new Set(strayMarks(contest, p, scores).map((s) => s.id));
    for (const s of scores.filter((x) => x.participantId === p.id)) {
      const role = contest.roles.find((r) => r.id === s.roleId);
      for (const c of role?.criteria ?? [])
        detail.push([
          p.bib,
          p.name,
          s.tableId === PREP ? stepsOf(contest)[momentOf(contest, s.roleId).step].name : tableName(contest, s.tableId),
          role!.name,
          s.judgeName,
          c.group,
          c.name,
          answer(c, s.values[c.id]),
          round(toPoints(c, s.values[c.id])),
          round(c.max),
          stray.has(s.id) || p.status === 'withdrawn' || penalties.some((x) => x.participantId === p.id && x.kind === 'disqualified') ? 'Non' : 'Oui',
        ]);
    }
  }
  return [
    { name: 'Classement', rows: rankingRows },
    { name: 'Détail des notes', rows: detail },
  ];
}

const esc = (v: unknown) =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
const num = (n: number | null | undefined) => (n === null || n === undefined ? '–' : String(round(n)).replace('.', ','));

function candidateHtml(contest: Contest, r: Result, scores: Score[]): string {
  const p = r.participant;
  const blocks = contest.roles.map((role) => {
    const marks = scores.filter((s) => countsFor(contest, s, p) && s.roleId === role.id);
    if (!marks.length) return `<p class="muted">${esc(role.name)} : aucune note</p>`;
    const head = marks.map((s) => `<th class="n">${esc(s.judgeName || 'Juge')}</th>`).join('');
    const body = role.criteria
      .map((c) => {
        const cells = marks
          .map((s) => `<td class="n">${esc(answer(c, s.values[c.id]) ?? '–')} <span class="muted">(${num(toPoints(c, s.values[c.id]))})</span></td>`)
          .join('');
        return `<tr><td>${esc(c.group ? `${c.group} · ${c.name}` : c.name)}</td>${cells}<td class="n muted">${num(c.max)}</td></tr>`;
      })
      .join('');
    const totals = marks.map((s) => `<td class="n"><b>${num(scorePoints(contest, s))}</b></td>`).join('');
    return `<table><thead><tr><th>${esc(role.name)}</th>${head}<th class="n">Max</th></tr></thead><tbody>${body}<tr class="total"><td>Total</td>${totals}<td class="n">${num(roleMax(role))}</td></tr></tbody></table>`;
  });
  return `<section><h2>${r.rank}. ${esc(p.name)} <span class="muted">dossard ${p.bib}</span><span class="score">${num(r.total)} / ${num(maxTotal(contest))}</span></h2>${r.penalties.lines.length ? `<p><b>Pénalités :</b> ${esc(reasons(r.penalties))}</p>` : ''}${blocks.join('')}</section>`;
}

/** Page A4 : le classement, puis le détail de chaque candidat classé. */
export function resultHtml(contest: Contest, participants: Participant[], scores: Score[], date: string, penalties: Penalty[] = []): string {
  const { ranked, others } = allRows(contest, participants, scores, penalties);
  const out = others.filter((p) => penaltiesOf(contest, p, penalties).disqualified);
  const rest = others.filter((p) => !out.includes(p));
  const incomplete = ranked.filter((r) => !r.complete).length;
  const line = (p: Participant) =>
    [...contestFields(contest).filter((f) => f.kind !== 'icon').map((f) => fieldText(p, f)), ...iconFields(contest, p).map((f) => f.name)]
      .filter(Boolean)
      .join(' · ');
  const rows = ranked
    .map(
      (r) =>
        `<tr><td class="n"><b>${r.rank}</b></td><td class="n">${r.participant.bib}</td><td><b>${esc(r.participant.name)}</b><div class="muted">${esc(line(r.participant))}</div>${r.tieBrokenBy ? `<div class="muted">Égalité départagée par ${esc(r.tieBrokenBy)}</div>` : ''}</td>${r.perRole
          .map((x) => `<td class="n">${num(x.average)}</td>`)
          .join('')}<td class="n"><b>${num(r.total)}</b>${r.penalties.points ? `<div class="muted">dont −${num(r.penalties.points)}</div>` : ''}${r.complete ? '' : `<div class="muted">${r.received}/${r.expected} notes</div>`}</td></tr>`,
    )
    .join('');
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><style>
@page { size: A4; margin: 14mm; }
body { font-family: Roboto, Helvetica, Arial, sans-serif; font-size: 11px; color: #0f172a; }
h1 { font-size: 22px; margin: 0; } h2 { font-size: 14px; margin: 0 0 6px; }
.muted { color: #475569; font-weight: 400; } .score { float: right; }
table { width: 100%; border-collapse: collapse; margin: 8px 0; }
th, td { text-align: left; padding: 4px 6px; border-bottom: 1px solid #cbd5e1; vertical-align: top; }
th { background: #eef2f7; } .n { text-align: right; } .total td { border-top: 1px solid #0f172a; }
thead { display: table-header-group; } tr { page-break-inside: avoid; }
section { page-break-before: always; }
</style></head><body>
<h1>${esc(contest.name)}</h1><p class="muted">${esc([contest.discipline, date].filter(Boolean).join(' · '))}</p>
${incomplete ? `<p><b>Classement provisoire :</b> il manque des notes pour ${incomplete} candidat${incomplete > 1 ? 's' : ''}.</p>` : ''}
<table><thead><tr><th class="n">Rang</th><th class="n">N°</th><th>Candidat</th>${contest.roles
    .map((r) => `<th class="n">${esc(r.name)} /${num(roleMax(r))}</th>`)
    .join('')}<th class="n">Total /${num(maxTotal(contest))}</th></tr></thead><tbody>${rows}</tbody></table>
${out.map((p) => `<p><b>${esc(`${p.bib}. ${p.name}`)}</b> : ${esc(reasons(penaltiesOf(contest, p, penalties)))}</p>`).join('')}
${rest.length ? `<p class="muted">Sans note ou forfait : ${esc(rest.map((p) => `${p.bib}. ${p.name}`).join(', '))}.</p>` : ''}
${ranked.map((r) => candidateHtml(contest, r, scores)).join('')}
</body></html>`;
}

/** « classement-trophee-lyon-2026-12-22 » : accepté par toutes les applis. */
export function resultFileName(contest: Contest, day: string): string {
  const name = contest.name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
  return ['classement', name, day].filter(Boolean).join('-');
}
