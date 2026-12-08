/**
 * Ricerca per nome in bacheca: senza accenti né maiuscole, parole in qualsiasi
 * ordine («rossi mario» trova «Mario Rossi»), apostrofi e trattini ignorati.
 */
export function normalizzaNome(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[’'`´\-.,]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Parole utili della ricerca (almeno 2 lettere ciascuna). */
export function paroleRicerca(q: string): string[] {
  return normalizzaNome(q).split(' ').filter((p) => p.length >= 2);
}

/** Vero se ogni parola cercata è l'inizio di una parola del nome («ros» trova «Rossi», non «Barossi»). */
export function nomeCorrisponde(nome: string, q: string): boolean {
  const parole = paroleRicerca(q);
  if (!parole.length) return false;
  const pezzi = normalizzaNome(nome).split(' ');
  return parole.every((p) => pezzi.some((x) => x.startsWith(p)));
}

/** Testo per il filtro ilike del database: la parola più lunga, senza caratteri speciali di PostgREST. */
export function filtroDatabase(q: string): string | null {
  const parole = paroleRicerca(q).map((p) => p.replace(/[^a-z0-9]/g, '')).filter((p) => p.length >= 3);
  if (!parole.length) return null;
  return parole.sort((a, b) => b.length - a.length)[0];
}
