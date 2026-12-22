import assert from 'node:assert/strict';
import { test } from 'node:test';

import { duplicateBibs } from '../../src/lib/fields';
import type { Participant } from '../../src/lib/types';

test('numéros en double : chacun une fois, dans l’ordre, sans les numéros vides', () => {
  const list = [14, 2, 7, 14, 2, 14, 0, 0].map((bib) => ({ bib }) as Participant);
  assert.deepEqual(duplicateBibs(list), [2, 14]);
  assert.deepEqual(duplicateBibs(list.slice(0, 3)), []);
});
