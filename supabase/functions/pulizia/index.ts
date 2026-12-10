// ============================================================================
// Edge Function "pulizia" — conservazione dei dati (Blocco 19, audit privacy 10/12/2026).
//
// La chiama ogni notte il job pianificato «vicini-pulizia-file» (pg_cron + pg_net) con
// l'intestazione x-pulizia = riservato.segreti['pulizia']. Nessun utente la chiama.
//
//  1. Toglie dallo Storage i file in coda (riservato.file_da_eliminare): foto dei manifesti
//     cancellati o mai usati, loghi e foto sede non più usati. Il database non può farlo da
//     solo: Supabase vieta di cancellare i file con SQL.
//  2. Avvisa via email gli account privati inattivi da 23 mesi che saranno cancellati dopo
//     30 giorni. L'avviso viene segnato SOLO se l'email è partita: senza avviso nessun
//     account viene mai cancellato (lo fa pulizia_conservazione() in SQL).
//
// Segreti (Supabase → Edge Functions → Secrets):
//   RESEND_API_KEY        chiave del fornitore email Resend (facoltativa: senza, niente avvisi)
//   EMAIL_MITTENTE        es. "Vicini <avvisi@dominio.it>" (dominio verificato su Resend)
//   SITO_URL              es. "https://www.dominio.it" (link nell'email)
// SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY li fornisce Supabase.
// Da pubblicare con «verifica JWT» DISATTIVATA: il controllo è il segreto x-pulizia.
// ============================================================================

export interface Dipendenze {
  env: (k: string) => string | undefined;
  rpc: (nome: string, argomenti?: Record<string, unknown>) => Promise<unknown>;
  rimuovi: (bucket: string, percorsi: string[]) => Promise<{ errore?: string }>;
  fetch: typeof fetch;
}

interface FileInCoda {
  id: number;
  bucket: string;
  percorso: string;
}

interface AccountDaAvvisare {
  utente_id: string;
  email: string;
  ultimo_accesso: string;
}

const risp = (stato: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status: stato, headers: { 'content-type': 'application/json' } });

/** Data leggibile in italiano, es. «10 gennaio 2029». */
export function dataItaliana(d: Date): string {
  return d.toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Rome' });
}

/** Testo dell'avviso di inattività: semplice, senza dati oltre all'email del destinatario. */
export function emailAvviso(sito: string, adesso: Date = new Date()): { oggetto: string; testo: string } {
  const entro = new Date(adesso.getTime() + 30 * 24 * 3600 * 1000);
  const link = `${sito.replace(/\/$/, '')}/login`;
  return {
    oggetto: 'Il tuo account Vicini sarà cancellato tra 30 giorni',
    testo:
      'Ciao,\n\n' +
      'non accedi al tuo account Vicini da quasi due anni. Per non conservare dati che non usi più, ' +
      `il ${dataItaliana(entro)} cancelleremo l'account con le volontà e l'elenco del Nucleo.\n\n` +
      `Se vuoi tenerlo, basta accedere una volta da qui: ${link}\n\n` +
      'Se non ti serve più non devi fare nulla.\n\nVicini',
  };
}

export async function svuotaCoda(d: Dipendenze): Promise<{ eliminati: number; falliti: number }> {
  let eliminati = 0;
  let falliti = 0;
  for (let giro = 0; giro < 10; giro++) {
    const coda = ((await d.rpc('pulizia_file_in_coda', { p_limite: 200 })) ?? []) as FileInCoda[];
    if (coda.length === 0) break;
    const perBucket = new Map<string, FileInCoda[]>();
    for (const f of coda) perBucket.set(f.bucket, [...(perBucket.get(f.bucket) ?? []), f]);
    for (const [bucket, file] of perBucket) {
      const esito = await d.rimuovi(bucket, file.map((f) => f.percorso));
      const ids = file.map((f) => f.id);
      if (esito.errore) {
        falliti += ids.length;
        await d.rpc('pulizia_file_esito', { p_eliminati: [], p_falliti: ids, p_errore: esito.errore });
      } else {
        eliminati += ids.length;
        await d.rpc('pulizia_file_esito', { p_eliminati: ids, p_falliti: [] });
      }
    }
    if (coda.length < 200) break;
  }
  return { eliminati, falliti };
}

export async function avvisaInattivi(d: Dipendenze, adesso: Date = new Date()): Promise<{ avvisati: number; saltati: string | null }> {
  const chiave = d.env('RESEND_API_KEY');
  const mittente = d.env('EMAIL_MITTENTE');
  const sito = d.env('SITO_URL');
  if (!chiave || !mittente || !sito) return { avvisati: 0, saltati: 'fornitore email non configurato' };
  const elenco = ((await d.rpc('pulizia_account_da_avvisare', { p_limite: 50 })) ?? []) as AccountDaAvvisare[];
  const { oggetto, testo } = emailAvviso(sito, adesso);
  let avvisati = 0;
  for (const a of elenco) {
    const r = await d.fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${chiave}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: mittente, to: [a.email], subject: oggetto, text: testo }),
    });
    if (!r.ok) continue; // niente avviso = niente cancellazione: si riprova la notte dopo
    await d.rpc('pulizia_segna_avviso', { p_utente: a.utente_id });
    avvisati++;
  }
  return { avvisati, saltati: null };
}

export async function gestisci(req: Request, d: Dipendenze): Promise<Response> {
  if (req.method !== 'POST') return risp(405, { errore: 'Metodo non ammesso.' });
  const segreto = req.headers.get('x-pulizia') ?? '';
  try {
    const valido = segreto !== '' && (await d.rpc('pulizia_segreto_valido', { p_segreto: segreto })) === true;
    if (!valido) return risp(403, { errore: 'Non autorizzato.' });
    const file = await svuotaCoda(d);
    const avvisi = await avvisaInattivi(d);
    return risp(200, { file, avvisi });
  } catch (e) {
    console.error('pulizia:', e instanceof Error ? e.message : e);
    return risp(500, { errore: 'Pulizia non riuscita.' });
  }
}

// deno-lint-ignore no-explicit-any
const Deno_ = (globalThis as any).Deno;
if (Deno_ && typeof Deno_.serve === 'function' && Deno_.env?.get('PULIZIA_TEST') !== '1') {
  const url = Deno_.env.get('SUPABASE_URL');
  const key = Deno_.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const intest = { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' };
  const rpc = async (nome: string, argomenti: Record<string, unknown> = {}) => {
    const r = await fetch(`${url}/rest/v1/rpc/${nome}`, { method: 'POST', headers: intest, body: JSON.stringify(argomenti) });
    if (!r.ok) throw new Error(`rpc ${nome}: ${r.status}`);
    const testo = await r.text();
    return testo ? JSON.parse(testo) : null;
  };
  // API Storage: DELETE /storage/v1/object/{bucket} con { prefixes: [...] } cancella i file indicati.
  const rimuovi = async (bucket: string, percorsi: string[]) => {
    const r = await fetch(`${url}/storage/v1/object/${encodeURIComponent(bucket)}`, {
      method: 'DELETE',
      headers: intest,
      body: JSON.stringify({ prefixes: percorsi }),
    });
    return r.ok ? {} : { errore: `storage ${r.status}: ${(await r.text()).slice(0, 200)}` };
  };
  Deno_.serve((req: Request) => gestisci(req, { env: (k) => Deno_.env.get(k), rpc, rimuovi, fetch }));
}
