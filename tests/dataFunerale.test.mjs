// Date della cerimonia (Blocco 6): src/lib/dataFunerale.ts
// Si avvia con: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { aggiungiGiorni, cerimoniaSvolta, dataDaTestoOcr, dataInLettere, inBacheca, oggiRoma } from '../src/lib/dataFunerale.ts';

const OGGI = '2026-12-06'; // domenica

test('data in lettere: stessa formula del trigger nel database', () => {
  // Valori presi dal trigger manifesti_controllo_pubblicazione su Postgres.
  assert.equal(dataInLettere('2026-02-12'), 'Giovedì 12 febbraio 2026');
  assert.equal(dataInLettere('2026-03-01'), 'Domenica 1 marzo 2026');
  assert.equal(dataInLettere('2026-11-22'), 'Domenica 22 novembre 2026');
  assert.equal(dataInLettere('2027-01-03'), 'Domenica 3 gennaio 2027');
  assert.equal(dataInLettere(''), '');
  assert.equal(dataInLettere(null), '');
});

test('OCR: con l\'anno scritto', () => {
  assert.equal(dataDaTestoOcr('Martedì 8 dicembre 2026', OGGI), '2026-12-08');
  assert.equal(dataDaTestoOcr('8/12/2026', OGGI), '2026-12-08');
  assert.equal(dataDaTestoOcr('8-12-26', OGGI), '2026-12-08');
  assert.equal(dataDaTestoOcr('1° gennaio 2027', OGGI), '2027-01-01');
});

test('OCR: senza anno solo se il giorno della settimana combacia', () => {
  assert.equal(dataDaTestoOcr('martedì 8 dicembre', OGGI), '2026-12-08');
  assert.equal(dataDaTestoOcr('Venerdì 1 gennaio', OGGI), '2027-01-01');   // a cavallo d'anno
  assert.equal(dataDaTestoOcr('mercoledì 8 dicembre', OGGI), null);        // l'8 dicembre 2026 è martedì
  assert.equal(dataDaTestoOcr('8 dicembre', OGGI), '2026-12-08');          // vicina a oggi, una sola possibilità
  assert.equal(dataDaTestoOcr('12 agosto', OGGI), null);                   // troppo lontana da oggi
});

test('OCR: nel dubbio nessuna data', () => {
  assert.equal(dataDaTestoOcr('', OGGI), null);
  assert.equal(dataDaTestoOcr(null, OGGI), null);
  assert.equal(dataDaTestoOcr('da definire', OGGI), null);
  assert.equal(dataDaTestoOcr('31/02/2026', OGGI), null);
  assert.equal(dataDaTestoOcr('Lunedì 8 dicembre 2026', OGGI), null);      // giorno sbagliato
  assert.equal(dataDaTestoOcr('Martedì 8 dicembre 2029', OGGI), null);     // anno improbabile
});

test('bacheca: fino al giorno dopo il funerale', () => {
  assert.equal(inBacheca('2026-12-07', OGGI), true);
  assert.equal(inBacheca('2026-12-06', OGGI), true);
  assert.equal(inBacheca('2026-12-05', OGGI), true);   // ieri
  assert.equal(inBacheca('2026-12-04', OGGI), false);
  assert.equal(inBacheca(null, OGGI), true);           // vecchi senza data: finché il DB non li archivia
  assert.equal(inBacheca(undefined, OGGI), true);
});

test('oggi a Roma e somma di giorni', () => {
  assert.equal(oggiRoma(new Date('2026-12-06T23:30:00Z')), '2026-12-07');  // già domani a Roma
  assert.equal(oggiRoma(new Date('2026-06-30T22:30:00Z')), '2026-07-01');  // ora legale
  assert.equal(aggiungiGiorni('2026-12-31', 1), '2027-01-01');
  assert.equal(aggiungiGiorni('2026-03-01', -1), '2026-02-28');
});

test('cerimonia già svolta (Blocco 8): solo con una data prima di oggi', () => {
  assert.equal(cerimoniaSvolta('2026-12-05', OGGI), true);
  assert.equal(cerimoniaSvolta('2026-12-06', OGGI), false);
  assert.equal(cerimoniaSvolta('2026-12-08', OGGI), false);
  assert.equal(cerimoniaSvolta(null, OGGI), false);
  assert.equal(cerimoniaSvolta('giovedì', OGGI), false);
});
