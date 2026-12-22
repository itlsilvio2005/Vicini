// Le mie volontà: agenzia di fiducia scelta dall'elenco statico (src/lib/volonta.ts)
// Si avvia con: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { PREFISSI_RITO, PREFISSO_AGENZIA, UUID_RE, leggiAgenziaVolonta, leggiPreferenzeRito, nomeAgenzia } from '../src/lib/volonta.ts';

const ELENCO = [
  { id: 'pecorari', nome: 'Onoranze Funebri Pecorari' },
  { id: 'borsari', nome: 'Onoranze Funebri Borsari' },
];

test('un id dell\'elenco non è un uuid: non va mai in volonta.agenzia_id', () => {
  assert.equal(UUID_RE.test('pecorari'), false);
  assert.equal(UUID_RE.test('a1111111-1111-1111-1111-111111111111'), true);
});

test('rilettura: agenzia dalla riga di dettaglio, che sparisce dai dettagli del rito', () => {
  const r = leggiAgenziaVolonta(null, ['Musica: Organista', PREFISSO_AGENZIA + 'Onoranze Funebri Borsari'], ELENCO);
  assert.deepEqual(r, { agenzia: 'borsari', dettagli: ['Musica: Organista'] });
});

test('rilettura: jsonb salvato come oggetto (vecchie righe) e valori non testo ignorati', () => {
  const r = leggiAgenziaVolonta(null, { 0: 'Fiori bianchi', 1: 42 }, ELENCO);
  assert.deepEqual(r, { agenzia: '', dettagli: ['Fiori bianchi'] });
});

test('rilettura: uuid di un\'agenzia non in elenco non diventa la prima agenzia "a caso"', () => {
  const r = leggiAgenziaVolonta('a1111111-1111-1111-1111-111111111111', null, ELENCO);
  assert.equal(r.agenzia, '');
  assert.equal(nomeAgenzia(r.agenzia, ELENCO), 'non indicata');
});

test('nome leggibile', () => {
  assert.equal(nomeAgenzia('pecorari', ELENCO), 'Onoranze Funebri Pecorari');
});

test('preferenze: quello che si salva nei dettagli si rilegge uguale', () => {
  const righe = [
    PREFISSI_RITO.moschea + 'Moschea Takwah', PREFISSI_RITO.ghusl + 'richiesto', PREFISSI_RITO.veglia + 'non richiesta',
    PREFISSI_RITO.musica + 'Organista', PREFISSI_RITO.abbigliamento + 'Abito formale scuro', PREFISSI_RITO.allestimento + 'Fiori bianchi',
  ];
  assert.deepEqual(leggiPreferenzeRito(righe), {
    chiesa: '', sala: '', moschea: 'Moschea Takwah', ghusl: true, veglia: false,
    abbigliamento: 'Abito formale scuro', musica: 'Organista', allestimento: 'Fiori bianchi',
  });
});

test('preferenze: senza dettagli (o con righe vecchie) resta tutto vuoto', () => {
  const vuote = { chiesa: '', sala: '', moschea: '', ghusl: false, veglia: false, abbigliamento: '', musica: '', allestimento: '' };
  assert.deepEqual(leggiPreferenzeRito(undefined), vuote);
  assert.deepEqual(leggiPreferenzeRito(['Ghusl (lavaggio rituale): non richiesto', 'Altro']), vuote);
});
