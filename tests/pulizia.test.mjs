// Blocco 19: Edge Function "pulizia" (supabase/functions/pulizia/index.ts) con database, Storage ed email finti.
// Si avvia con: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { emailAvviso, gestisci } from '../supabase/functions/pulizia/index.ts';

function finto({ coda = [], inattivi = [], env = {}, storageKo = false, emailKo = false } = {}) {
  const chiamate = [];
  const rimossi = [];
  const email = [];
  let restanti = [...coda];
  const rpc = async (nome, arg = {}) => {
    chiamate.push({ nome, arg });
    if (nome === 'pulizia_segreto_valido') return arg.p_segreto === 'giusto';
    if (nome === 'pulizia_file_in_coda') return restanti.slice(0, arg.p_limite);
    if (nome === 'pulizia_file_esito') {
      restanti = restanti.filter((f) => !arg.p_eliminati.includes(f.id) && !arg.p_falliti.includes(f.id));
      return null;
    }
    if (nome === 'pulizia_account_da_avvisare') return inattivi;
    if (nome === 'pulizia_segna_avviso') return null;
    throw new Error('rpc inattesa ' + nome);
  };
  const rimuovi = async (bucket, percorsi) => {
    if (storageKo) return { errore: 'storage 500' };
    rimossi.push({ bucket, percorsi });
    return {};
  };
  const fetch = async (url, init) => {
    email.push({ url, corpo: JSON.parse(init.body) });
    return { ok: !emailKo };
  };
  return { d: { env: (k) => env[k], rpc, rimuovi, fetch }, chiamate, rimossi, email };
}

const richiesta = (segreto) => new Request('https://x/functions/v1/pulizia', { method: 'POST', headers: segreto ? { 'x-pulizia': segreto } : {} });

test('senza segreto o con segreto sbagliato non fa nulla', async () => {
  for (const s of [null, 'sbagliato']) {
    const f = finto({ coda: [{ id: 1, bucket: 'manifesti-foto', percorso: 'a/x.jpg' }] });
    const r = await gestisci(richiesta(s), f.d);
    assert.equal(r.status, 403);
    assert.equal(f.rimossi.length, 0);
  }
  const f = finto();
  assert.equal((await gestisci(new Request('https://x', { method: 'GET' }), f.d)).status, 405);
});

test('toglie i file in coda dallo Storage, raggruppati per bucket, e svuota la coda', async () => {
  const f = finto({
    coda: [
      { id: 1, bucket: 'manifesti-foto', percorso: 'a/1.jpg' },
      { id: 2, bucket: 'agenzie-loghi', percorso: 'a/logo.png' },
      { id: 3, bucket: 'manifesti-foto', percorso: 'a/2.jpg' },
    ],
  });
  const r = await gestisci(richiesta('giusto'), f.d);
  assert.equal(r.status, 200);
  const corpo = await r.json();
  assert.deepEqual(corpo.file, { eliminati: 3, falliti: 0 });
  assert.deepEqual(f.rimossi, [
    { bucket: 'manifesti-foto', percorsi: ['a/1.jpg', 'a/2.jpg'] },
    { bucket: 'agenzie-loghi', percorsi: ['a/logo.png'] },
  ]);
});

test('se lo Storage fallisce i file restano in coda con un tentativo in più', async () => {
  const f = finto({ coda: [{ id: 7, bucket: 'manifesti-foto', percorso: 'a/1.jpg' }], storageKo: true });
  const corpo = await (await gestisci(richiesta('giusto'), f.d)).json();
  assert.deepEqual(corpo.file, { eliminati: 0, falliti: 1 });
  const esito = f.chiamate.find((c) => c.nome === 'pulizia_file_esito');
  assert.deepEqual(esito.arg.p_falliti, [7]);
  assert.deepEqual(esito.arg.p_eliminati, []);
});

test('senza fornitore email nessun avviso e quindi nessuna cancellazione', async () => {
  const f = finto({ inattivi: [{ utente_id: 'u1', email: 'a@example.invalid', ultimo_accesso: '2024-01-01' }] });
  const corpo = await (await gestisci(richiesta('giusto'), f.d)).json();
  assert.equal(corpo.avvisi.avvisati, 0);
  assert.equal(f.email.length, 0);
  assert.ok(!f.chiamate.some((c) => c.nome === 'pulizia_segna_avviso'));
});

test('avviso segnato solo se l’email è partita', async () => {
  const env = { RESEND_API_KEY: 'k', EMAIL_MITTENTE: 'Vicini <a@dominio.example>', SITO_URL: 'https://sito.example/' };
  const inattivi = [{ utente_id: 'u1', email: 'a@example.invalid', ultimo_accesso: '2024-01-01' }];
  const ok = finto({ inattivi, env });
  const corpo = await (await gestisci(richiesta('giusto'), ok.d)).json();
  assert.equal(corpo.avvisi.avvisati, 1);
  assert.equal(ok.email[0].url, 'https://api.resend.com/emails');
  assert.deepEqual(ok.email[0].corpo.to, ['a@example.invalid']);
  assert.ok(ok.email[0].corpo.text.includes('https://sito.example/login'));
  assert.deepEqual(ok.chiamate.find((c) => c.nome === 'pulizia_segna_avviso').arg, { p_utente: 'u1' });

  const ko = finto({ inattivi, env, emailKo: true });
  const c2 = await (await gestisci(richiesta('giusto'), ko.d)).json();
  assert.equal(c2.avvisi.avvisati, 0);
  assert.ok(!ko.chiamate.some((c) => c.nome === 'pulizia_segna_avviso'));
});

test('testo dell’avviso: data di cancellazione a 30 giorni', () => {
  const { oggetto, testo } = emailAvviso('https://sito.example', new Date('2028-12-01T10:00:00Z'));
  assert.match(oggetto, /30 giorni/);
  assert.match(testo, /31 dicembre 2028/);
});
