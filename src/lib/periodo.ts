/** Periodo dei cruscotti: 1 = oggi (ora di Roma), 7 e 30 giorni. */
export type Periodo = 1 | 7 | 30;
export const PERIODI: { giorni: Periodo; etichetta: string; testo: string }[] = [
  { giorni: 1, etichetta: 'Oggi', testo: 'oggi' },
  { giorni: 7, etichetta: '7 giorni', testo: 'ultimi 7 giorni' },
  { giorni: 30, etichetta: '30 giorni', testo: 'ultimi 30 giorni' },
];

/** Inizio del periodo in ISO (mezzanotte di Roma di N-1 giorni fa), come agenzia_andamento. */
export function inizioPeriodo(giorni: Periodo | number, adesso: Date = new Date()): string {
  const oggiRoma = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit' }).format(adesso);
  const [a, m, g] = oggiRoma.split('-').map(Number);
  // Mezzanotte di Roma = 23:00 o 22:00 UTC del giorno prima: si ricava lo scarto dal fuso.
  const base = new Date(Date.UTC(a, m - 1, g - (giorni - 1), 0, 0, 0));
  const oraRoma = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Rome', hour: '2-digit', hourCycle: 'h23' }).format(base));
  const scarto = oraRoma >= 12 ? oraRoma - 24 : oraRoma;
  return new Date(base.getTime() - scarto * 3600_000).toISOString();
}

