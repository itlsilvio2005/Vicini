// Privacy (blocco 19): fonte unica dei dati del titolare e mappe su richiesta.
// Si avvia con: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { TITOLARE_PREDEFINITO, identitaTitolare, leggiTitolare, rigaFooter, vociLegali } from '../src/lib/titolare.ts';
import { CHIAVE_MAPPA, consentiMappa, mappaConsentita } from '../src/lib/consensoMappa.ts';

test('senza variabili: persona fisica, Modena, email di contatto; nessun campo fiscale', () => {
  const t = leggiTitolare({});
  assert.deepEqual(t, TITOLARE_PREDEFINITO);
  assert.equal(t.nome, 'Silvio Boahene');
  assert.equal(t.citta, 'Modena (MO)');
  assert.equal(t.email, 'info.vicini059@gmail.com');
  assert.deepEqual(vociLegali(t), []);
  const riga = rigaFooter(t, 2026);
  assert.equal(riga, 'Vicini è gestito da Silvio Boahene, Modena (MO) · © 2026');
  assert.ok(!/P\.?IVA|PEC|REA|undefined/.test(riga));
});

test('variabili vuote o di soli spazi contano come assenti', () => {
  const t = leggiTitolare({ VITE_TITOLARE_PIVA: '   ', VITE_TITOLARE_PEC: '', VITE_CONTATTO_EMAIL: ' ' });
  assert.equal(t.piva, undefined);
  assert.equal(t.pec, undefined);
  assert.equal(t.email, TITOLARE_PREDEFINITO.email);
});

test('con P.IVA, PEC e sede compaiono tutte, nell’ordine giusto', () => {
  const t = leggiTitolare({
    VITE_TITOLARE_NOME: 'Vicini Srl', VITE_TITOLARE_SEDE: 'Via Emilia 1, 41121 Modena (MO)',
    VITE_TITOLARE_PIVA: '01234567890', VITE_TITOLARE_PEC: 'vicini@pec.example', VITE_CONTATTO_EMAIL: 'privacy@vicini.example',
  });
  assert.equal(identitaTitolare(t), 'Vicini Srl, Via Emilia 1, 41121 Modena (MO)');
  assert.equal(rigaFooter(t, 2027), 'Vicini è gestito da Vicini Srl, Via Emilia 1, 41121 Modena (MO) · P.IVA 01234567890 · PEC vicini@pec.example · © 2027');
  assert.equal(t.email, 'privacy@vicini.example');
});

test('mappa: consentita solo dopo il clic, per la scheda corrente', () => {
  const dati = new Map();
  const arch = { getItem: (k) => dati.get(k) ?? null, setItem: (k, v) => dati.set(k, v) };
  assert.equal(mappaConsentita(arch), false);
  consentiMappa(arch);
  assert.equal(dati.get(CHIAVE_MAPPA), '1');
  assert.equal(mappaConsentita(arch), true);
  assert.equal(mappaConsentita(null), false);
  const rotto = { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('no'); } };
  assert.equal(mappaConsentita(rotto), false);
  assert.doesNotThrow(() => consentiMappa(rotto));
});
