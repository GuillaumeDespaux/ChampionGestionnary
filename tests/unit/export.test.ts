import assert from 'node:assert/strict';
import { test } from 'node:test';

import * as XLSX from 'xlsx';

import { resultFileName, resultHtml, resultSheets } from '../../src/lib/exportResults';
import type { Contest, Participant, Score } from '../../src/lib/types';

const contest = {
  id: 'c',
  name: 'Pizza <Lyon> & Été',
  discipline: 'Pizza',
  roles: [
    { id: 'fab', name: 'J Fab', criteria: [{ id: 'veste', group: 'Tenue', name: 'Veste', max: 6, kind: 'bool' }] },
    { id: 'cui', name: 'J Cuisine', criteria: [{ id: 'gout', group: 'Dégustation', name: 'Goût', max: 30 }] },
  ],
  seats: [
    { id: 's1', roleId: 'fab' },
    { id: 's2', roleId: 'cui' },
    { id: 's3', roleId: 'cui' },
  ],
  tables: [
    { id: 't1', name: 'Table 1', judges: {} },
    { id: 't2', name: 'Table 2', judges: {} },
  ],
  participantFields: [
    { id: 'v', name: 'Ville', kind: 'text' },
    { id: 'i', name: 'Interview', kind: 'icon', icon: 'mic' },
  ],
} as unknown as Contest;
const person = (id: string, bib: number, extra: Partial<Participant> = {}) =>
  ({ id, bib, name: `P${bib} NOM${bib}`, lastName: `Nom${bib}`, firstName: `P${bib}`, tableId: 't1', status: 'done', club: '', category: '', fields: { v: 'Lyon', i: 'Oui' }, ...extra }) as Participant;
const score = (p: string, t: string, s: string, roleId: string, judgeName: string, values: Record<string, number>, points: number) =>
  ({ id: `${p}_${t}_${s}`, participantId: p, tableId: t, seatId: s, roleId, judgeName, values, points, submittedAt: 1 }) as Score;

const people = [person('a', 1), person('b', 2, { fields: { v: '=1+1' } }), person('x', 3), person('w', 4, { status: 'withdrawn' })];
const scores = [
  score('a', 't1', 's1', 'fab', 'Ana', { veste: 100 }, 6),
  score('a', 't1', 's2', 'cui', 'Bob', { gout: 80 }, 24),
  score('a', 't1', 's3', 'cui', 'Cléo', { gout: 85 }, 25.5),
  score('b', 't1', 's1', 'fab', 'Ana', { veste: 0 }, 0),
  score('b', 't1', 's2', 'cui', 'Bob', { gout: 100 }, 30),
  score('b', 't2', 's3', 'cui', 'Dan', { gout: 10 }, 3),
];

test('classement : moyennes, total, candidats sans note à la fin', () => {
  const [ranking] = resultSheets(contest, people, scores);
  assert.deepEqual(ranking.rows[0], ['Rang', 'Dossard', 'Nom', 'Prénom', 'Ville', 'Interview', 'Table', 'Statut', 'J Fab (sur 6)', 'J Cuisine (sur 30)', 'Total avant pénalités', 'Pénalités', 'Motifs', 'Total (sur 36)', 'Notes reçues', 'Notes attendues', 'Égalité départagée par']);
  assert.deepEqual(ranking.rows[1].slice(0, 6), [1, 1, 'Nom1', 'P1', 'Lyon', 'Oui']);
  assert.deepEqual(ranking.rows[1].slice(8), [6, 24.75, 30.75, 0, '', 30.75, 3, 3, '']);
  assert.deepEqual(ranking.rows[2].slice(8), [0, 30, 30, 0, '', 30, 2, 3, '']);
  assert.deepEqual(ranking.rows.slice(3).map((r) => [r[0], r[1]]), [[null, 3], [null, 4]]);
  assert.ok(ranking.rows.every((r) => r.length === ranking.rows[0].length));
});

test('détail : une ligne par juge et par critère, notes hors classement signalées', () => {
  const [, detail] = resultSheets(contest, people, scores);
  assert.equal(detail.rows.length, 1 + scores.length);
  assert.deepEqual(detail.rows[1], [1, 'P1 NOM1', 'Table 1', 'J Fab', 'Ana', 'Tenue', 'Veste', 'Oui', 6, 6, 'Oui']);
  assert.deepEqual(detail.rows.find((r) => r[4] === 'Dan')?.slice(-1), ['Non']);
});

test('Excel : relu sans perte, un texte « =1+1 » ne devient pas une formule', () => {
  const book = XLSX.utils.book_new();
  for (const s of resultSheets(contest, people, scores)) XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(s.rows), s.name);
  const back = XLSX.read(XLSX.write(book, { type: 'array', bookType: 'xlsx' }), { type: 'array' });
  assert.deepEqual(back.SheetNames, ['Classement', 'Détail des notes']);
  assert.equal(back.Sheets.Classement.E3.v, '=1+1');
  assert.equal(back.Sheets.Classement.E3.f, undefined);
  assert.equal(back.Sheets.Classement.N2.v, 30.75);
});

test('pénalités : colonnes, motifs, disqualifié hors classement', () => {
  const pen = [
    { id: '1', participantId: 'a', kind: 'points' as const, name: 'Retard', points: 10, reason: 'appel manqué', at: 1 },
    { id: '2', participantId: 'b', kind: 'disqualified' as const, name: '', points: 0, reason: 'triche <x>', at: 1 },
  ];
  const [ranking, detail] = resultSheets(contest, people, scores, pen);
  assert.deepEqual(ranking.rows[1].slice(10), [30.75, -10, 'Retard −10 (appel manqué)', 20.75, 3, 3, '']);
  const b = ranking.rows.find((r) => r[1] === 2)!;
  assert.deepEqual([b[0], b[12], b[13]], [null, 'Disqualifié : triche <x>', null]);
  assert.deepEqual(detail.rows.find((r) => r[0] === 2)?.slice(-1), ['Non']);
  const html = resultHtml(contest, people, scores, 'x', pen);
  assert.ok(html.includes('Disqualifié : triche &lt;x&gt;') && html.includes('appel manqué'));
});

test('PDF : noms échappés, classement provisoire annoncé', () => {
  const html = resultHtml(contest, people, scores, '22/12/2026');
  assert.ok(html.includes('Pizza &lt;Lyon&gt; &amp; Été'));
  assert.ok(html.includes('il manque des notes pour 1 candidat.'));
  assert.ok(html.includes('30,75 / 36'));
  assert.ok(!html.includes('Dan'));
});

test('nom de fichier sans accents ni espaces', () => {
  assert.equal(resultFileName(contest, '2026-12-22'), 'classement-pizza-lyon-ete-2026-12-22');
});
