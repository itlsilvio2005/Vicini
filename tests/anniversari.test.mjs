import test from 'node:test';
import assert from 'node:assert/strict';
import { prossimiAnniversari, etichettaAnniversario, quandoAnniversario } from '../src/lib/anniversari.ts';
import { filtraNote, NOTE_RILASCIO } from '../src/lib/noteRilascio.ts';

const r = (id, nome, data_morte, extra = {}) => ({ id, nome_defunto: nome, data_morte, ...extra });

test('anniversario nei prossimi 30 giorni, ordinato dal più vicino', () => {
  const l = prossimiAnniversari(
    [r('a', 'Anna Rossi', '20 dicembre 2025'), r('b', 'Bruno Verdi', '10 dicembre 2024'), r('c', 'Carla Neri', '1 marzo 2025')],
    '2026-12-08',
  );
  assert.deepEqual(l.map((x) => x.riga.id), ['b', 'a']);
  assert.equal(l[0].giorni, 2);
  assert.equal(l[0].anni, 2);
  assert.equal(l[1].anni, 1);
  assert.equal(etichettaAnniversario(1), 'Primo anniversario');
  assert.equal(etichettaAnniversario(3), '3° anniversario');
});

test('oggi compreso, 30 giorni compresi, 31 esclusi', () => {
  const oggi = '2026-12-08';
  assert.equal(prossimiAnniversari([r('a', 'A B', '2025-12-08')], oggi)[0].giorni, 0);
  assert.equal(prossimiAnniversari([r('a', 'A B', '2025-01-07')], oggi).length, 1); // 7 gennaio 2027: 30 giorni
  assert.equal(prossimiAnniversari([r('a', 'A B', '2025-01-08')], oggi).length, 0); // 31 giorni
  assert.equal(quandoAnniversario(0), 'Oggi');
  assert.equal(quandoAnniversario(1), 'Domani');
  assert.equal(quandoAnniversario(5), 'Tra 5 giorni');
});

test('passaggio d’anno e ricorrenza già passata quest’anno', () => {
  const l = prossimiAnniversari([r('a', 'A B', '15 gennaio 2026'), r('b', 'C D', '1 dicembre 2026')], '2026-12-20');
  assert.deepEqual(l.map((x) => x.riga.id), ['a']);
  assert.equal(l[0].prossima, '2027-01-15');
  assert.equal(l[0].anni, 1);
});

test('mai il primo anniversario di un decesso di quest’anno: serve almeno un anno', () => {
  assert.equal(prossimiAnniversari([r('a', 'A B', '2026-12-20')], '2026-12-08').length, 0);
});

test('29 febbraio cade il 28 negli anni non bisestili', () => {
  const l = prossimiAnniversari([r('a', 'A B', '29 febbraio 2024')], '2027-02-20');
  assert.equal(l[0].prossima, '2027-02-28');
  assert.equal(l[0].anni, 3);
});

test('date non leggibili ignorate, duplicati uniti, solo avvisi di decesso', () => {
  const l = prossimiAnniversari(
    [
      r('a', 'A B', 'non so'),
      r('b', 'E F', '10 dicembre 2025'),
      r('c', 'E F', '10/12/2025'),
      r('d', 'G H', '10 dicembre 2025', { tipo_avviso: 'Ringraziamento' }),
      r('e', 'I L', '10 dicembre 2025', { tipo_avviso: 'Annuncio' }),
      r('f', 'M N', null),
    ],
    '2026-12-08',
  );
  assert.deepEqual(l.map((x) => x.riga.id), ['b', 'e']);
});

test('avviso di anniversario già creato di recente', () => {
  const l = prossimiAnniversari(
    [r('a', 'Anna Rossi', '20 dicembre 2025'), r('x', 'anna  rossi', '20 dicembre 2025', { tipo_avviso: 'Anniversario', created_at: '2026-12-01T10:00:00Z' })],
    '2026-12-08',
  );
  assert.equal(l.length, 1);
  assert.equal(l[0].giaCreato, true);
  const vecchio = prossimiAnniversari(
    [r('a', 'Anna Rossi', '20 dicembre 2025'), r('x', 'Anna Rossi', '20 dicembre 2025', { tipo_avviso: 'Anniversario', created_at: '2025-12-20T10:00:00Z' })],
    '2026-12-08',
  );
  assert.equal(vecchio[0].giaCreato, false);
});

test('note di rilascio: ricerca senza accenti e filtro per tag', () => {
  assert.ok(NOTE_RILASCIO.length >= 5);
  assert.ok(NOTE_RILASCIO.every((n) => n.versione && n.punti.length > 0 && n.tag.length > 0));
  assert.ok(filtraNote(NOTE_RILASCIO, 'novita', null).length > 0);
  assert.ok(filtraNote(NOTE_RILASCIO, 'anniversari', null).some((n) => n.versione === 'Blocco 16'));
  assert.equal(filtraNote(NOTE_RILASCIO, 'zzzzzz', null).length, 0);
  assert.ok(filtraNote(NOTE_RILASCIO, '', 'Sicurezza').every((n) => n.tag.includes('Sicurezza')));
  const versioni = NOTE_RILASCIO.map((n) => n.versione);
  assert.equal(new Set(versioni).size, versioni.length);
});
