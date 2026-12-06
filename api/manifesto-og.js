// ============================================================================
// Anteprima social dei manifesti (WhatsApp, Facebook, Telegram, X, LinkedIn…)
// ----------------------------------------------------------------------------
// I programmi che generano le anteprime non eseguono JavaScript: leggono solo
// l'HTML. Per queste richieste (vedi vercel.json) /manifesto/<id> viene servito
// da questa funzione, che legge il manifesto da Supabase AL MOMENTO e restituisce
// una pagina con i tag Open Graph. Niente rebuild quando si pubblica un manifesto.
// Le persone con un browser normale ricevono invece l'app React.
// ============================================================================

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Dominio pubblico di produzione, solo da variabili d'ambiente (nessun URL scritto nel codice):
 *  1. SITE_URL            → da impostare su Vercel con il dominio definitivo (es. https://www.dominio.it)
 *  2. VITE_PUBLIC_URL     → la stessa variabile usata dal frontend per QR e link di condivisione
 *  3. VERCEL_PROJECT_PRODUCTION_URL → impostata da Vercel in automatico (dominio di produzione del progetto)
 */
function dominioProduzione() {
  const grezzo =
    process.env.SITE_URL ||
    process.env.VITE_PUBLIC_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : '');
  try {
    const u = new URL(grezzo);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.origin : '';
  } catch {
    return '';
  }
}

const esc = (v) =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const pulisci = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();

function pagina({ titolo, descrizione, url, immagine }) {
  return `<!doctype html>
<html lang="it">
<head>
<meta charset="utf-8">
<title>${esc(titolo)}</title>
<meta name="description" content="${esc(descrizione)}">
<meta name="robots" content="noindex">
<link rel="canonical" href="${esc(url)}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="Vicini">
<meta property="og:locale" content="it_IT">
<meta property="og:title" content="${esc(titolo)}">
<meta property="og:description" content="${esc(descrizione)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${esc(immagine)}">
<meta property="og:image:secure_url" content="${esc(immagine)}">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Vicini · Necrologi">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(titolo)}">
<meta name="twitter:description" content="${esc(descrizione)}">
<meta name="twitter:image" content="${esc(immagine)}">
</head>
<body><h1>${esc(titolo)}</h1><p>${esc(descrizione)}</p><p><a href="${esc(url)}">${esc(url)}</a></p></body>
</html>`;
}

export default async function handler(req, res) {
  const base = dominioProduzione();
  const id = String(req.query?.id ?? '');
  const immagine = `${base}/og-manifesto-default.png`;
  const url = `${base}/manifesto/${encodeURIComponent(id)}`;

  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const chiave = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;

  const generica = {
    titolo: 'Vicini · Necrologi della provincia di Modena',
    descrizione: 'Gli avvisi funebri pubblicati dalle imprese locali: orari, luoghi della cerimonia e un pensiero per la famiglia.',
    url,
    immagine,
  };
  const rispondi = (stato, dati, cache) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', cache);
    res.setHeader('X-Robots-Tag', 'noindex');
    res.status(stato).send(pagina(dati));
  };

  if (!UUID.test(id) || !supabaseUrl || !chiave) {
    return rispondi(404, generica, 'public, s-maxage=60');
  }

  try {
    const q = new URLSearchParams({
      id: `eq.${id}`,
      pubblicato: 'eq.true',
      select: 'nome_defunto,anni,comune,funerale_giorno,funerale_ora,funerale_luogo,camera_ardente_luogo',
      limit: '1',
    });
    const r = await fetch(`${supabaseUrl.replace(/\/$/, '')}/rest/v1/manifesti?${q}`, {
      headers: { apikey: chiave, Authorization: `Bearer ${chiave}` },
      signal: AbortSignal.timeout(4000),
    });
    const righe = r.ok ? await r.json() : [];
    const m = Array.isArray(righe) ? righe[0] : null;
    if (!m || !pulisci(m.nome_defunto)) return rispondi(404, generica, 'public, s-maxage=60');

    const nome = pulisci(m.nome_defunto);
    const funerale = [pulisci(m.funerale_giorno), pulisci(m.funerale_ora) && `ore ${pulisci(m.funerale_ora)}`, pulisci(m.funerale_luogo)]
      .filter(Boolean)
      .join(', ');
    const descrizione = [
      [m.anni ? `Di anni ${m.anni}` : '', pulisci(m.comune)].filter(Boolean).join(' · ').replace(/(.)$/, '$1.'),
      funerale && `Funerale: ${funerale}.`,
      pulisci(m.camera_ardente_luogo) && `Camera ardente: ${pulisci(m.camera_ardente_luogo)}.`,
      'Orari, indicazioni e pensieri di cordoglio su Vicini.',
    ]
      .filter(Boolean)
      .join(' ');

    return rispondi(
      200,
      { titolo: nome, descrizione: descrizione.slice(0, 300), url, immagine },
      // Cache breve: se l'agenzia corregge un orario l'anteprima si aggiorna in pochi minuti.
      'public, s-maxage=120, stale-while-revalidate=300',
    );
  } catch {
    return rispondi(200, generica, 'public, s-maxage=30');
  }
}
