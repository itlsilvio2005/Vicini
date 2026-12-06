// Dominio pubblico di produzione, solo da variabili d'ambiente (nessun URL scritto nel codice):
//  1. SITE_URL            → da impostare su Vercel con il dominio definitivo (es. https://www.dominio.it)
//  2. VITE_PUBLIC_URL     → la stessa variabile usata dal frontend per QR e link di condivisione
//  3. VERCEL_PROJECT_PRODUCTION_URL → impostata da Vercel in automatico (dominio di produzione del progetto)
// I file che iniziano con "_" in api/ non diventano funzioni su Vercel.
export function dominioProduzione() {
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
