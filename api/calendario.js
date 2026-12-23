// ============================================================================
// Evento da calendario (.ics) della cerimonia: /api/calendario?id=<manifesto>
// ----------------------------------------------------------------------------
// Su iPhone un file creato nella pagina finisce tra i download: servito dal
// server come text/calendar, invece, Safari può proporre l'aggiunta al calendario.
// Legge il manifesto da Supabase AL MOMENTO, con la chiave pubblica: solo
// manifesti pubblicati e non archiviati, mai bozze.
// Android usa Google Calendar (vedi src/lib/calendario.ts).
// ============================================================================

import { dominioProduzione } from './_dominio.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Stesse regole di orarioCerimonia() in src/lib/calendario.ts: un orario dubbio non diventa un evento.
const ORA = /^\s*(?:ore\s+|h\.?\s*)?(\d{1,2})(?:\s*[:.,]\s*(\d{2}))?\s*$/i;

const pulisci = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();

/** Testo ICS (RFC 5545 3.3.11): si proteggono \ ; , e gli a capo. */
const testo = (v) => String(v ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** Righe di al massimo 75 byte (RFC 5545 3.1), senza spezzare le lettere accentate. */
function piega(riga) {
  const pezzi = [];
  let pezzo = '';
  let byte = 0;
  for (const c of riga) {
    const n = Buffer.byteLength(c);
    if (byte + n > 75) {
      pezzi.push(pezzo);
      pezzo = ' ';
      byte = 1;
    }
    pezzo += c;
    byte += n;
  }
  pezzi.push(pezzo);
  return pezzi.join('\r\n');
}

const utc = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

/** Data e ora di Roma → istante (ms). null se non sono valide. */
export function istanteRoma(data, ora) {
  const g = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(data ?? ''));
  const o = ORA.exec(String(ora ?? ''));
  if (!g || !o || Number(o[1]) > 23 || Number(o[2] ?? 0) > 59) return null;
  const comeUtc = Date.UTC(+g[1], +g[2] - 1, +g[3], +o[1], Number(o[2] ?? 0));
  if (new Date(comeUtc).toISOString().slice(0, 10) !== data) return null;
  // Scarto di Roma in quel momento: 1 ora d'inverno, 2 d'estate.
  const scarto = (ms) => {
    const p = Object.fromEntries(
      new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Europe/Rome', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric',
      }).formatToParts(ms).map((x) => [x.type, Number(x.value)]),
    );
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - ms;
  };
  return comeUtc - scarto(comeUtc - scarto(comeUtc));
}

export default async function handler(req, res) {
  const rispondi = (stato, corpo, tipo, cache) => {
    res.setHeader('Content-Type', tipo);
    res.setHeader('Cache-Control', cache);
    res.setHeader('X-Robots-Tag', 'noindex');
    res.status(stato).send(corpo);
  };
  const errore = (stato, messaggio) => rispondi(stato, messaggio, 'text/plain; charset=utf-8', 'no-store');

  const id = String(req.query?.id ?? '');
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const chiave = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
  if (!UUID.test(id) || !supabaseUrl || !chiave) return errore(404, 'Cerimonia non trovata.');

  let m;
  try {
    const q = new URLSearchParams({
      id: `eq.${id}`,
      pubblicato: 'eq.true',
      archiviato_il: 'is.null',
      select: 'nome_defunto,tipo_avviso,comune,funerale_data,funerale_ora,funerale_luogo,funerale_indirizzo',
      limit: '1',
    });
    const r = await fetch(`${supabaseUrl.replace(/\/$/, '')}/rest/v1/manifesti?${q}`, {
      headers: { apikey: chiave, Authorization: `Bearer ${chiave}` },
      signal: AbortSignal.timeout(4000),
    });
    if (!r.ok) throw new Error(`Supabase ${r.status}`);
    m = (await r.json())[0];
  } catch {
    return errore(503, 'Calendario non raggiungibile in questo momento. Riprova tra poco.');
  }

  const inizio = m ? istanteRoma(m.funerale_data, m.funerale_ora) : null;
  const nome = pulisci(m?.nome_defunto);
  if (inizio === null || !nome) return errore(404, 'Cerimonia non trovata.');

  const url = `${dominioProduzione()}/manifesto/${id}`;
  const luogo = [m.funerale_luogo, m.funerale_indirizzo || m.comune].map(pulisci).filter(Boolean).join(', ');
  const titolo = `${!m.tipo_avviso || m.tipo_avviso === 'Annuncio' ? 'Funerale di' : 'Cerimonia per'} ${nome}`;
  const righe = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Vicini//Manifesti//IT',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${id}@vicini`,
    `DTSTAMP:${utc(Date.now())}`,
    `DTSTART:${utc(inizio)}`,
    // La durata non è scritta sul manifesto: un'ora è solo lo spazio occupato in agenda.
    `DTEND:${utc(inizio + 3600000)}`,
    `SUMMARY:${testo(titolo)}`,
    luogo && `LOCATION:${testo(luogo)}`,
    `DESCRIPTION:${testo(`Prima di partire controlla l'orario sul manifesto: ${url}`)}`,
    `URL:${url}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].filter(Boolean);

  res.setHeader('Content-Disposition', 'inline; filename="cerimonia.ics"');
  // Mai in cache: se l'agenzia corregge l'orario, chi scarica dopo riceve quello giusto.
  return rispondi(200, `${righe.map(piega).join('\r\n')}\r\n`, 'text/calendar; charset=utf-8', 'no-store');
}
