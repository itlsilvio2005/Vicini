// Dati condivisi: quando si ricaricano e quando no (src/lib/aggiornamento.ts)
import test from 'node:test';
import assert from 'node:assert/strict';
import { creaAggiornamento } from '../src/lib/aggiornamento.ts';

const finto = (opz = {}) => {
  const s = { ora: 1000, chiamate: 0, ok: true };
  const a = creaAggiornamento(async () => { s.chiamate++; return s.ok; }, { freschezzaMs: 100, adesso: () => s.ora, ...opz });
  return { s, a };
};
const giro = () => new Promise((r) => setTimeout(r, 5));

test('dati freschi: nessuna nuova richiesta; vecchi: una sola', async () => {
  const { s, a } = finto();
  a.seServe(); a.seServe(); await giro();
  a.seServe(); await giro();
  assert.equal(s.chiamate, 1);
  s.ora += 100;
  a.seServe(); a.seServe(); await giro();
  assert.equal(s.chiamate, 2);
});

test('dopo un errore si riprova, rispettando la pausa', async () => {
  const { s, a } = finto({ pausaErroreMs: 30 });
  s.ok = false;
  a.seServe(); await giro();
  a.seServe(); await giro();
  assert.equal(s.chiamate, 1);
  s.ora += 30;
  a.seServe(); await giro();
  assert.equal(s.chiamate, 2);
});

test('scaduti: si ricarica anche se freschi, e di nuovo se un caricamento era già partito', async () => {
  const { s, a } = finto();
  a.seServe(); await giro();
  a.scaduti(); a.seServe(); await giro();
  assert.equal(s.chiamate, 2);
  s.ora += 100;
  a.seServe(); a.scaduti(); await giro();
  assert.equal(s.chiamate, 4);
});

test('un caricamento che lancia un errore non blocca i successivi', async () => {
  let n = 0;
  const a = creaAggiornamento(async () => { n++; throw new Error('rete'); });
  a.seServe(); await giro();
  a.seServe(); await giro();
  assert.equal(n, 2);
});
