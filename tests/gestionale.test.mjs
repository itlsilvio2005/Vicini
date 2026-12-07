// Blocco 14: funzioni pure dell'area agenzia / super-admin.
// Si avvia con: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { inizioPeriodo } from '../src/lib/periodo.ts';
import { linkValido, nomeFileQr } from '../src/lib/qr.ts';

test('inizioPeriodo: mezzanotte di Roma, ora solare e legale', () => {
  // 7 dicembre 2026 15:00 Roma (UTC+1): oggi parte dalle 23:00 UTC del 6
  assert.equal(inizioPeriodo(1, new Date('2026-12-07T14:00:00Z')), '2026-12-06T23:00:00.000Z');
  assert.equal(inizioPeriodo(7, new Date('2026-12-07T14:00:00Z')), '2026-11-30T23:00:00.000Z');
  // 15 luglio (UTC+2): mezzanotte = 22:00 UTC del giorno prima
  assert.equal(inizioPeriodo(1, new Date('2026-07-15T10:00:00Z')), '2026-07-14T22:00:00.000Z');
  // 00:30 a Roma del 7 dicembre = 23:30 UTC del 6: "oggi" è già il 7
  assert.equal(inizioPeriodo(1, new Date('2026-12-06T23:30:00Z')), '2026-12-06T23:00:00.000Z');
  // 30 giorni a cavallo del cambio d'ora (25 ottobre)
  assert.equal(inizioPeriodo(30, new Date('2026-11-10T12:00:00Z')), '2026-10-11T22:00:00.000Z');
});

test('linkValido: solo http e https', () => {
  assert.equal(linkValido('https://www.esempio.it'), 'https://www.esempio.it/');
  assert.equal(linkValido(' http://a.it/x '), 'http://a.it/x');
  assert.equal(linkValido('javascript:alert(1)'), null);
  assert.equal(linkValido('data:text/html,ciao'), null);
  assert.equal(linkValido('non un link'), null);
});

test('nomeFileQr: nome pulito senza accenti né simboli', () => {
  assert.equal(nomeFileQr('Nicolò D’Amico'), 'qr-nicolo-d-amico');
  assert.equal(nomeFileQr('../../etc'), 'qr-etc');
  assert.equal(nomeFileQr(''), 'qr-vicini');
});
