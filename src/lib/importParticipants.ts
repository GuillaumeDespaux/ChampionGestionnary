import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import * as XLSX from 'xlsx';

import { norm } from './fields';
import type { ParticipantField } from './types';

export interface ImportRow {
  bib?: number;
  lastName: string;
  firstName: string;
  /** Autres colonnes : titre → contenu. */
  cells: Record<string, string>;
}

export interface ImportSheet {
  rows: ImportRow[];
  /** Titres des autres colonnes (ni dossard, ni nom, ni prénom). */
  headers: string[];
}

const KEYS = {
  bib: ['dossard', 'numero', 'num', 'n°', 'no', 'bib', 'ordre'],
  first: ['prenom', 'firstname', 'first name'],
  last: ['nom', 'name', 'candidat', 'participant', 'nom complet'],
};

/** Autres titres acceptés pour les champs Club et Catégorie. */
const SYNONYMS: Record<string, string[]> = {
  club: ['etablissement', 'restaurant', 'pizzeria', 'entreprise', 'societe', 'equipe'],
  category: ['category', 'cat'],
};

/** Mot entier : « Nombre » ne doit pas être pris pour « Nom ». */
const hasWord = (header: string, word: string) => header.split(/[^a-z0-9]+/).includes(word);

/** Champ du concours qui correspond à un titre de colonne. */
export function fieldForHeader(header: string, fields: ParticipantField[]): ParticipantField | undefined {
  const h = norm(header);
  return fields.find((f) => norm(f.name) === h) ?? fields.find((f) => SYNONYMS[f.id]?.some((k) => hasWord(h, k)));
}

/** Décode des octets UTF-8 ; renvoie null si ce n'est pas de l'UTF-8 valide. */
function decodeUtf8(b: Uint8Array): string | null {
  let out = '';
  for (let i = b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf ? 3 : 0; i < b.length; ) {
    const c = b[i];
    let cp: number;
    let n: number;
    if (c < 0x80) [cp, n] = [c, 1];
    else if (c >> 5 === 0x6) [cp, n] = [c & 0x1f, 2];
    else if (c >> 4 === 0xe) [cp, n] = [c & 0x0f, 3];
    else if (c >> 3 === 0x1e) [cp, n] = [c & 0x07, 4];
    else return null;
    for (let k = 1; k < n; k++) {
      if (i + k >= b.length || b[i + k] >> 6 !== 0x2) return null;
      cp = (cp << 6) | (b[i + k] & 0x3f);
    }
    out += String.fromCodePoint(cp);
    i += n;
  }
  return out;
}

/** CSV : UTF-8 si valide, sinon Windows-1252/Latin-1 (CSV exportés par Excel en français). */
function readWorkbook(data: Uint8Array): XLSX.WorkBook {
  const isZip = data[0] === 0x50 && data[1] === 0x4b; // .xlsx
  const isOle = data[0] === 0xd0 && data[1] === 0xcf; // .xls
  if (isZip || isOle) return XLSX.read(data, { type: 'array' });
  const text = decodeUtf8(data) ?? Array.from(data, (x) => String.fromCharCode(x)).join('');
  return XLSX.read(text, { type: 'string' });
}

/**
 * Lit la 1re feuille d'un Excel (.xlsx/.xls) ou d'un CSV : Dossard, Nom, Prénom, puis toutes les autres colonnes.
 * `fields` évite qu'un champ du concours (ex. « Numéro de téléphone ») soit pris pour le dossard ou le nom.
 */
export function parseSheet(data: Uint8Array, fields: ParticipantField[]): ImportSheet {
  const wb = readWorkbook(data);
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, blankrows: false, raw: false });
  if (!rows.length) return { rows: [], headers: [] };
  const titles = Array.from(rows[0] as unknown[], (h) => String(h ?? '').trim());
  const own = titles.map((h) => fields.some((f) => norm(f.name) === norm(h)));
  const used = new Set<number>();
  const find = (keys: string[], fuzzy: boolean) => {
    const free = (i: number) => !used.has(i) && !own[i];
    let i = titles.findIndex((h, k) => free(k) && keys.includes(norm(h)));
    if (i < 0 && fuzzy) i = titles.findIndex((h, k) => free(k) && keys.some((x) => hasWord(norm(h), x)));
    if (i >= 0) used.add(i);
    return i;
  };
  // Le prénom avant le nom : « Prénom » contient « nom ».
  const col = { first: find(KEYS.first, true), last: find(KEYS.last, true), bib: find(KEYS.bib, false) };
  if (col.bib < 0) col.bib = find(['dossard'], true);
  const hasHeader = col.last >= 0 || col.first >= 0;
  // Sans titres reconnus : le nom, puis les champs du concours dans l'ordre.
  const extra: [number, string][] = hasHeader
    ? titles.flatMap((h, i): [number, string][] => (h && !used.has(i) ? [[i, h]] : []))
    : fields.map((f, i): [number, string] => [i + 1, f.name]);
  if (!hasHeader) Object.assign(col, { bib: -1, last: 0, first: -1 });
  const get = (r: unknown[], i: number) => (i >= 0 ? String(r[i] ?? '').trim() : '');
  return {
    headers: extra.map(([, h]) => h),
    rows: rows
      .slice(hasHeader ? 1 : 0)
      .map((r) => {
        const bib = parseInt(get(r, col.bib), 10);
        return {
          lastName: get(r, col.last),
          firstName: get(r, col.first),
          bib: bib > 0 ? bib : undefined,
          cells: Object.fromEntries(extra.map(([i, h]) => [h, get(r, i)])),
        };
      })
      .filter((r) => r.lastName || r.firstName),
  };
}

/** Ouvre le sélecteur de fichiers Android et renvoie les lignes lues (null si annulé). */
export async function pickParticipantsFile(fields: ParticipantField[]): Promise<ImportSheet | null> {
  const res = await DocumentPicker.getDocumentAsync({
    type: [
      'text/csv',
      'text/comma-separated-values',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      '*/*',
    ],
    copyToCacheDirectory: true,
  });
  if (res.canceled || !res.assets?.length) return null;
  const bytes = await new File(res.assets[0].uri).bytes();
  return parseSheet(bytes, fields);
}
