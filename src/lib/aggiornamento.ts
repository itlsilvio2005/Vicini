/*
 * Aggiornamento dei dati condivisi tra le pagine (manifesti, pensieri, conteggi degli omaggi).
 * Prima si caricavano una volta sola per visita: un errore di rete restava a schermo fino al ricaricamento
 * e chi teneva la scheda aperta vedeva dati vecchi. Senza import, così si prova con node.
 */

/** Oltre questo tempo i dati si richiedono di nuovo, tornando sulla scheda o cambiando pagina. */
export const FRESCHEZZA_MS = 3 * 60_000;

/** Chiama `fai` quando si torna sulla scheda del browser o torna la rete. Restituisce la funzione per smettere. */
export function alRitorno(fai: () => void): () => void {
  const seVisibile = () => {
    if (document.visibilityState === 'visible') fai();
  };
  document.addEventListener('visibilitychange', seVisibile);
  window.addEventListener('online', seVisibile);
  return () => {
    document.removeEventListener('visibilitychange', seVisibile);
    window.removeEventListener('online', seVisibile);
  };
}

/**
 * Regola quando ricaricare. `carica` restituisce true se è andata bene; in caso di errore chi carica
 * tiene i dati precedenti e qui si riprova alla prossima occasione (non prima di `pausaErroreMs`).
 */
export function creaAggiornamento(
  carica: () => Promise<boolean>,
  { freschezzaMs = FRESCHEZZA_MS, pausaErroreMs = 0, adesso = Date.now }: { freschezzaMs?: number; pausaErroreMs?: number; adesso?: () => number } = {},
) {
  let inCorso: Promise<void> | null = null;
  let prossimo = 0; // da questo momento in poi i dati vanno richiesti di nuovo
  let daRifare = false;

  /** Ricarica adesso. Se un caricamento è già partito ne segue un altro: il primo potrebbe avere dati superati. */
  function ricarica(): Promise<void> {
    if (inCorso) {
      daRifare = true;
      return inCorso;
    }
    inCorso = (async () => {
      do {
        daRifare = false;
        const ok = await carica().catch(() => false);
        prossimo = adesso() + (ok ? freschezzaMs : pausaErroreMs);
      } while (daRifare);
      inCorso = null;
    })();
    return inCorso;
  }

  return {
    ricarica,
    /** Ricarica solo se serve: mai caricati, vecchi o ultimo tentativo fallito. */
    seServe(): void {
      if (!inCorso && adesso() >= prossimo) void ricarica();
    },
    /** I dati sono cambiati (es. manifesto pubblicato): si richiedono alla prossima pagina che li usa. */
    scaduti(): void {
      prossimo = 0;
      if (inCorso) daRifare = true;
    },
  };
}
