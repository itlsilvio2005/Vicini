// ============================================================================
// Anteprima social dei manifesti (WhatsApp, Facebook, Telegram, X, LinkedIn…)
// ----------------------------------------------------------------------------
// I programmi che generano le anteprime non eseguono JavaScript: leggono solo
// l'HTML. Per queste richieste (vedi vercel.json) /manifesto/<id> viene servito
// da questa funzione, che legge il manifesto da Supabase AL MOMENTO e restituisce
// una pagina con i tag Open Graph. Niente rebuild quando si pubblica un manifesto.
// Le persone con un browser normale ricevono invece l'app React.
// ============================================================================

import { dominioProduzione } from './_dominio.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
      // Pubblicati, oppure archiviati (il database li mostra per 12 mesi dal funerale). Mai bozze.
      or: '(pubblicato.eq.true,archiviato_il.not.is.null)',
      select: 'nome_defunto,anni,comune,funerale_giorno,funerale_ora,funerale_luogo,camera_ardente_luogo,pubblicato,archiviato_il',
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
    const archiviato = m.pubblicato === false && !!m.archiviato_il;
    const descrizione = archiviato
      ? [
          [m.anni ? `Di anni ${m.anni}` : '', pulisci(m.comune)].filter(Boolean).join(' · ').replace(/(.)$/, '$1.'),
          funerale && `Funerale: ${funerale}.`,
          'Manifesto archiviato, consultabile in sola lettura su Vicini.',
        ].filter(Boolean).join(' ')
      : [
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
