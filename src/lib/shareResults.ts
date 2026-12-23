import { File, Paths } from 'expo-file-system';
import { printToFileAsync } from 'expo-print';
import { shareAsync } from 'expo-sharing';
import * as XLSX from 'xlsx';

import { resultFileName, resultHtml, resultSheets } from './exportResults';
import type { Contest, Participant, Penalty, Score } from './types';

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Fichier du cache avec un nom lisible ; celui d'un export précédent est remplacé. */
function target(name: string) {
  const f = new File(Paths.cache, name);
  if (f.exists) f.delete();
  return f;
}

/** Crée le fichier puis ouvre le partage Android (Drive, e-mail, clé USB…). */
export async function shareResults(kind: 'xlsx' | 'pdf', contest: Contest, participants: Participant[], scores: Score[], penalties: Penalty[]) {
  const now = new Date();
  const p2 = (n: number) => String(n).padStart(2, '0');
  const day = `${now.getFullYear()}-${p2(now.getMonth() + 1)}-${p2(now.getDate())}`;
  const file = target(`${resultFileName(contest, day)}.${kind}`);
  if (kind === 'xlsx') {
    const book = XLSX.utils.book_new();
    for (const s of resultSheets(contest, participants, scores, penalties)) {
      const sheet = XLSX.utils.aoa_to_sheet(s.rows);
      sheet['!cols'] = s.rows[0].map((_, i) => ({ wch: Math.min(40, Math.max(...s.rows.map((r) => String(r[i] ?? '').length)) + 2) }));
      XLSX.utils.book_append_sheet(book, sheet, s.name);
    }
    file.create();
    await file.write(new Uint8Array(XLSX.write(book, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer));
  } else {
    const date = `${p2(now.getDate())}/${p2(now.getMonth() + 1)}/${now.getFullYear()} à ${p2(now.getHours())} h ${p2(now.getMinutes())}`;
    const pdf = await printToFileAsync({ html: resultHtml(contest, participants, scores, date, penalties), width: 595, height: 842 });
    await new File(pdf.uri).move(file);
  }
  await shareAsync(file.uri, { mimeType: kind === 'xlsx' ? XLSX_MIME : 'application/pdf', dialogTitle: 'Envoyer les résultats' });
}
