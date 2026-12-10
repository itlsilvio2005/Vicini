// ============================================================================
// sitemap.xml e robots.txt generati al volo (vedi vercel.json)
// ----------------------------------------------------------------------------
// Il dominio viene dalle variabili d'ambiente (api/_dominio.js), così la
// sitemap è giusta su qualsiasi dominio senza modificare file.
// Scelta per il pilota: solo pagine pubbliche e comuni. I singoli manifesti
// (con il nome della persona defunta) NON vengono proposti ai motori di ricerca;
// le loro anteprime social restano noindex (api/manifesto-og.js).
// ============================================================================
import { dominioProduzione } from './_dominio.js';

export const COMUNI = ['modena', 'nonantola', 'vignola', 'carpi', 'formigine', 'sassuolo'];
export const PAGINE = ['/bacheca', ...COMUNI.map((c) => `/bacheca/${c}`), '/oggi', '/imprese', '/mappa', '/volonta-nucleo', '/accreditamento', '/privacy', '/termini'];

const AREE_RISERVATE = ['/login', '/admin', '/area-privata', '/area-riservata', '/dashboard-agenzia', '/famiglia/'];

export function sitemap(base) {
  const url = PAGINE.map((p) => `  <url><loc>${base}${p}</loc></url>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${url}\n</urlset>\n`;
}

export function robots(base) {
  return [
    'User-agent: *',
    'Allow: /',
    ...AREE_RISERVATE.map((p) => `Disallow: ${p}`),
    ...(base ? ['', `Sitemap: ${base}/sitemap.xml`] : []),
    '',
  ].join('\n');
}

export default function handler(req, res) {
  const base = dominioProduzione();
  res.setHeader('Cache-Control', 'public, s-maxage=3600');
  if (req.query?.tipo === 'robots') {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return res.status(200).send(robots(base));
  }
  if (!base) {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return res.status(404).send('Dominio non configurato (SITE_URL).');
  }
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  return res.status(200).send(sitemap(base));
}
