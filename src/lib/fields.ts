import { newId, type Contest, type FieldKind, type FieldValue, type Participant, type ParticipantField, type Quantities } from './types';

export const FIELD_KIND_LABELS: Record<FieldKind, string> = {
  text: 'Texte',
  number: 'Nombre',
  list: 'Liste',
  choice: 'Choix',
  bool: 'Oui / Non',
  icon: 'Icône',
};

export const FIELD_KIND_HELP: Record<FieldKind, string> = {
  text: 'Un texte libre. Ex. Ville : Lyon.',
  number: 'Un nombre. Ex. Âge : 32.',
  list: 'Plusieurs valeurs libres. Ex. Matériel : clé, tournevis, chiffon.',
  choice: "Une seule valeur parmi celles que tu proposes. Ex. Niveau : amateur ou pro.",
  bool: 'Une question fermée. Ex. Première participation : Oui.',
  icon: "Une icône en évidence si c'est oui, rien du tout sinon. Ex. Interview, avec un micro.",
};

/** Compare les noms sans tenir compte des accents, des majuscules ni des espaces autour. */
export const norm = (s: unknown) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

/** Champs d'origine : gardés pour les concours créés avant les champs personnalisés. */
const LEGACY_FIELDS: ParticipantField[] = [
  { id: 'club', name: 'Club', kind: 'text', showToSpeaker: true, showToJudge: true },
  { id: 'category', name: 'Catégorie', kind: 'text', showToSpeaker: true, showToJudge: true },
];

export function contestFields(contest: Contest): ParticipantField[] {
  return contest.participantFields ?? LEGACY_FIELDS;
}

const RESERVED = ['numero', 'dossard', 'nom', 'prenom'];

/** Message d'erreur si le nom ne peut pas être utilisé, sinon null. */
export function fieldNameError(name: string, others: ParticipantField[]): string | null {
  const n = norm(name);
  if (!n) return null;
  if (RESERVED.includes(n)) return 'Ce champ existe déjà par défaut.';
  if (others.some((f) => norm(f.name) === n)) return 'Un champ porte déjà ce nom.';
  return null;
}

export type FieldFlags = Required<Pick<ParticipantField, 'required' | 'showToSpeaker' | 'showToJudge'>> &
  Pick<ParticipantField, 'unit' | 'quantityToSpeaker' | 'quantityToJudge'>;
export const NO_FLAGS: FieldFlags = { required: false, showToSpeaker: false, showToJudge: false };

/** « Club » et « Catégorie » gardent un identifiant fixe, celui des participants déjà enregistrés. */
export function makeField(name: string, kind: FieldKind, options: string[] = [], flags = NO_FLAGS, icon?: string): ParticipantField {
  const n = norm(name);
  const single = kind === 'text' || kind === 'choice';
  const id = single && n === 'categorie' ? 'category' : single && n === 'club' ? 'club' : newId();
  return { id, name: name.trim(), kind, ...flags, ...(kind === 'choice' ? { options } : {}), ...(kind === 'icon' && icon ? { icon } : {}) };
}

export function fieldValue(p: Participant, f: ParticipantField): FieldValue {
  const v = p.fields?.[f.id];
  if (v !== undefined) return v;
  if (f.id === 'club') return p.club;
  if (f.id === 'category') return p.category;
  return f.kind === 'list' ? [] : '';
}

// --- Listes avec quantités (ex. Matériel : Vis 12 pièces) ---

export const UNITS = ['pièces', 'g', 'kg', 'ml', 'cl', 'l', 'mm', 'cm', 'm'];
export const hasQuantities = (f: ParticipantField) => f.kind === 'list' && !!f.unit;
/** Une quantité suit le nom de son élément, quel que soit l'ordre de la liste. */
export const quantityKey = (name: string) => norm(name);

/** « 120 » → « 120 g ». Une quantité écrite avec sa propre unité (« 2 kg », « une poignée ») reste telle quelle. */
export function quantityText(quantity: string, unit: string): string {
  const q = quantity.trim();
  return /^\d+([.,]\d+)?$/.test(q) ? `${q} ${unit}` : q;
}

/** « Vis:120; Colle:80 g; Chiffon » : noms et quantités. Entre virgules, « 0,5 » reste un nombre. */
export function parseQuantities(text: string, unit: string): { names: string[]; quantities: Record<string, string> } {
  const names: string[] = [];
  const quantities: Record<string, string> = {};
  for (const part of text.split(/[;\n]/.test(text) ? /[;\n]/ : /,(?!\d)/)) {
    // « Vis:120 », « Vis = 120 g », ou « Vis 120 g » si l'unité est écrite.
    const m =
      /^(.*?)\s*[:=]\s*(.*)$/.exec(part.trim()) ?? /^(.*?\S)\s+(\d+(?:[.,]\d+)?\s*(?:mg|kg|g|ml|cl|l|mm|cm|m|pi[eè]ces?))$/i.exec(part.trim());
    const name = (m ? m[1] : part).trim();
    if (!name) continue;
    if (!names.some((n) => norm(n) === norm(name))) names.push(name);
    const own = /^(\d+(?:[.,]\d+)?)\s*(\D+)$/.exec((m?.[2] ?? '').trim());
    const quantity = own && norm(own[2]) === norm(unit) ? own[1] : (m?.[2] ?? '').trim();
    if (quantity) quantities[quantityKey(name)] = quantity;
  }
  return { names, quantities };
}

/** Valeur affichée d'un champ. `quantities` : avec les quantités, si le champ en a. */
export function fieldText(p: Participant, f: ParticipantField, quantities = true): string {
  const v = fieldValue(p, f);
  if (!Array.isArray(v) || !hasQuantities(f) || !quantities) return valueText(v);
  return v
    .map((name) => {
      const q = p.quantities?.[f.id]?.[quantityKey(name)];
      return q ? `${name} ${quantityText(q, f.unit!)}` : name;
    })
    .join(', ');
}

