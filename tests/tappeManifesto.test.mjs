import { test } from 'node:test';
import assert from 'node:assert/strict';
import { haCameraArdente, haCommiato } from '../src/lib/tappeManifesto.ts';

const vuoto = { cameraArdente: { luogo: '', indirizzo: '', orari: '', indicazioni: '' }, commiato: { tipo: '', luogo: '', cimitero: '' } };

test('senza dati la camera ardente e la sepoltura non si mostrano', () => {
  assert.equal(haCameraArdente(vuoto), false);
  assert.equal(haCommiato(vuoto), false);
  assert.equal(haCameraArdente({ cameraArdente: { luogo: '  ' } }), false);
});

test('basta un dato per mostrare la tappa', () => {
  assert.equal(haCameraArdente({ cameraArdente: { orari: '9-12' } }), true);
  assert.equal(haCommiato({ commiato: { tipo: 'Tumulazione' } }), true);
  assert.equal(haCommiato({ commiato: { tipo: '', cimitero: 'Cimitero di Nonantola' } }), true);
  assert.equal(haCommiato({ commiato: { tipo: '' }, sepoltura: { posizione: 'Loculo 12' } }), true);
});
