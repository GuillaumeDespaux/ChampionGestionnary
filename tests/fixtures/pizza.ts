import { flowOf } from '../../src/lib/phases';
import type { Contest, JuryRole, ParticipantField, Seat, Step } from '../../src/lib/types';

/** Un concours créé avant la 1.7.0, avec l'ancien modèle pizza : il doit continuer à marcher tel quel. */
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

const FIELDS: ParticipantField[] = [
  { id: 'ville', name: 'Ville', kind: 'text' },
  { id: 'ingredients', name: 'Ingrédients', kind: 'list', unit: 'g', showToSpeaker: true, showToJudge: true, quantityToJudge: true },
];

const STEPS: Step[] = [
  { id: 'preparation', name: 'Préparation', roleIds: [] },
  { id: 'fabrication', name: 'Fabrication', clock: true, timers: [{ id: 'installation', name: 'Installation', limitMin: 3, points: 0, perMinute: false, seats: [] }], roleIds: ['fab'] },
  { id: 'degustation', name: 'Dégustation', apart: true, roleIds: ['pizza', 'cuisine'] },
];

export const pizzaContest = (tableCount: number): Contest => ({
  id: 'pizza',
  createdAt: 0,
  name: 'Championnat Pizza',
  discipline: 'Pizza',
  status: 'draft',
  roles: PIZZA_ROLES,
  seats: PIZZA_SEATS,
  tables: Array.from({ length: tableCount }, (_, i) => ({ id: `t${i + 1}`, name: `Table ${i + 1}`, judges: {} })),
  participantFields: FIELDS,
  judges: [],
  placements: {},
  steps: STEPS,
  flow: flowOf({ roles: PIZZA_ROLES, steps: STEPS }),
  tastingTables: [{ id: 'd1', name: 'Dégustation 1', judges: {} }],
  speakerMessage: '',
});
