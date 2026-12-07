// Test dell'anteprima social (api/manifesto-og.js) senza rete: fetch finto.
// Si avvia con: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/manifesto-og.js';

const ID = '0b5c3a52-7d1e-4c1a-9a43-5f2d8c6e1a01';

function rispostaFinta() {
  const r = { stato: 0, corpo: '', header: {} };
  return {
    r,
    setHeader: (k, v) => { r.header[k.toLowerCase()] = v; },
    status(s) { r.stato = s; return this; },
    send(c) { r.corpo = c; return this; },
  };
}

async function chiama(id, righe) {
  process.env.SITE_URL = 'https://vicini.example';
  process.env.VITE_SUPABASE_URL = 'https://test.supabase.co';
  process.env.VITE_SUPABASE_ANON_KEY = 'chiave-di-test';
  const fetchVero = globalThis.fetch;
  let urlChiesto = '';
  globalThis.fetch = async (u) => {
    urlChiesto = String(u);
    return { ok: true, json: async () => righe };
  };
  try {
    const res = rispostaFinta();
    await handler({ query: { id } }, res);
    return { ...res.r, urlChiesto };
  } finally {
    globalThis.fetch = fetchVero;
  }
}

test('manifesto pubblicato: titolo, descrizione e dominio corretti', async () => {
  const out = await chiama(ID, [{
    nome_defunto: 'Persona di Prova', anni: 80, comune: 'Modena',
    funerale_giorno: 'Sabato 5 dicembre 2026', funerale_ora: '10:30', funerale_luogo: 'Chiesa di prova',
    camera_ardente_luogo: null,
  }]);
  assert.equal(out.stato, 200);
  assert.match(out.corpo, /<meta property="og:title" content="Persona di Prova">/);
  assert.match(out.corpo, /Di anni 80 · Modena\. Funerale: Sabato 5 dicembre 2026, ore 10:30, Chiesa di prova\./);
  assert.match(out.corpo, /og:url" content="https:\/\/vicini\.example\/manifesto\/0b5c3a52/);
  assert.match(out.corpo, /og:image" content="https:\/\/vicini\.example\/og-manifesto-default\.png"/);
  const filtro = new URL(out.urlChiesto).searchParams.get('or');
  assert.equal(filtro, '(pubblicato.eq.true,archiviato_il.not.is.null)', 'solo pubblicati o archiviati, mai bozze');
});

test('manifesto archiviato: anteprima con la dicitura di sola lettura', async () => {
  const out = await chiama(ID, [{
    nome_defunto: 'Persona di Prova', anni: 80, comune: 'Modena',
    funerale_giorno: 'Sabato 5 dicembre 2026', funerale_ora: '10:30', funerale_luogo: 'Chiesa di prova',
    camera_ardente_luogo: 'Sala', pubblicato: false, archiviato_il: '2027-01-05T01:30:00Z',
  }]);
  assert.equal(out.stato, 200);
  assert.match(out.corpo, /Manifesto archiviato, consultabile in sola lettura su Vicini\./);
  assert.doesNotMatch(out.corpo, /pensieri di cordoglio/);
});

test('id inesistente o bozza: 404 con anteprima generica', async () => {
  const out = await chiama(ID, []);
  assert.equal(out.stato, 404);
  assert.match(out.corpo, /Vicini · Necrologi della provincia di Modena/);
});

test('id non valido: 404 senza chiamare Supabase', async () => {
  const out = await chiama('non-un-uuid', []);
  assert.equal(out.stato, 404);
  assert.equal(out.urlChiesto, '');
});

test('caratteri HTML nel nome vengono neutralizzati', async () => {
  const out = await chiama(ID, [{ nome_defunto: '<script>x</script>', comune: 'Modena' }]);
  assert.doesNotMatch(out.corpo, /<script>x/);
  assert.match(out.corpo, /&lt;script&gt;x/);
});

// ---------------------------------------------------------------------------
// sitemap.xml e robots.txt (api/sitemap.js)
// ---------------------------------------------------------------------------
import sitemapHandler from '../api/sitemap.js';

async function chiamaSitemap(query) {
  process.env.SITE_URL = 'https://vicini.example';
  const res = rispostaFinta();
  await sitemapHandler({ query }, res);
  return res.r;
}

test('sitemap: pagine pubbliche e comuni sul dominio di produzione, nessun manifesto', async () => {
  const out = await chiamaSitemap({});
  assert.equal(out.stato, 200);
  assert.match(out.header['content-type'], /xml/);
  assert.match(out.corpo, /<loc>https:\/\/vicini\.example\/bacheca<\/loc>/);
  assert.match(out.corpo, /<loc>https:\/\/vicini\.example\/bacheca\/sassuolo<\/loc>/);
  assert.match(out.corpo, /<loc>https:\/\/vicini\.example\/termini<\/loc>/);
  assert.doesNotMatch(out.corpo, /manifesto\/|login|admin|famiglia/);
});

test('robots: aree riservate escluse e riga Sitemap assoluta', async () => {
  const out = await chiamaSitemap({ tipo: 'robots' });
  assert.equal(out.stato, 200);
  assert.match(out.corpo, /Disallow: \/famiglia\//);
  assert.match(out.corpo, /Disallow: \/dashboard-agenzia/);
  assert.match(out.corpo, /Sitemap: https:\/\/vicini\.example\/sitemap\.xml/);
});
