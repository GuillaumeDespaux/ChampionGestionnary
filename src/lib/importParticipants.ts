import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import * as XLSX from 'xlsx';

export interface ImportRow {
  bib?: number;
  name: string;
  club: string;
  category: string;
}

const norm = (s: unknown) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

const KEYS = {
  bib: ['dossard', 'numero', 'num', 'n°', 'no', 'bib', 'ordre'],
  last: ['nom', 'name', 'candidat', 'participant', 'nom complet'],
  first: ['prenom', 'firstname', 'first name'],
  club: ['club', 'etablissement', 'restaurant', 'pizzeria', 'entreprise', 'societe', 'equipe', 'ville'],
  category: ['categorie', 'category', 'cat', 'catégorie'],
};

function findCol(headers: string[], keys: string[]): number {
  const h = headers.map(norm);
  const exact = h.findIndex((x) => keys.includes(x));
  return exact >= 0 ? exact : h.findIndex((x) => keys.some((k) => k.length > 2 && x.includes(k)));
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

/** Lit la 1re feuille d'un Excel (.xlsx/.xls) ou d'un CSV. Colonnes reconnues : Dossard, Nom, Prénom, Club/Établissement, Catégorie. */
export function parseSheet(data: Uint8Array): ImportRow[] {
  const wb = readWorkbook(data);
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, blankrows: false, raw: false });
  if (!rows.length) return [];
  const headers = (rows[0] as unknown[]).map(String);
  const col = {
    bib: findCol(headers, KEYS.bib),
    last: findCol(headers, KEYS.last),
    first: findCol(headers, KEYS.first),
    club: findCol(headers, KEYS.club),
    category: findCol(headers, KEYS.category),
  };
  const hasHeader = col.last >= 0 || col.first >= 0;
  // Sans en-tête reconnu : colonnes dans l'ordre Nom, Club, Catégorie.
  if (!hasHeader) Object.assign(col, { bib: -1, last: 0, first: -1, club: 1, category: 2 });
  const get = (r: unknown[], i: number) => (i >= 0 ? String(r[i] ?? '').trim() : '');
  return rows
    .slice(hasHeader ? 1 : 0)
    .map((r) => {
      const name = [get(r, col.first), get(r, col.last)].filter(Boolean).join(' ');
      const bib = parseInt(get(r, col.bib), 10);
      return { name, club: get(r, col.club), category: get(r, col.category), bib: Number.isFinite(bib) ? bib : undefined };
    })
    .filter((r) => r.name);
}

/** Ouvre le sélecteur de fichiers Android et renvoie les lignes lues (null si annulé). */
export async function pickParticipantsFile(): Promise<ImportRow[] | null> {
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
  return parseSheet(bytes);
}
