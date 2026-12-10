// Dopo un nuovo rilascio su Vercel i file JavaScript della versione precedente non esistono più.
// Chi aveva il sito già aperto, al clic su "Mappa" o "Funerali di oggi" chiedeva un file sparito:
// la pagina restava ferma o mostrava "Si è verificato un errore imprevisto".
// Rimedio: si ricarica la pagina una volta sola, così il browser prende la versione nuova.

const CHIAVE = 'vicini:ricarica-versione';
const INTERVALLO_MS = 30_000; // mai più di una ricarica automatica ogni 30 secondi (niente cicli)

export function eErroreCaricamentoModulo(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS|module script.*MIME/i.test(msg);
}

/** Ricarica la pagina se non è già stato fatto negli ultimi 30 secondi. Restituisce true se ricarica. */
export function ricaricaPerVersioneNuova(adesso = Date.now(), archivio: Storage | null = sessioneSicura()): boolean {
  try {
    const ultima = Number(archivio?.getItem(CHIAVE) ?? 0);
    if (ultima && adesso - ultima < INTERVALLO_MS) return false;
    archivio?.setItem(CHIAVE, String(adesso));
  } catch {
    return false;
  }
  window.location.reload();
  return true;
}

export function avviaRecuperoVersioneNuova(): void {
  // Evento di Vite quando un import() dinamico (pagina caricata al bisogno) fallisce.
  window.addEventListener('vite:preloadError', (e) => {
    if (ricaricaPerVersioneNuova()) e.preventDefault();
  });
}

function sessioneSicura(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}
