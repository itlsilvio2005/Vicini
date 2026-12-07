// Fase 2: funzione edge "migliora-testo" (supabase/functions/migliora-testo/index.ts).
process.env.ASSISTENTE_TEST = '1';
import test from 'node:test';
import assert from 'node:assert/strict';
import { gestisci, limiteUtente, pulisciTesto, SISTEMA } from '../supabase/functions/migliora-testo/index.ts';

const richiesta = (corpo, intest = {}) =>
  new Request('https://x.test/fn', { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://sito.it', ...intest }, body: JSON.stringify(corpo) });
const dip = (extra = {}) => ({
  fetch: async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Testo corretto.' }] } }] }), { status: 200 }),
  env: (k) => ({ GEMINI_API_KEY: 'k', ORIGINI_AMMESSE: 'https://sito.it' })[k],
  agenziaApprovata: async () => 'utente-1',
  ...extra,
});

test('il prompt vieta di inventare fatti', () => {
  assert.match(SISTEMA, /NON aggiungere/);
  assert.match(SISTEMA, /nessun nome, cognome, data, orario, luogo/);
});

test('testo valido o no', () => {
  assert.equal(pulisciTesto({ testo: '  abc  ' }), null);
  assert.equal(pulisciTesto({ testo: 'x'.repeat(4001) }), null);
  assert.equal(pulisciTesto({ testo: 'Un testo abbastanza lungo' }), 'Un testo abbastanza lungo');
  assert.equal(pulisciTesto({}), null);
});

test('solo agenzie approvate', async () => {
  const r = await gestisci(richiesta({ testo: 'Un testo abbastanza lungo' }), dip({ agenziaApprovata: async () => null }));
  assert.equal(r.status, 403);
});

test('origine non ammessa', async () => {
  const r = await gestisci(richiesta({ testo: 'Un testo abbastanza lungo' }, { origin: 'https://altro.it' }), dip());
  assert.equal(r.status, 403);
});

test('risposta corretta e testo inviato al modello come dati', async () => {
  let inviato;
  const r = await gestisci(richiesta({ testo: 'Un testo abbastanza lungo' }), dip({ fetch: async (_u, init) => { inviato = JSON.parse(init.body); return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Testo corretto.' }] } }] })); } }));
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { testo: 'Testo corretto.' });
  assert.equal(inviato.contents[0].parts[0].text, 'Un testo abbastanza lungo');
  assert.equal(inviato.generationConfig.temperature, 0);
});

test('errore del servizio IA e nessuna chiave', async () => {
  const r1 = await gestisci(richiesta({ testo: 'Un testo abbastanza lungo' }), dip({ fetch: async () => new Response('no', { status: 500 }) }));
  assert.equal(r1.status, 502);
  const r2 = await gestisci(richiesta({ testo: 'Un testo abbastanza lungo' }), dip({ env: (k) => (k === 'ORIGINI_AMMESSE' ? 'https://sito.it' : undefined) }));
  assert.equal(r2.status, 503);
});

test('limite per utente', () => {
  for (let i = 0; i < 30; i++) assert.ok(limiteUtente('u-limite', 1000));
  assert.ok(!limiteUtente('u-limite', 1001));
  assert.ok(limiteUtente('u-limite', 1000 + 61 * 60 * 1000));
});

// Blocco 18: il sito mostra il motivo vero dell'errore, non sempre «non risponde».
import { messaggioErroreMiglioramento } from '../src/lib/editorManifesto.ts';
test('messaggi di errore della correzione per stato HTTP', () => {
  assert.match(messaggioErroreMiglioramento(503, 'Correzione non disponibile.'), /non è ancora attiva/);
  assert.match(messaggioErroreMiglioramento(429), /Troppe correzioni/);
  assert.match(messaggioErroreMiglioramento(403), /agenzie approvate/);
  assert.equal(messaggioErroreMiglioramento(400, 'Testo non valido (da 10 a 4000 caratteri).'), 'Testo non valido (da 10 a 4000 caratteri).');
  assert.match(messaggioErroreMiglioramento(null), /non risponde/);
});
