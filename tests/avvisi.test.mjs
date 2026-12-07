// Blocco 10: Edge Function "avvisi" (supabase/functions/avvisi/index.ts) con database e servizi push finti.
// Si avvia con: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { endpointValido, gestisci, messaggioAvviso } from '../supabase/functions/avvisi/index.ts';
import { b64u } from '../supabase/functions/avvisi/webpush.ts';

async function iscrizioneFinta(endpoint) {
  const c = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  return { endpoint, p256dh: b64u(await crypto.subtle.exportKey('raw', c.publicKey)), auth: b64u(crypto.getRandomValues(new Uint8Array(16))) };
}

function dbFinto({ prenotati = [], destinatari = {} } = {}) {
  const chiamate = [];
  let chiavi = null;
  const rpc = async (nome, arg = {}) => {
    chiamate.push({ nome, arg });
    if (nome === 'avvisi_chiavi') return chiavi ?? { pubblica: null, privata: null };
    if (nome === 'avvisi_salva_chiavi') {
      chiavi ??= { pubblica: arg.p_pubblica, privata: arg.p_privata };
      return chiavi;
    }
    if (nome === 'avvisi_prenota') {
      const p = prenotati;
      prenotati = [];
      return p;
    }
    if (nome === 'avvisi_destinatari') return destinatari[arg.p_comune] ?? [];
    if (nome === 'avvisi_esito') return null;
    throw new Error(`rpc inattesa ${nome}`);
  };
  return { rpc, chiamate };
}

const richiesta = (corpo, origine = 'https://vicini.example') =>
  new Request('https://x.supabase.co/functions/v1/avvisi', { method: 'POST', headers: { origin: origine, 'content-type': 'application/json' }, body: JSON.stringify(corpo) });

test('testo della notifica corto e senza anno', () => {
  const m = messaggioAvviso({ manifesto_id: 'abc', nome_defunto: 'Mario Rossi', comune: 'Carpi', funerale_giorno: 'Sabato 12 dicembre 2026', funerale_ora: '10:30', funerale_luogo: 'Duomo di Carpi' });
  assert.deepEqual(m, { titolo: 'Manifesto a Carpi', testo: 'Mario Rossi. Funerale Sabato 12 dicembre, ore 10:30 · Duomo di Carpi', url: '/manifesto/abc?da=avviso', tag: 'manifesto-abc' });
  assert.equal(messaggioAvviso({ manifesto_id: 'x', nome_defunto: 'Anna', comune: 'Vignola', funerale_giorno: null, funerale_ora: null, funerale_luogo: null }).testo, 'Anna');
});

test('endpoint: solo servizi push noti', () => {
  assert.equal(endpointValido('https://fcm.googleapis.com/fcm/send/abc'), true);
  assert.equal(endpointValido('https://web.push.apple.com/QAbc'), true);
  assert.equal(endpointValido('https://wns2-par02p.notify.windows.com/w/?token=x'), true);
  assert.equal(endpointValido('https://evil.example/fcm.googleapis.com/x'), false);
  assert.equal(endpointValido('https://fcm.googleapis.com.evil.example/x'), false);
  assert.equal(endpointValido('http://fcm.googleapis.com/x'), false);
});

test('chiave: generata una volta, poi sempre la stessa', async () => {
  const db = dbFinto();
  const d = { env: () => undefined, rpc: db.rpc, fetch };
  const a = await (await gestisci(richiesta({ azione: 'chiave' }), d)).json();
  const b = await (await gestisci(richiesta({ azione: 'chiave' }), d)).json();
  assert.match(a.chiave, /^[A-Za-z0-9_-]{87}$/);
  assert.equal(a.chiave, b.chiave);
  assert.equal(db.chiamate.filter((c) => c.nome === 'avvisi_salva_chiavi').length, 1);
});

test('invia: notifica gli iscritti del comune, registra scaduti e falliti, niente doppioni', async () => {
  const uno = await iscrizioneFinta('https://fcm.googleapis.com/fcm/send/uno');
  const due = await iscrizioneFinta('https://web.push.apple.com/due');
  const tre = await iscrizioneFinta('https://updates.push.services.mozilla.com/wpush/v2/tre');
  const estraneo = await iscrizioneFinta('https://evil.example/x');
  const db = dbFinto({
    prenotati: [{ manifesto_id: 'm1', nome_defunto: 'Mario Rossi', comune: 'Carpi', funerale_giorno: 'Sabato 12 dicembre 2026', funerale_ora: '10:30', funerale_luogo: 'Duomo' }],
    destinatari: { Carpi: [uno, due, tre, estraneo] },
  });
  const chiamati = [];
  const fetchFinto = async (url) => {
    chiamati.push(url);
    if (url.includes('apple')) return new Response(null, { status: 410 });
    if (url.includes('mozilla')) return new Response(null, { status: 500 });
    return new Response(null, { status: 201 });
  };
  const d = { env: () => undefined, rpc: db.rpc, fetch: fetchFinto };
  const r = await (await gestisci(richiesta({ azione: 'invia' }), d)).json();
  assert.deepEqual(r, { manifesti: 1, inviati: 1 });
  assert.equal(chiamati.length, 3, 'mai un endpoint fuori elenco');
  const esito = db.chiamate.find((c) => c.nome === 'avvisi_esito').arg;
  assert.deepEqual(esito, { p_manifesto: 'm1', p_destinatari: 3, p_inviati: 1, p_ok: [uno.endpoint], p_scaduti: [due.endpoint], p_falliti: [tre.endpoint] });

  const ancora = await (await gestisci(richiesta({ azione: 'invia' }), d)).json();
  assert.deepEqual(ancora, { manifesti: 0, inviati: 0 });
  assert.equal(chiamati.length, 3);
});

test('origine non ammessa, metodo e azione sbagliati', async () => {
  const d = { env: (k) => (k === 'ORIGINI_AMMESSE' ? 'https://vicini.example' : undefined), rpc: dbFinto().rpc, fetch };
  assert.equal((await gestisci(richiesta({ azione: 'chiave' }, 'https://altro.example'), d)).status, 403);
  assert.equal((await gestisci(richiesta({ azione: 'boh' }), d)).status, 400);
  assert.equal((await gestisci(new Request('https://x/avvisi', { method: 'GET' }), d)).status, 405);
  assert.equal((await gestisci(new Request('https://x/avvisi', { method: 'OPTIONS', headers: { origin: 'https://vicini.example' } }), d)).status, 204);
});
