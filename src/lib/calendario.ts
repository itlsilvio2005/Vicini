/**
 * «Aggiungi al calendario» sulla pagina del manifesto.
 * Android apre Google Calendar già compilato; iPhone e computer ricevono il file .ics
 * da /api/calendario (api/calendario.js). Funzioni pure, provate con `npm test`.
 */
import { cerimoniaSvolta, oggiRoma } from './dataFunerale.ts';

interface Cerimonia {
  id: string;
  nome: string;
  comune: string;
  tipoAvviso?: string;
  funeraleData?: string;
  funerale: { ora: string; luogo: string; indirizzo: string };
  archiviato?: string | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** "10:30", "ore 9.15", "h 10" → [ore, minuti]. null se c'è altro testo: un orario dubbio non va in agenda. */
export function orarioCerimonia(ora: string | null | undefined): [number, number] | null {
  const o = /^\s*(?:ore\s+|h\.?\s*)?(\d{1,2})(?:\s*[:.,]\s*(\d{2}))?\s*$/i.exec(String(ora ?? ''));
  if (!o) return null;
  const h = Number(o[1]);
  const min = Number(o[2] ?? 0);
  return h > 23 || min > 59 ? null : [h, min];
}

/** Link per aggiungere la cerimonia al calendario, o null se è passata o se data e ora non sono certe. */
export function linkCalendario(m: Cerimonia, urlManifesto: string, userAgent: string, oggi: string = oggiRoma()): string | null {
  const orario = orarioCerimonia(m.funerale.ora);
  const data = m.funeraleData;
  if (!orario || !data || !/^\d{4}-\d{2}-\d{2}$/.test(data) || m.archiviato || cerimoniaSvolta(data, oggi) || !UUID.test(m.id)) return null;
  if (!/Android/i.test(userAgent)) return `/api/calendario?id=${m.id}`;

  const inizio = Date.parse(`${data}T00:00:00Z`) + (orario[0] * 60 + orario[1]) * 60000;
  // Ora di Roma senza "Z": il fuso lo dice ctz. La durata non è sul manifesto: un'ora è solo lo spazio in agenda.
  const formato = (ms: number) => new Date(ms).toISOString().slice(0, 19).replace(/[-:]/g, '');
  const q = new URLSearchParams({
    action: 'TEMPLATE',
    text: `${!m.tipoAvviso || m.tipoAvviso === 'Annuncio' ? 'Funerale di' : 'Cerimonia per'} ${m.nome}`,
    dates: `${formato(inizio)}/${formato(inizio + 3600000)}`,
    ctz: 'Europe/Rome',
    location: [m.funerale.luogo, m.funerale.indirizzo || m.comune].filter(Boolean).join(', '),
    details: `Prima di partire controlla l'orario sul manifesto: ${urlManifesto}`,
  });
  return `https://calendar.google.com/calendar/render?${q}`;
}
