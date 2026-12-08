import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizzaNome, nomeCorrisponde, filtroDatabase, paroleRicerca } from '../src/lib/ricercaNome.ts';

test('normalizza accenti, maiuscole, apostrofi', () => {
  assert.equal(normalizzaNome("  NICOLÒ  D'Urso "), 'nicolo d urso');
});

test('parole in qualsiasi ordine e solo a inizio parola', () => {
  assert.ok(nomeCorrisponde('Mario Rossi', 'rossi mario'));
  assert.ok(nomeCorrisponde('LAURA PICCININI', 'picc'));
  assert.ok(nomeCorrisponde('Nicolò Bianchi', 'nicolo'));
  assert.ok(nomeCorrisponde("Domenico D'Urso", 'durso') === false);
  assert.ok(nomeCorrisponde("Domenico D'Urso", 'd urso'));
  assert.equal(nomeCorrisponde('Gianni Barossi', 'ros'), false);
  assert.equal(nomeCorrisponde('Mario Rossi', 'mario verdi'), false);
});

test('ricerca vuota o di una lettera non trova nulla', () => {
  assert.equal(nomeCorrisponde('Mario Rossi', ''), false);
  assert.equal(nomeCorrisponde('Mario Rossi', 'm'), false);
  assert.deepEqual(paroleRicerca(' a  '), []);
});

test('filtro per il database: parola più lunga, solo lettere e cifre, almeno 3', () => {
  assert.equal(filtroDatabase('Mario Rossini'), 'rossini');
  assert.equal(filtroDatabase('di'), null);
  assert.equal(filtroDatabase('ro%ss*i,'), 'rossi');
});
