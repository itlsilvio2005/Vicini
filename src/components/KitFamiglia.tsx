import { useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { AlertTriangle, Check, ChevronDown, Copy, Download, FileImage, Printer, Send } from 'lucide-react';
import { urlPubblico } from '../data';
import { CambioIcona } from './CambioIcona';

interface Props {
  manifestoId: string;
  nomeDefunto: string;
  pubblicato: boolean;
  /** Pannello sempre aperto, senza la riga richiudibile: l'apertura la gestisce chi lo usa («Link e QR»). */
  soloPannello?: boolean;
}

function esc(valore: string) {
  return valore
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Kit per la famiglia: link, QR code scansionabile, messaggio WhatsApp già scritto
 * e locandina A5 da stampare. Serve all'agenzia per far arrivare parenti e conoscenti
 * sul manifesto senza dover spiegare nulla.
 */
export function KitFamiglia({ manifestoId, nomeDefunto, pubblicato, soloPannello = false }: Props) {
  const [apertoInterno, setAperto] = useState(false);
  const aperto = soloPannello || apertoInterno;
  const [copiato, setCopiato] = useState(false);
  const qrRef = useRef<HTMLDivElement>(null);
  // Sempre il dominio pubblico (VITE_PUBLIC_URL), mai quello da cui l'agenzia sta lavorando.
  const url = `${urlPubblico()}/manifesto/${manifestoId}`;
  // Il QR porta "?da=qr": così l'agenzia sa quante persone arrivano dal manifesto di carta.
  const urlQr = `${url}?da=qr`;
  const dominioProvvisorio = /\.vercel\.app$/i.test(new URL(url).hostname);

  const svgQr = () => qrRef.current?.querySelector('svg')?.outerHTML ?? '';

  const copia = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiato(true);
      setTimeout(() => setCopiato(false), 2500);
    } catch {
      window.prompt('Copia il link:', url);
    }
  };

  const whatsapp = () => {
    const testo =
      `Gentile famiglia, il manifesto di ${nomeDefunto} è online. ` +
      `Qui potete consultarlo, condividerlo con parenti e amici e leggere i pensieri di cordoglio: ${url}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(testo)}`, '_blank', 'noopener');
  };

  const scaricaSvg = () => {
    const blob = new Blob([svgQr()], { type: 'image/svg+xml' });
    const href = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = href;
    a.download = `qr-manifesto-${manifestoId.slice(0, 8)}.svg`;
    a.click();
    URL.revokeObjectURL(href);
  };

  /**
   * QR da inserire nel file di stampa del manifesto di carta: PNG 1200×1500 px,
   * sfondo bianco, QR grande e due righe di testo. A 300 dpi è circa 10×12,7 cm:
   * l'impaginatore lo riduce quanto serve (consigliato almeno 2,5 cm di lato).
   */
  const scaricaPngStampa = async () => {
    const svg = svgQr();
    if (!svg) return;
    const img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    try {
      await img.decode();
    } catch {
      window.alert('Non è stato possibile creare l\'immagine. Usa «Scarica QR» (SVG).');
      return;
    }
    const L = 1200;
    const H = 1500;
    const canvas = document.createElement('canvas');
    canvas.width = L;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, L, H);
    const lato = 1000;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, (L - lato) / 2, 100, lato, lato);
    ctx.fillStyle = '#1c2b45';
    ctx.textAlign = 'center';
    ctx.font = '600 64px Georgia, serif';
    ctx.fillText('Inquadra per lasciare un pensiero', L / 2, 1240);
    ctx.font = '44px Georgia, serif';
    ctx.fillText('orari, luoghi e indicazioni', L / 2, 1310);
    ctx.fillStyle = '#555555';
    ctx.font = '36px Arial, sans-serif';
    ctx.fillText(new URL(url).hostname, L / 2, 1400);
    canvas.toBlob((blob) => {
      if (!blob) return;
      const href = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = href;
      a.download = `qr-stampa-${manifestoId.slice(0, 8)}.png`;
      a.click();
      URL.revokeObjectURL(href);
    }, 'image/png');
  };

  const stampa = () => {
    const finestra = window.open('', '_blank');
    if (!finestra) {
      window.alert('Il browser ha bloccato la finestra di stampa. Consenti i popup per questo sito e riprova.');
      return;
    }
    finestra.document.write(`<!doctype html><html lang="it"><head><meta charset="utf-8">
<title>Locandina ${esc(nomeDefunto)}</title>
<style>
  @page { size: A5; margin: 14mm; }
  body { font-family: Georgia, serif; color: #1c2b45; text-align: center; margin: 0; }
  h1 { font-size: 26pt; margin: 18mm 0 4mm; }
  p { font-size: 13pt; margin: 3mm 0; }
  svg { width: 70mm; height: 70mm; margin: 8mm 0; }
  small { font-size: 10pt; color: #555; word-break: break-all; }
</style></head><body>
<h1>${esc(nomeDefunto)}</h1>
<p>Inquadra il codice con la fotocamera del telefono<br>per leggere il manifesto e lasciare un pensiero.</p>
${svgQr()}
<p><small>${esc(url)}</small></p>
<script>window.onload = function () { window.print(); };</script>
</body></html>`);
    finestra.document.close();
  };

  return (
    <div className="mt-3 border-t border-line-soft pt-3">
      {!soloPannello && (
      <button
        onClick={() => setAperto((v) => !v)}
        aria-expanded={aperto}
        className="flex items-center gap-2 text-sm font-medium text-bronze-700 hover:text-bronze-600"
      >
        Link e QR code per la famiglia
        <ChevronDown className={`h-4 w-4 transition-transform ${aperto ? 'rotate-180' : ''}`} />
      </button>
      )}

      {aperto && (
        <div className={`${soloPannello ? '' : 'mt-3 '}flex flex-col gap-4 sm:flex-row sm:items-start`}>
          <div ref={qrRef} className="shrink-0 rounded-md border border-stone-200 bg-white p-2">
            <QRCodeSVG value={urlQr} size={132} level="M" marginSize={0} />
          </div>
          <div className="min-w-0 flex-1 space-y-3">
            {!pubblicato && (
              <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
                Questo manifesto è ancora una bozza: il link funzionerà dopo la pubblicazione.
              </p>
            )}
            {dominioProvvisorio && (
              <p className="flex items-start gap-2 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                Il sito non ha ancora il suo dominio definitivo: il QR funziona, ma smetterà di funzionare quando cambierà
                indirizzo. Per ora non stamparlo sui manifesti affissi.
              </p>
            )}
            <p className="break-all font-mono text-xs text-gray-500">{url}</p>
            <div className="flex flex-wrap gap-2">
              <button onClick={copia} className="flex items-center gap-1.5 rounded-lg border border-stone-300 px-3 py-1.5 text-sm hover:border-bronze-500">
                <CambioIcona cambiata={copiato} prima={<Copy className="h-4 w-4" />} dopo={<Check className="h-4 w-4 text-green-700" />} /> {copiato ? 'Copiato' : 'Copia link'}
              </button>
              <button onClick={whatsapp} className="flex items-center gap-1.5 rounded-lg border border-stone-300 px-3 py-1.5 text-sm hover:border-bronze-500">
                <Send className="h-4 w-4" /> Invia alla famiglia
              </button>
              <button onClick={stampa} className="flex items-center gap-1.5 rounded-lg border border-stone-300 px-3 py-1.5 text-sm hover:border-bronze-500">
                <Printer className="h-4 w-4" /> Stampa locandina A5
              </button>
              <button onClick={scaricaSvg} className="flex items-center gap-1.5 rounded-lg border border-stone-300 px-3 py-1.5 text-sm hover:border-bronze-500">
                <Download className="h-4 w-4" /> Scarica QR
              </button>
              <button onClick={scaricaPngStampa} className="flex items-center gap-1.5 rounded-lg border border-stone-300 px-3 py-1.5 text-sm hover:border-bronze-500">
                <FileImage className="h-4 w-4" /> QR per il manifesto di carta
              </button>
            </div>
            <p className="text-xs text-gray-500">
              «QR per il manifesto di carta» scarica un&apos;immagine da inserire nel file di stampa del manifesto, accanto
              ai dati del funerale. Lasciala larga almeno 2,5 cm perché si legga bene con il telefono.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
