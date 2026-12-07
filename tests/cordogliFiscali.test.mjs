import test from 'node:test';
import assert from 'node:assert/strict';
import { contaStati, filtraCordogli, FILTRI_VUOTI, perLibro, statoDi } from '../src/lib/cordogli.ts';
import { partitaIvaValida, validaFiscali, payloadFiscali, FISCALI_VUOTI, fiscaliDaRiga } from '../src/lib/datiFiscali.ts';

const c = (id, extra = {}) => ({ pensiero_id: id, manifesto_id: 'm1', nome_defunto: 'Anna Rossi', nome: 'Mario', relazione: 'amico', testo: 'Un abbraccio', approvato: false, creato_il: `2026-12-0${id}T10:00:00Z`, ...extra });

test('stato: dal database nuovo o, se manca, da approvato', () => {
  assert.equal(statoDi(c('1', { stato: 'respinto' })), 'respinto');
  assert.equal(statoDi(c('1', { stato: 'qualcosa' })), 'attesa');
  assert.equal(statoDi(c('1', { approvato: true })), 'approvato');
  assert.equal(statoDi(c('1')), 'attesa');
});

test('conteggi e filtri combinati', () => {
  const l = [c('1', { stato: 'attesa' }), c('2', { stato: 'approvato', approvato: true, nome: 'Luisa', testo: 'Ricordo bellissimo' }), c('3', { stato: 'respinto', nome_defunto: 'Bruno Verdi' })];
  assert.deepEqual(contaStati(l), { tutti: 3, attesa: 1, approvato: 1, respinto: 1 });
  assert.equal(filtraCordogli(l, { ...FILTRI_VUOTI, stato: 'respinto' }).length, 1);
  assert.equal(filtraCordogli(l, { ...FILTRI_VUOTI, defunto: 'verdi' })[0].pensiero_id, '3');
  assert.equal(filtraCordogli(l, { ...FILTRI_VUOTI, testo: 'LUISA' })[0].pensiero_id, '2');
  assert.equal(filtraCordogli(l, { ...FILTRI_VUOTI, testo: 'ricordo' }).length, 1);
  assert.equal(filtraCordogli(l, { ...FILTRI_VUOTI, stato: 'attesa', defunto: 'verdi' }).length, 0);
});

test('ordinamento: più recenti o meno recenti', () => {
  const l = [c('2'), c('1'), c('3')];
  assert.deepEqual(filtraCordogli(l, FILTRI_VUOTI).map((x) => x.pensiero_id), ['3', '2', '1']);
  assert.deepEqual(filtraCordogli(l, { ...FILTRI_VUOTI, ordine: 'vecchi' }).map((x) => x.pensiero_id), ['1', '2', '3']);
});

test('libro: solo approvati del manifesto scelto, privati compresi', () => {
  const l = [c('1', { stato: 'approvato', approvato: true, privato: true }), c('2', { stato: 'attesa' }), c('3', { stato: 'approvato', approvato: true, manifesto_id: 'm2' }), c('4', { stato: 'respinto' })];
  const r = perLibro(l, 'm1');
  assert.equal(r.length, 1);
  assert.equal(r[0].approvato, true);
});

test('partita IVA: cifra di controllo', () => {
  assert.equal(partitaIvaValida('00743110157'), true);
  assert.equal(partitaIvaValida('00743110158'), false);
  assert.equal(partitaIvaValida('1234'), false);
  assert.equal(partitaIvaValida('abcdefghijk'), false);
});

test('dati fiscali: vuoto va bene, formati sbagliati no, payload pulito', () => {
  assert.deepEqual(validaFiscali(FISCALI_VUOTI), {});
  const e = validaFiscali({ ...FISCALI_VUOTI, partita_iva: '123', codice_fiscale: 'x', codice_sdi: 'ABC', pec: 'no', referente_privacy_email: 'no' });
  assert.deepEqual(Object.keys(e).sort(), ['codice_fiscale', 'codice_sdi', 'partita_iva', 'pec', 'referente_privacy_email']);
  const p = payloadFiscali({ ...FISCALI_VUOTI, codice_sdi: ' abc1234 ', pec: ' A@PEC.it ', ragione_sociale: '  ' });
  assert.equal(p.codice_sdi, 'ABC1234');
  assert.equal(p.pec, 'a@pec.it');
  assert.equal(p.ragione_sociale, null);
  assert.equal(fiscaliDaRiga(null).partita_iva, '');
  assert.equal(fiscaliDaRiga({ partita_iva: '00743110157', pec: null }).pec, '');
});
