/**
 * Blocco 12: libro dei pensieri per la famiglia.
 * Pagina da stampare o da salvare in PDF ("Salva come PDF" nella stampa del
 * telefono o del computer). Solo i pensieri approvati, in ordine di arrivo.
 * Nessuna libreria: HTML semplice, generato qui e aperto in una nuova finestra.
 */

export interface DatiLibro {
  nome_defunto: string;
  anni?: number | null;
  comune?: string | null;
  data_morte?: string | null;
  funerale_giorno?: string | null;
  funerale_luogo?: string | null;
  ringraziamento?: string | null;
  agenzia?: string | null;
}

export interface PensieroLibro {
  nome: string;
  relazione: string | null;
  testo: string;
  approvato: boolean;
  creato_il: string;
}

export const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const dataLunga = (iso: string) =>
  new Date(iso).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Rome' });

/** Pensieri da mettere nel libro: solo approvati, dal primo all'ultimo. */
export function pensieriDelLibro(items: PensieroLibro[]): PensieroLibro[] {
  return items.filter((p) => p.approvato).sort((a, b) => a.creato_il.localeCompare(b.creato_il));
}

export function htmlLibro(d: DatiLibro, items: PensieroLibro[]): string {
  const pensieri = pensieriDelLibro(items);
  const sotto = [d.anni ? `${d.anni} anni` : '', d.comune ?? '', d.data_morte ? `mancato il ${d.data_morte}` : ''].filter(Boolean).join(' · ');
  const funerale = [d.funerale_giorno, d.funerale_luogo].filter(Boolean).join(' · ');
  const corpo = pensieri.length
    ? pensieri
        .map(
          (p) => `<article>
  <p class="testo">${esc(p.testo).replace(/\n/g, '<br>')}</p>
  <p class="firma">${esc(p.nome)}${p.relazione ? ` <span>· ${esc(p.relazione)}</span>` : ''} <span>· ${esc(dataLunga(p.creato_il))}</span></p>
</article>`,
        )
        .join('\n')
    : '<p class="vuoto">Nessun pensiero approvato.</p>';

  return `<!doctype html><html lang="it"><head><meta charset="utf-8">
<title>Libro dei pensieri · ${esc(d.nome_defunto)}</title>
<style>
  @page { size: A4; margin: 18mm 16mm; }
  body { font-family: Georgia, 'Times New Roman', serif; color: #1c2b45; margin: 0 auto; max-width: 170mm; padding: 8mm 0; }
  header { text-align: center; border-bottom: 1px solid #b08d57; padding-bottom: 8mm; margin-bottom: 8mm; }
  .kicker { font-size: 9pt; letter-spacing: .25em; text-transform: uppercase; color: #8a6a3a; margin: 0 0 4mm; }
  h1 { font-size: 26pt; font-weight: normal; margin: 0 0 3mm; }
  .sotto, .funerale { font-size: 11pt; color: #4a5568; margin: 1mm 0; }
  .ringraziamento { margin: 0 0 8mm; padding: 5mm 6mm; background: #f6f1e7; border-radius: 3mm; font-size: 12pt; line-height: 1.5; }
  .ringraziamento b { display: block; font-size: 9pt; letter-spacing: .2em; text-transform: uppercase; color: #8a6a3a; margin-bottom: 2mm; font-weight: normal; }
  article { break-inside: avoid; page-break-inside: avoid; border-bottom: 1px solid #e5ddd0; padding: 4mm 0; }
  .testo { font-size: 12.5pt; line-height: 1.55; margin: 0 0 2mm; font-style: italic; }
  .firma { font-size: 10.5pt; margin: 0; font-weight: bold; }
  .firma span { font-weight: normal; color: #4a5568; }
  .vuoto { text-align: center; color: #4a5568; font-style: italic; }
  footer { margin-top: 10mm; text-align: center; font-size: 9pt; color: #6b7280; }
</style></head><body>
<header>
  <p class="kicker">Libro dei pensieri</p>
  <h1>${esc(d.nome_defunto)}</h1>
  ${sotto ? `<p class="sotto">${esc(sotto)}</p>` : ''}
  ${funerale ? `<p class="funerale">Funerale: ${esc(funerale)}</p>` : ''}
</header>
${d.ringraziamento ? `<section class="ringraziamento"><b>La famiglia ringrazia</b>${esc(d.ringraziamento).replace(/\n/g, '<br>')}</section>` : ''}
${corpo}
<footer>${pensieri.length} ${pensieri.length === 1 ? 'pensiero' : 'pensieri'}${d.agenzia ? ` · ${esc(d.agenzia)}` : ''} · Vicini</footer>
</body></html>`;
}

/** Apre il libro in una nuova finestra e avvia la stampa. false se il browser blocca la finestra. */
export function apriLibro(d: DatiLibro, items: PensieroLibro[]): boolean {
  const finestra = window.open('', '_blank');
  if (!finestra) return false;
  finestra.document.write(htmlLibro(d, items));
  finestra.document.close();
  finestra.focus();
  setTimeout(() => finestra.print(), 300);
  return true;
}
