import assert from 'node:assert/strict';
import { test } from 'node:test';

import { fieldText, filledFields, knownItems, parseCell, parseQuantities, quantityText } from '../../src/lib/fields';
import { resultSheets } from '../../src/lib/exportResults';
import type { Contest, Participant, ParticipantField } from '../../src/lib/types';

const field: ParticipantField = { id: 'ing', name: 'Ingrédients', kind: 'list', unit: 'g', showToSpeaker: true, showToJudge: true, quantityToJudge: true };
const contest = { id: 'c', name: 'X', participantFields: [field], roles: [], seats: [], tables: [] } as unknown as Contest;
const julie = {
  id: 'p', bib: 4, name: 'Julie', tableId: null, status: 'arrived',
  fields: { ing: ['Tomate', 'Crème', 'Basilic'] },
  quantities: { ing: { tomate: '120', creme: '2 cl' } },
} as unknown as Participant;

test('le juge voit les quantités, le speaker seulement les noms', () => {
  assert.deepEqual(filledFields(contest, julie, 'showToJudge'), ['Ingrédients : Tomate 120 g, Crème 2 cl, Basilic']);
  assert.deepEqual(filledFields(contest, julie, 'showToSpeaker'), ['Ingrédients : Tomate, Crème, Basilic']);
  assert.deepEqual(filledFields(contest, julie), ['Ingrédients : Tomate 120 g, Crème 2 cl, Basilic']);
});

test('réglages inversés : speaker avec quantités, juge ne voit rien', () => {
  const c = { ...contest, participantFields: [{ ...field, quantityToSpeaker: true, showToJudge: false }] };
  assert.deepEqual(filledFields(c, julie, 'showToSpeaker'), ['Ingrédients : Tomate 120 g, Crème 2 cl, Basilic']);
  assert.deepEqual(filledFields(c, julie, 'showToJudge'), []);
});

test('liste simple convertie : noms gardés, quantités vides', () => {
  const old = { ...julie, quantities: undefined } as Participant;
  assert.equal(fieldText(old, field), 'Tomate, Crème, Basilic');
  assert.equal(fieldText(julie, { ...field, unit: undefined }), 'Tomate, Crème, Basilic');
});

test('import « Tomate:120; Mozzarella:80 » et variantes', () => {
  assert.deepEqual(parseQuantities('Tomate:120; Mozzarella:80 g; Basilic; Farine : 0,5 kg', 'g'), {
    names: ['Tomate', 'Mozzarella', 'Basilic', 'Farine'],
    quantities: { tomate: '120', mozzarella: '80', farine: '0,5 kg' },
  });
  assert.deepEqual(parseQuantities('Farine:0,5, Sel:3', 'kg'), { names: ['Farine', 'Sel'], quantities: { farine: '0,5', sel: '3' } });
  assert.deepEqual(parseQuantities('Tomate 120 g, Farine T55, tomate', 'g'), { names: ['Tomate', 'Farine T55'], quantities: { tomate: '120' } });
  assert.deepEqual(parseCell(field, 'Tomate:120; Basilic'), ['Tomate', 'Basilic']);
  assert.deepEqual(parseQuantities('', 'g'), { names: [], quantities: {} });
});

test('unité : ajoutée à un nombre seul, jamais à une quantité déjà complète', () => {
  assert.deepEqual(['120', '0,5', '2 kg', 'une pincée'].map((q) => quantityText(q, 'g')), ['120 g', '0,5 g', '2 kg', 'une pincée']);
});

test('noms proposés : sans doublon, les plus fréquents d’abord', () => {
  const other = { ...julie, id: 'q', fields: { ing: ['basilic', 'Olive'] } } as unknown as Participant;
  assert.deepEqual(knownItems([julie, other], field), ['Basilic', 'Crème', 'Olive', 'Tomate']);
});

test('export : quantités dans la colonne du champ', () => {
  const rows = resultSheets(contest, [julie], [])[0].rows;
  assert.equal(rows[1][rows[0].indexOf('Ingrédients')], 'Tomate 120 g, Crème 2 cl, Basilic');
});
