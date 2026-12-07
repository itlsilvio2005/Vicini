// ============================================================================
// Edge Function "avvisi" — notifiche "nuovo manifesto nel tuo comune" (Blocco 10).
//
// POST { azione: "chiave" } → { chiave }  chiave pubblica VAPID per iscrivere il browser
//                                         (generata e salvata al primo uso)
// POST { azione: "invia" }  → { manifesti, inviati }
//   prende i manifesti pubblicati nelle ultime 48 ore e mai avvisati
//   (avvisi_prenota: ognuno UNA volta sola) e manda la notifica agli iscritti del
//   comune. La chiama il sito subito dopo la pubblicazione; chiamarla di nuovo
//   non manda doppioni.
//
// Segreti facoltativi (Supabase → Edge Functions → Secrets):
//   ORIGINI_AMMESSE  come per l'assistente (dominio del sito, separati da virgola)
//   AVVISI_SOGGETTO  contatto VAPID, es. "mailto:info@dominio.it" o "https://dominio.it"
// SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY li fornisce Supabase.
// ============================================================================

import { generaChiaviVapid, inviaPush, type ChiaviVapid, type IscrizionePush } from './webpush.ts';

export interface Dipendenze {
  env: (k: string) => string | undefined;
  rpc: (nome: string, argomenti?: Record<string, unknown>) => Promise<unknown>;
  fetch: typeof fetch;
}

interface Prenotato {
  manifesto_id: string;
  nome_defunto: string;
  comune: string;
  funerale_giorno: string | null;
  funerale_ora: string | null;
  funerale_luogo: string | null;
}

const PARALLELI = 20;

/** Testo della notifica: corto, perché il telefono taglia dopo due righe. */
export function messaggioAvviso(m: Prenotato): { titolo: string; testo: string; url: string; tag: string } {
  const giorno = (m.funerale_giorno ?? '').replace(/\s+\d{4}$/, '').trim(); // "Sabato 12 dicembre"
  const quando = [giorno, m.funerale_ora ? `ore ${m.funerale_ora}` : ''].filter(Boolean).join(', ');
  const dove = (m.funerale_luogo ?? '').trim();
  const dettagli = [quando, dove].filter(Boolean).join(' · ');
  return {
    titolo: `Manifesto a ${m.comune}`,
    testo: dettagli ? `${m.nome_defunto}. Funerale ${dettagli}` : m.nome_defunto,
    url: `/manifesto/${m.manifesto_id}?da=avviso`,
    tag: `manifesto-${m.manifesto_id}`,
  };
}

