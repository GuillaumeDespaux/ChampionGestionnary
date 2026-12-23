import { flowOf, pizzaSteps } from './phases';
import type { JuryRole, NewContest, ParticipantField, Seat } from './types';
import { newId } from './types';

type Line = [group: string, name: string, max: number, kind?: 'bool'];

function role(id: string, name: string, lines: Line[]): JuryRole {
  return {
    id,
    name,
    criteria: lines.map(([group, n, max, kind], i) => ({
      id: `${id}-${i + 1}`,
      group,
      name: n,
      max,
      kind: kind ?? 'percent',
    })),
  };
}

/** Grille « Concours Pizza » (Résultats Bdx) : 1000 pts = Fab 250 + Pizza 450 + Cuisine 300. */
export const PIZZA_ROLES: JuryRole[] = [
  role('fab', 'J Fab', [
    ['Tenue', 'Couvre-chef', 6, 'bool'],
    ['Tenue', 'Veste', 6, 'bool'],
    ['Tenue', 'Tablier', 6, 'bool'],
    ['Tenue', 'Pantalon', 6, 'bool'],
    ['Tenue', 'Chaussures', 6, 'bool'],
    ['Hygiène', 'Lavage de main', 9],
    ['Hygiène', 'Ustensiles propres / Plan de travail', 36],
    ['Fabrication', 'Étalage', 90],
    ['Fabrication', 'Assemblage / Travail de pelles', 40],
    ['Organisation', 'Organisation', 45],
  ]),
  role('pizza', 'J Pizza', [
    ['Présentation', 'Rondeur', 30],
    ['Présentation', 'Harmonie', 30],
    ['Cuisson', 'Tenue', 60],
    ['Cuisson', 'Dessus', 60],
    ['Cuisson', 'Dessous', 60],
    ['Cuisson', 'Alvéolage / développement de la mie', 50],
    ['Technicité', "Technique et connaissance de l'empâtement", 60],
    ['Goût', 'Pâte · Acidité / Assaisonnement', 80],
    ['Goût', 'Garniture · Assaisonnement / Texture', 20],
  ]),
  role('cuisine', 'J Cuisine', [
    ['Présentation', 'Dressage / Harmonie', 100],
    ['Technicité', 'Technicité', 80],
    ['Goût', 'Pâte · Acidité / Assaisonnement', 20],
    ['Goût', 'Garniture · Assaisonnement', 50],
    ['Goût', 'Garniture · Association des saveurs', 50],
  ]),
];

/** Exemple donné : 1 juge Fab, 1 juge Pizza, 2 juges Cuisine par table. */
export const PIZZA_SEATS: Seat[] = [
  { id: 's1', roleId: 'fab' },
  { id: 's2', roleId: 'pizza' },
  { id: 's3', roleId: 'cuisine' },
  { id: 's4', roleId: 'cuisine' },
];

export const SIMPLE_ROLES: JuryRole[] = [
  role('jury', 'Jury', [
    ['Note', 'Technique', 40],
    ['Note', 'Présentation', 30],
    ['Note', 'Goût', 30],
  ]),
];

export const SIMPLE_SEATS: Seat[] = [
  { id: 's1', roleId: 'jury' },
  { id: 's2', roleId: 'jury' },
];

export type PresetId = 'pizza' | 'simple';

/** Exemples de champs : l'organisateur peut les changer ou les retirer. */
const PIZZA_FIELDS: ParticipantField[] = [
  { id: 'ville', name: 'Ville', kind: 'text' },
  { id: 'ingredients', name: 'Ingrédients', kind: 'list', unit: 'g', showToSpeaker: true, showToJudge: true, quantityToJudge: true },
];

export const PRESETS: Record<PresetId, { label: string; roles: JuryRole[]; seats: Seat[] }> = {
  pizza: { label: 'Grille Pizza (Fab / Pizza / Cuisine, 1000 pts)', roles: PIZZA_ROLES, seats: PIZZA_SEATS },
  simple: { label: 'Grille simple (2 juges, 100 pts)', roles: SIMPLE_ROLES, seats: SIMPLE_SEATS },
};

export function buildContest(name: string, discipline: string, preset: PresetId, tableCount: number): NewContest {
  const { roles, seats } = PRESETS[preset];
  return {
    name,
    discipline,
    status: 'draft',
    roles,
    seats,
    tables: Array.from({ length: tableCount }, (_, i) => ({
      id: newId() + i,
      name: tableCount === 1 ? 'Jury' : `Table ${i + 1}`,
      judges: {},
    })),
    participantFields: preset === 'pizza' ? PIZZA_FIELDS : [],
    judges: [],
    placements: {},
    // Parcours de départ : préparation (sautée tant qu'aucun jury n'y est), fabrication, dégustation à une table à part.
    ...(preset === 'pizza' && { steps: pizzaSteps(roles), flow: flowOf({ roles, steps: pizzaSteps(roles) }), tastingTables: [{ id: `${newId()}d`, name: 'Dégustation 1', judges: {} }] }),
    speakerMessage: '',
  };
}