/** Noms déjà saisis pour ce champ dans le concours, du plus fréquent au plus rare. */
export function knownItems(participants: Participant[], f: ParticipantField): string[] {
  const seen = new Map<string, { name: string; count: number }>();
  for (const p of participants) {
    const v = fieldValue(p, f);
    for (const name of Array.isArray(v) ? v : []) {
      const e = seen.get(norm(name));
      if (e) e.count++;
      else seen.set(norm(name), { name, count: 1 });
    }
  }
  return [...seen.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'fr')).map((e) => e.name);
}

export function valueText(v: FieldValue): string {
  return Array.isArray(v) ? v.join(', ') : v;
}

/** Champs « Icône » à oui pour ce participant. */
export function iconFields(contest: Contest, p: Participant, screen?: 'showToSpeaker' | 'showToJudge'): ParticipantField[] {
  return contestFields(contest).filter((f) => f.kind === 'icon' && (!screen || f[screen]) && fieldValue(p, f) === 'Oui');
}

/** L'organisateur et l'accueil saisissent les quantités : ils les voient toujours. */
const showsQuantities = (f: ParticipantField, screen?: 'showToSpeaker' | 'showToJudge') =>
  !screen || !!(screen === 'showToJudge' ? f.quantityToJudge : f.quantityToSpeaker);

/** Champs remplis d'un participant, sans les icônes : nom du champ et valeur. `screen` : seulement ceux visibles sur cet écran. */
export function fieldRows(contest: Contest, p: Participant, screen?: 'showToSpeaker' | 'showToJudge'): { id: string; label: string; value: string }[] {
  return contestFields(contest).flatMap((f) => {
    const value = f.kind === 'icon' || (screen && !f[screen]) ? '' : fieldText(p, f, showsQuantities(f, screen));
    return value ? [{ id: f.id, label: f.name, value }] : [];
  });
}

/** Les mêmes, prêts à afficher sur une ligne. Ex. « Ville : Lyon ». */
export function filledFields(contest: Contest, p: Participant, screen?: 'showToSpeaker' | 'showToJudge'): string[] {
  return fieldRows(contest, p, screen).map((r) => (r.id === 'club' || r.id === 'category' ? r.value : `${r.label} : ${r.value}`));
}

/** « NOM Prénom », pour les listes. */
export function listName(p: Participant): string {
  return p.lastName ? [p.lastName.toLocaleUpperCase('fr'), p.firstName].filter(Boolean).join(' ') : p.name;
}

/** Anciens participants (nom en un seul morceau) : le premier mot est pris comme prénom. */
export function splitName(p: Participant): { lastName: string; firstName: string } {
  if (p.lastName !== undefined) return { lastName: p.lastName, firstName: p.firstName ?? '' };
  const [first, ...rest] = p.name.trim().split(/\s+/);
  return rest.length ? { firstName: first, lastName: rest.join(' ') } : { firstName: '', lastName: first };
}

export function missingRequired(fields: ParticipantField[], values: Record<string, FieldValue>): ParticipantField[] {
  return fields.filter((f) => f.required && f.kind !== 'icon' && !valueText(values[f.id] ?? '').trim());
}

export function splitList(text: string): string[] {
  return text
    .split(/[,;\n]/)
    .map((x) => x.trim())
    .filter(Boolean);
}

/** Ajoute des valeurs à une liste, sans doublon. */
export function mergeList(items: string[], text: string): string[] {
  const out = [...items];
  for (const x of splitList(text)) if (!out.some((o) => norm(o) === norm(x))) out.push(x);
  return out;
}

/** Convertit une cellule de fichier (texte) selon le type du champ. */
export function parseCell(f: ParticipantField, cell: string): FieldValue {
  if (hasQuantities(f)) return parseQuantities(cell, f.unit!).names;
  if (f.kind === 'list') return mergeList([], cell);
  if (f.kind === 'number') return cleanNumber(cell);
  if (f.kind === 'bool' || f.kind === 'icon') {
    const n = norm(cell);
    if (['oui', 'o', 'x', '1', 'vrai', 'true', 'yes'].includes(n)) return 'Oui';
    if (f.kind === 'icon') return '';
    return ['non', 'n', '0', 'faux', 'false', 'no'].includes(n) ? 'Non' : '';
  }
  if (f.kind === 'choice') return f.options?.find((o) => norm(o) === norm(cell)) ?? cell;
  return cell;
}

/** Garde un nombre valide (virgule ou point), sinon vide. */
export function cleanNumber(text: string): string {
  const t = text.replace(/\s/g, '');
  return t && Number.isFinite(Number(t.replace(',', '.'))) ? t : '';
}

/** Données à enregistrer pour un participant. */
export function participantData(lastName: string, firstName: string, fields: Record<string, FieldValue>, quantities: Quantities = {}) {
  const last = lastName.trim();
  const first = firstName.trim();
  return {
    lastName: last,
    firstName: first,
    name: [first, last.toLocaleUpperCase('fr')].filter(Boolean).join(' '),
    fields,
    quantities,
    club: valueText(fields.club ?? ''),
    category: valueText(fields.category ?? ''),
  };
}

/** Numéros portés par plusieurs participants (ajouts simultanés ou hors ligne), dans l'ordre. */
export function duplicateBibs(participants: Participant[]): number[] {
  const count = new Map<number, number>();
  for (const p of participants) count.set(p.bib, (count.get(p.bib) ?? 0) + 1);
  return [...count].filter(([bib, n]) => bib > 0 && n > 1).map(([bib]) => bib).sort((a, b) => a - b);
}
