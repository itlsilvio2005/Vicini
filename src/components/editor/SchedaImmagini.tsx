import { useEffect, useRef, useState } from 'react';
import { Camera, Loader2, Upload, Trash2 } from 'lucide-react';
import { comprimiImmagine } from '../../lib/immagini';
import { Interruttore, TitoloSezione, type PropsScheda } from './campi';

const LARGHEZZA_FINALE = 600;
const ALTEZZA_FINALE = 720; // rapporto 5:6, verticale
const ANTEPRIMA_W = 250;
const ANTEPRIMA_H = 300;

/** Ritaglio guidato a 5:6: si trascina la foto e si regola lo zoom, l'anteprima è quella che verrà salvata. */
function RitagliaFoto({ file, onAnnulla, onConferma }: { file: File; onAnnulla: () => void; onConferma: (blob: Blob) => void }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [errore, setErrore] = useState('');
  const [zoom, setZoom] = useState(1);
  const [px, setPx] = useState(0.5);
  const [py, setPy] = useState(0.4); // i volti stanno nella parte alta della foto
  const trascina = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const url = URL.createObjectURL(file);
    const i = new Image();
    i.onload = () => setImg(i);
    i.onerror = () => setErrore('Non riesco a leggere questa immagine.');
    i.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const disegna = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    if (!img) return;
    const scala = Math.max(w / img.width, h / img.height) * zoom;
    const dw = img.width * scala;
    const dh = img.height * scala;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, (w - dw) * px, (h - dh) * py, dw, dh);
  };

  useEffect(() => {
    const c = canvasRef.current;
    const ctx = c?.getContext('2d');
    if (c && ctx) disegna(ctx, c.width, c.height);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [img, zoom, px, py]);

  const conferma = () => {
    if (!img) return;
    const c = document.createElement('canvas');
    c.width = LARGHEZZA_FINALE;
    c.height = ALTEZZA_FINALE;
    const ctx = c.getContext('2d');
    if (!ctx) return setErrore('Il browser non supporta il ritaglio.');
    disegna(ctx, c.width, c.height);
    c.toBlob((b) => (b ? onConferma(b) : setErrore('Ritaglio non riuscito.')), 'image/jpeg', 0.86);
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-labelledby="ritaglio-titolo">
      <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl">
        <h3 id="ritaglio-titolo" className="text-lg font-bold text-gray-900">Ritaglia la foto (verticale 5:6)</h3>
        <p className="mb-3 text-xs text-gray-600">Trascina la foto per centrare il volto, poi regola lo zoom.</p>
        {errore ? (
          <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{errore}</p>
        ) : (
          <div className="flex gap-4">
            <canvas
              ref={canvasRef}
              width={ANTEPRIMA_W}
              height={ANTEPRIMA_H}
              aria-label="Anteprima del ritaglio"
              className="aspect-[5/6] w-[250px] max-w-[60%] cursor-grab touch-none rounded-lg border border-gray-300 bg-gray-100"
              onPointerDown={(e) => { trascina.current = { x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture(e.pointerId); }}
              onPointerUp={() => { trascina.current = null; }}
              onPointerMove={(e) => {
                const t = trascina.current;
                if (!t || !img) return;
                const r = e.currentTarget.getBoundingClientRect();
                const scala = Math.max(ANTEPRIMA_W / img.width, ANTEPRIMA_H / img.height) * zoom;
                const liberoX = img.width * scala - ANTEPRIMA_W;
                const liberoY = img.height * scala - ANTEPRIMA_H;
                const k = ANTEPRIMA_W / r.width; // pixel schermo → pixel canvas
                if (liberoX > 0) setPx((v) => Math.min(1, Math.max(0, v + ((e.clientX - t.x) * k) / liberoX)));
                if (liberoY > 0) setPy((v) => Math.min(1, Math.max(0, v + ((e.clientY - t.y) * k) / liberoY)));
                trascina.current = { x: e.clientX, y: e.clientY };
              }}
            />
            <div className="min-w-0 flex-1 space-y-3 text-xs text-gray-700">
              <label className="block">
                Zoom
                <input type="range" min={1} max={3} step={0.05} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="w-full" />
              </label>
              <label className="block">
                Sposta in orizzontale
                <input type="range" min={0} max={1} step={0.01} value={px} onChange={(e) => setPx(Number(e.target.value))} className="w-full" />
              </label>
              <label className="block">
                Sposta in verticale
                <input type="range" min={0} max={1} step={0.01} value={py} onChange={(e) => setPy(Number(e.target.value))} className="w-full" />
              </label>
            </div>
          </div>
        )}
        <div className="mt-4 flex justify-end gap-3">
          <button type="button" onClick={onAnnulla} className="px-3 py-2 text-sm font-bold text-gray-600 hover:text-gray-900">Annulla</button>
          <button type="button" onClick={conferma} disabled={!img || !!errore} className="rounded-lg bg-night-800 px-4 py-2 text-sm font-bold text-paper hover:bg-night-700 disabled:opacity-40">
            Usa questo ritaglio
          </button>
        </div>
      </div>
    </div>
  );
}

export function SchedaImmagini({
  d, set, caricaFile,
}: PropsScheda & { caricaFile: (blob: Blob, nome: string) => Promise<string | null> }) {
  const inputFoto = useRef<HTMLInputElement | null>(null);
  const inputEpigrafe = useRef<HTMLInputElement | null>(null);
  const [daRitagliare, setDaRitagliare] = useState<File | null>(null);
  const [lavoro, setLavoro] = useState<'foto' | 'epigrafe' | null>(null);
  const [errore, setErrore] = useState('');

  const salvaFoto = async (blob: Blob) => {
    setDaRitagliare(null);
    setLavoro('foto');
    setErrore('');
    const url = await caricaFile(blob, 'foto.jpg');
    setLavoro(null);
    if (url) set('foto_url', url);
    else setErrore('Caricamento della foto non riuscito. Puoi salvare il manifesto anche senza foto.');
  };

  const salvaEpigrafe = async (file: File) => {
    setLavoro('epigrafe');
    setErrore('');
    try {
      const { blob } = await comprimiImmagine(file, 1600, 0.88);
      const url = await caricaFile(blob, 'epigrafe.jpg');
      if (url) set('immagine_manifesto_url', url);
      else setErrore("Caricamento dell'epigrafe non riuscito. Riprova più tardi.");
    } catch {
      setErrore("Impossibile elaborare l'immagine selezionata.");
    } finally {
      setLavoro(null);
    }
  };

  return (
    <div className="space-y-8">
      {errore && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">{errore}</p>}

      <section>
        <TitoloSezione>Fotografia del defunto</TitoloSezione>
        <div className="flex flex-wrap items-start gap-5">
          <div className="aspect-[5/6] w-[150px] shrink-0 overflow-hidden rounded-lg border-2 border-dashed border-bronze-300 bg-stone-50">
            {d.foto_url ? (
              <img src={d.foto_url} alt="Fotografia del defunto" className="h-full w-full object-cover" />
            ) : lavoro === 'foto' ? (
              <div className="grid h-full place-items-center"><Loader2 className="h-6 w-6 animate-spin text-bronze-500" /></div>
            ) : (
              <div className="grid h-full place-items-center p-3 text-center text-xs text-gray-500">
                <span><Camera className="mx-auto mb-1 h-6 w-6 text-bronze-400" />Nessuna foto</span>
              </div>
            )}
          </div>
          <div className="space-y-2 text-sm">
            <p className="max-w-sm text-xs leading-snug text-gray-600">
              La foto viene ritagliata in verticale (5:6) come la vedranno i cittadini nell&apos;intestazione del manifesto. Facoltativa.
            </p>
            <button type="button" onClick={() => inputFoto.current?.click()} className="flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-gray-800 hover:border-bronze-500">
              <Upload className="h-4 w-4" /> {d.foto_url ? 'Sostituisci e ritaglia' : 'Carica e ritaglia'}
            </button>
            {d.foto_url && (
              <button type="button" onClick={() => set('foto_url', '')} className="flex items-center gap-1.5 text-xs font-semibold text-red-700 hover:underline">
                <Trash2 className="h-3.5 w-3.5" /> Rimuovi foto
              </button>
            )}
            <input ref={inputFoto} type="file" accept="image/*" className="hidden" data-testid="input-foto-defunto" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) setDaRitagliare(f); }} />
          </div>
        </div>
      </section>

      <section>
        <TitoloSezione>Epigrafe originale</TitoloSezione>
        <div className="flex flex-wrap items-start gap-5">
          <div className="grid h-[180px] w-[130px] shrink-0 place-items-center overflow-hidden rounded-lg border-2 border-dashed border-bronze-300 bg-stone-50">
            {d.immagine_manifesto_url ? (
              <img src={d.immagine_manifesto_url} alt="Epigrafe caricata" className="h-full w-full object-contain" />
            ) : lavoro === 'epigrafe' ? (
              <Loader2 className="h-6 w-6 animate-spin text-bronze-500" />
            ) : (
              <span className="p-2 text-center text-xs text-gray-500">Nessuna epigrafe</span>
            )}
          </div>
          <div className="min-w-0 flex-1 space-y-3">
            <p className="max-w-md text-xs leading-snug text-gray-600">
              Conserva l&apos;immagine originale dell&apos;epigrafe per il confronto con i dati inseriti. Resta visibile solo a voi, a meno che accendiate l&apos;interruttore qui sotto.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" onClick={() => inputEpigrafe.current?.click()} className="flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-gray-800 hover:border-bronze-500">
                <Upload className="h-4 w-4" /> {d.immagine_manifesto_url ? 'Sostituisci epigrafe' : 'Carica epigrafe'}
              </button>
              {d.immagine_manifesto_url && (
                <button type="button" onClick={() => { set('immagine_manifesto_url', ''); set('mostra_epigrafe', false); }} className="flex items-center gap-1.5 text-xs font-semibold text-red-700 hover:underline">
                  <Trash2 className="h-3.5 w-3.5" /> Rimuovi
                </button>
              )}
            </div>
            <input ref={inputEpigrafe} type="file" accept="image/*" className="hidden" data-testid="input-epigrafe" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void salvaEpigrafe(f); }} />
            <Interruttore
              id="ed-mostra-epigrafe"
              acceso={d.mostra_epigrafe && !!d.immagine_manifesto_url}
              onCambia={(v) => set('mostra_epigrafe', v)}
              titolo="Mostra epigrafe sul sito pubblico"
              descrizione={d.immagine_manifesto_url ? "Se acceso, l'immagine compare nella pagina del manifesto." : "Si attiva dopo aver caricato l'immagine dell'epigrafe."}
              disabilitato={!d.immagine_manifesto_url}
            />
          </div>
        </div>
      </section>

      {daRitagliare && <RitagliaFoto file={daRitagliare} onAnnulla={() => setDaRitagliare(null)} onConferma={(b) => void salvaFoto(b)} />}
    </div>
  );
}
