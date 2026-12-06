// Filtro date dei manifesti per l'assistente (supabase/functions/assistente/index.ts).
// Si avvia con: node --experimental-strip-types --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { dataFunerale, manifestiAttivi, oggiRoma } from '../supabase/functions/assistente/index.ts';

const OGGI = '2026-12-06';

test('legge le date scritte dalle agenzie', () => {
  assert.equal(dataFunerale('Sabato 5 dicembre 2026', OGGI), '2026-12-05');
  assert.equal(dataFunerale('lunedì 7 dicembre', OGGI), '2026-12-07');
  assert.equal(dataFunerale('1° gennaio', OGGI), '2026-01-01');
  assert.equal(dataFunerale('05/12/2026', OGGI), '2026-12-05');
  assert.equal(dataFunerale('8-12-26', OGGI), '2026-12-08');
  assert.equal(dataFunerale('Giovedì 12 febbraio 2026', OGGI), '2026-02-12');
  assert.equal(dataFunerale('', OGGI), null);
  assert.equal(dataFunerale('da definire', OGGI), null);
  assert.equal(dataFunerale('31/02/2026', OGGI), null);
});

test('senza anno, una data troppo lontana nel futuro è dell’anno scorso', () => {
  assert.equal(dataFunerale('20 luglio', OGGI), '2026-07-20');
  assert.equal(dataFunerale('3 gennaio', '2027-01-02'), '2027-01-03');
  assert.equal(dataFunerale('28 dicembre', '2027-01-02'), '2026-12-28');
});

test('scarta i funerali passati, tiene oggi, futuri e date illeggibili', () => {
  const righe = [
    { nome_defunto: 'Passato', funerale_giorno: 'Giovedì 12 febbraio 2026' },
    { nome_defunto: 'Ieri', funerale_giorno: '5 dicembre 2026' },
    { nome_defunto: 'Oggi', funerale_giorno: 'domenica 6 dicembre 2026' },
    { nome_defunto: 'Domani', funerale_giorno: '7/12/2026' },
    { nome_defunto: 'Senza data', funerale_giorno: '' },
  ];
  const out = manifestiAttivi(righe, OGGI);
  assert.equal(out.length, 3);
  assert.match(out[0], /Oggi/);
  assert.match(out[1], /Domani/);
  assert.match(out[2], /Senza data.*da verificare/);
});

test('oggiRoma usa il fuso italiano', () => {
  assert.equal(oggiRoma(new Date('2026-12-06T23:30:00Z')).iso, '2026-12-07');
  assert.match(oggiRoma(new Date('2026-12-06T10:00:00Z')).testo, /6 dicembre 2026/);
});