/** Stessa regola di riservato.endpoint_push_valido: si scrive solo ai servizi push noti. */
export function endpointValido(e: string): boolean {
  return (
    e.length <= 1000 &&
    /^https:\/\/(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)\/[^\s<>"]+$/.test(e)
  );
}

const origineConsentita = (origine: string | null, ammessi: string | undefined): boolean => {
  const lista = (ammessi ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!lista.length) return true;
  if (!origine) return false;
  if (lista.includes(origine)) return true;
  if (lista.some((d) => d.includes('vercel.app')) && (/^https:\/\/vicini[a-z0-9-]*-silvio14\.vercel\.app$/.test(origine) || /^http:\/\/localhost:\d+$/.test(origine))) {
    return true;
  }
  return false;
};

async function chiaviVapid(d: Dipendenze): Promise<ChiaviVapid> {
  const esistenti = (await d.rpc('avvisi_chiavi')) as Partial<ChiaviVapid> | null;
  if (esistenti?.pubblica && esistenti?.privata) return esistenti as ChiaviVapid;
  const nuove = await generaChiaviVapid();
  // Se due richieste arrivano insieme il database tiene le prime e le restituisce a entrambe.
  const salvate = (await d.rpc('avvisi_salva_chiavi', { p_pubblica: nuove.pubblica, p_privata: nuove.privata })) as ChiaviVapid;
  return salvate;
}

export async function inviaAvvisi(d: Dipendenze): Promise<{ manifesti: number; inviati: number }> {
  const prenotati = ((await d.rpc('avvisi_prenota')) as Prenotato[] | null) ?? [];
  if (!prenotati.length) return { manifesti: 0, inviati: 0 };
  const chiavi = await chiaviVapid(d);
  const soggetto = d.env('AVVISI_SOGGETTO') || 'https://vicini-th38.vercel.app';
  let totale = 0;

  for (const m of prenotati) {
    const destinatari = (((await d.rpc('avvisi_destinatari', { p_comune: m.comune })) as IscrizionePush[] | null) ?? []).filter((x) =>
      endpointValido(x.endpoint),
    );
    const corpo = JSON.stringify(messaggioAvviso(m));
    const ok: string[] = [];
    const scaduti: string[] = [];
    const falliti: string[] = [];
    for (let i = 0; i < destinatari.length; i += PARALLELI) {
      const gruppo = destinatari.slice(i, i + PARALLELI);
      const esiti = await Promise.all(gruppo.map((x) => inviaPush(x, corpo, chiavi, soggetto, { fetch: d.fetch, ttl: 6 * 3600 })));
      esiti.forEach((e, j) => (e.ok ? ok : e.scaduta ? scaduti : falliti).push(gruppo[j].endpoint));
    }
    totale += ok.length;
    await d.rpc('avvisi_esito', {
      p_manifesto: m.manifesto_id,
      p_destinatari: destinatari.length,
      p_inviati: ok.length,
      p_ok: ok,
      p_scaduti: scaduti,
      p_falliti: falliti,
    });
  }
  return { manifesti: prenotati.length, inviati: totale };
}

export async function gestisci(req: Request, d: Dipendenze): Promise<Response> {
  const origine = req.headers.get('origin');
  const ok = origineConsentita(origine, d.env('ORIGINI_AMMESSE'));
  const h: Record<string, string> = {
    'Access-Control-Allow-Origin': ok ? (origine ?? '*') : 'null',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json; charset=utf-8',
    Vary: 'Origin',
  };
  const risp = (stato: number, corpo: unknown) => new Response(JSON.stringify(corpo), { status: stato, headers: h });

  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
  if (req.method !== 'POST') return risp(405, { errore: 'Metodo non consentito.' });
  if (!ok) return risp(403, { errore: 'Origine non consentita.' });

  let corpo: { azione?: unknown };
  try {
    corpo = await req.json();
  } catch {
    return risp(400, { errore: 'Richiesta non valida.' });
  }

  try {
    if (corpo?.azione === 'chiave') {
      const chiavi = await chiaviVapid(d);
      return risp(200, { chiave: chiavi.pubblica });
    }
    if (corpo?.azione === 'invia') {
      return risp(200, await inviaAvvisi(d));
    }
    return risp(400, { errore: 'Azione sconosciuta.' });
  } catch (e) {
    console.error('avvisi:', e instanceof Error ? e.message : e);
    return risp(500, { errore: 'Avvisi momentaneamente non disponibili.' });
  }
}

const Deno_ = (globalThis as any).Deno;
if (Deno_ && typeof Deno_.serve === 'function' && Deno_.env?.get('AVVISI_TEST') !== '1') {
  const url = Deno_.env.get('SUPABASE_URL');
  const key = Deno_.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const rpc = async (nome: string, argomenti: Record<string, unknown> = {}) => {
    const r = await fetch(`${url}/rest/v1/rpc/${nome}`, {
      method: 'POST',
      headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify(argomenti),
    });
    if (!r.ok) throw new Error(`rpc ${nome}: ${r.status}`);
    const testo = await r.text();
    return testo ? JSON.parse(testo) : null;
  };
  Deno_.serve((req: Request) => gestisci(req, { env: (k) => Deno_.env.get(k), rpc, fetch }));
}
