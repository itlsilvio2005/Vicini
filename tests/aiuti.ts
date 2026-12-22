import type { Page } from '@playwright/test';

// Supabase finto regolabile durante il test: ritardi, errori e risposte per singola chiamata.
// Serve ai test della Fase 2 (dicembre 2026), dove il bug nasce da rete lenta o caduta. Nessun dato reale.
export const UTENTE = 'c0000000-0000-4000-8000-0000000000aa';
export const AGENZIA = 'a0000000-0000-4000-8000-000000000001';

/** Data ISO a N giorni da oggi, nel fuso italiano. */
export function traGiorni(giorni: number): string {
  const oggi = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const d = new Date(`${oggi}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + giorni);
  return d.toISOString().slice(0, 10);
}

export const idManifesto = (n: number) => `0b5c3a52-7d1e-4c1a-9a43-${String(n).padStart(12, '0')}`;

export function manifestiFinti(quanti: number): Record<string, any>[] {
  const comuni = ['Modena', 'Carpi', 'Vignola', 'Sassuolo'];
  return Array.from({ length: quanti }, (_, i) => ({
    id: idManifesto(i), agenzia_id: AGENZIA, nome_defunto: `Persona Prova ${i}`, anni: 80, data_nascita: null,
    data_morte: '1 dicembre 2026', comune: comuni[i % 4], rito: 'Civile', funerale_giorno: 'Giorno di prova',
    funerale_data: traGiorni(2), funerale_ora: '10:30', funerale_luogo: 'Luogo di prova', funerale_indirizzo: 'Piazza di Prova 2, Modena',
    pubblicato: true, pubblicato_il: '2026-12-01T10:00:00Z', created_at: '2026-12-01T09:00:00Z', foto_url: null, immagine_manifesto_url: null,
    agenzie: { id: AGENZIA, nome: 'Agenzia di Prova', indirizzo: 'Via Agenzia 3, Modena', telefono: '059 000000', email: 'prova@example.invalid' },
  }));
}

function sessioneFinta() {
  const scade = Math.floor(Date.now() / 1000) + 3600;
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return {
    access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: UTENTE, role: 'authenticated', exp: scade, aud: 'authenticated' })}.firma`,
    refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: scade,
    user: { id: UTENTE, email: 'prova@example.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' },
  };
}

export interface Chiamata {
  /** Tabella o funzione: "manifesti", "registra_interazione"… Con un filtro per id diventa "manifesti?id". */
  nome: string;
  metodo: string;
  corpo: any;
}

export interface Finto {
  chiamate: Chiamata[];
  /** Millisecondi di attesa prima della risposta, per nome. */
  ritardi: Record<string, number>;
  /** Nomi che rispondono con errore 500. */
  guasti: Set<string>;
  /** Risposte per nome: dati fissi oppure una funzione del corpo inviato. */
  risposte: Record<string, unknown | ((corpo: any) => unknown)>;
  quante: (nome: string) => number;
}

export async function supabaseRegolabile(
  page: Page,
  opz: { ruolo?: 'privato' | 'agenzia' | 'admin'; accesso?: boolean; manifesti?: Record<string, any>[]; risposte?: Finto['risposte'] } = {},
): Promise<Finto> {
  const manifesti = opz.manifesti ?? manifestiFinti(3);
  const finto: Finto = {
    chiamate: [],
    ritardi: {},
    guasti: new Set(),
    risposte: {
      manifesti,
      profilo_utenti: [{ id: UTENTE, email: 'prova@example.invalid', ruolo: opz.ruolo ?? 'privato', nome_completo: 'Utente di Prova' }],
      mia_agenzia: [{ id: AGENZIA, nome: 'Agenzia di Prova', indirizzo: 'Via Agenzia 3', telefono: '059 000000', email: 'prova@example.invalid' }],
      mia_configurazione_agenzia: { stato: 'attiva', moduli: {} },
      ...opz.risposte,
    },
    quante: (nome) => finto.chiamate.filter((c) => c.nome === nome).length,
  };
  if (opz.accesso) await page.addInitScript((s) => localStorage.setItem('sb-test-auth-token', s), JSON.stringify(sessioneFinta()));

  await page.route('https://test.supabase.co/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const id = url.searchParams.get('id')?.replace('eq.', '');
    const base = url.pathname.replace('/rest/v1/', '').replace('rpc/', '');
    const nome = base === 'manifesti' && id ? 'manifesti?id' : base;
    let corpo: any = null;
    try {
      corpo = req.postDataJSON();
    } catch {
      /* corpo non JSON */
    }
    finto.chiamate.push({ nome, metodo: req.method(), corpo });
    // La risposta si decide all'arrivo della richiesta, come fa il server.
    const guasto = finto.guasti.has(nome);
    const scelta = finto.risposte[nome] ?? (nome === 'manifesti?id' ? manifesti.filter((m) => m.id === id) : []);
    let dati = typeof scelta === 'function' ? scelta(corpo) : scelta;
    if (base === '/auth/v1/token') dati = sessioneFinta();
    if (base === '/auth/v1/user') dati = sessioneFinta().user;
    if (finto.ritardi[nome]) await new Promise((r) => setTimeout(r, finto.ritardi[nome]));
    if (guasto) return route.fulfill({ status: 500, json: { message: 'errore di prova' } }).catch(() => {});
    if ((req.headers()['accept'] ?? '').includes('vnd.pgrst.object')) {
      const riga = Array.isArray(dati) ? dati[0] : dati;
      if (!riga) return route.fulfill({ status: 406, json: { code: 'PGRST116', message: 'no rows' } }).catch(() => {});
      dati = riga;
    }
    return route.fulfill({ json: dati }).catch(() => {});
  });
  return finto;
}

/** Quello che succede quando si torna sulla scheda del browser: Supabase ricontrolla la sessione. */
export async function tornaSullaScheda(page: Page) {
  await page.evaluate(() => {
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('visibilitychange'));
  });
}
