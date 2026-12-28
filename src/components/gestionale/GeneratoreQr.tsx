import { useMemo, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Download, QrCode } from 'lucide-react';
import { Modal, ModalHeader } from '../../lib';
import { urlPubblico } from '../../data';
import { linkValido, nomeFileQr } from '../../lib/qr';

export interface ManifestoPerQr {
  id: string;
  nome_defunto: string;
}

type Sorgente = 'manifesto' | 'agenzia' | 'altro';

/**
 * Generatore di QR code tutto nel browser: manifesto pubblicato (con ?da=qr per
 * contare le aperture dal QR), pagina pubblica dell'agenzia o un link a scelta.
 * Scarica in SVG (vettoriale, per la tipografia) o PNG 1024 px.
 */
export function GeneratoreQr({
  aperto,
  onChiudi,
  manifesti,
  agenziaId,
  manifestoIniziale,
}: {
  aperto: boolean;
  onChiudi: () => void;
  manifesti: ManifestoPerQr[];
  agenziaId?: string;
  manifestoIniziale?: string;
}) {
  const [sorgente, setSorgente] = useState<Sorgente>(manifesti.length > 0 ? 'manifesto' : agenziaId ? 'agenzia' : 'altro');
  const [scelto, setScelto] = useState(manifestoIniziale ?? manifesti[0]?.id ?? '');
  const [altro, setAltro] = useState('');
  const qrRef = useRef<HTMLDivElement>(null);

  const { url, nome } = useMemo(() => {
    if (sorgente === 'manifesto') {
      const m = manifesti.find((x) => x.id === scelto);
      return m ? { url: `${urlPubblico()}/manifesto/${m.id}?da=qr`, nome: m.nome_defunto } : { url: null, nome: '' };
    }
    if (sorgente === 'agenzia') {
      return agenziaId ? { url: `${urlPubblico()}/agenzia/${agenziaId}`, nome: 'agenzia' } : { url: null, nome: '' };
    }
    return { url: linkValido(altro), nome: 'link' };
  }, [sorgente, scelto, altro, manifesti, agenziaId]);

  const svg = () => qrRef.current?.querySelector('svg')?.outerHTML ?? '';

  const scarica = (href: string, file: string) => {
    const a = document.createElement('a');
    a.href = href;
    a.download = file;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const scaricaSvg = () => {
    const s = svg();
    if (!s) return;
    const href = URL.createObjectURL(new Blob([s], { type: 'image/svg+xml' }));
    scarica(href, `${nomeFileQr(nome)}.svg`);
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  };

  const scaricaPng = async () => {
    const s = svg();
    if (!s) return;
    const img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(s)}`;
    try {
      await img.decode();
    } catch {
      window.alert('Non è stato possibile creare il PNG. Usa il formato SVG.');
      return;
    }
    const lato = 1024;
    const margine = 64;
    const canvas = document.createElement('canvas');
    canvas.width = lato;
    canvas.height = lato;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, lato, lato);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, margine, margine, lato - 2 * margine, lato - 2 * margine);
    canvas.toBlob((blob) => {
      if (!blob) return;
      const href = URL.createObjectURL(blob);
      scarica(href, `${nomeFileQr(nome)}.png`);
      setTimeout(() => URL.revokeObjectURL(href), 1000);
    }, 'image/png');
  };

  const schede: { id: Sorgente; testo: string; disabilitata: boolean }[] = [
    { id: 'manifesto', testo: 'Manifesto', disabilitata: manifesti.length === 0 },
    { id: 'agenzia', testo: 'Pagina agenzia', disabilitata: !agenziaId },
    { id: 'altro', testo: 'Altro link', disabilitata: false },
  ];

  return (
    <Modal open={aperto} onClose={onChiudi} labelledBy="titolo-qr">
      <ModalHeader id="titolo-qr" title="Generatore QR code" sub="Creato nel tuo browser: nessun dato viene inviato." onClose={onChiudi} />
      <div className="space-y-4 px-6 py-5">
        <div className="flex gap-1 angoli-annidati border border-line bg-paper p-1" role="tablist">
          {schede.map((s) => (
            <button
              key={s.id}
              role="tab"
              aria-selected={sorgente === s.id}
              disabled={s.disabilitata}
              onClick={() => setSorgente(s.id)}
              className={`min-h-[36px] flex-1 rounded-md px-2 text-[12.5px] font-semibold disabled:opacity-40 ${
                sorgente === s.id ? 'bg-night-800 text-paper' : 'text-ink-soft'
              }`}
            >
              {s.testo}
            </button>
          ))}
        </div>

        {sorgente === 'manifesto' && (
          <label className="block">
            <span className="mb-1 block text-[12px] font-semibold text-ink-soft">Manifesto pubblicato</span>
            <select
              value={scelto}
              onChange={(e) => setScelto(e.target.value)}
              className="min-h-[44px] w-full rounded-md border border-line bg-white px-3 text-[14px]"
            >
              {manifesti.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nome_defunto}
                </option>
              ))}
            </select>
            <span className="mt-1 block text-[11.5px] text-ink-faint">Le aperture da questo QR vengono contate come «dal QR».</span>
          </label>
        )}
        {sorgente === 'altro' && (
          <label className="block">
            <span className="mb-1 block text-[12px] font-semibold text-ink-soft">Link (https://…)</span>
            <input
              value={altro}
              onChange={(e) => setAltro(e.target.value)}
              placeholder="https://www.esempio.it"
              inputMode="url"
              className="min-h-[44px] w-full rounded-md border border-line bg-white px-3 text-[14px]"
            />
          </label>
        )}

        <div className="flex flex-col items-center gap-3 rounded-lg border border-line-soft bg-white p-5">
          {url ? (
            <>
              <div ref={qrRef} data-testid="qr-anteprima">
                <QRCodeSVG value={url} size={200} level="M" marginSize={1} bgColor="#ffffff" fgColor="#111827" />
              </div>
              <p className="max-w-full break-all text-center text-[11.5px] text-ink-faint">{url}</p>
            </>
          ) : (
            <div className="flex h-[200px] flex-col items-center justify-center text-[13px] text-ink-faint">
              <QrCode className="mb-2 h-8 w-8" /> Inserisci un link valido.
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => void scaricaPng()}
            disabled={!url}
            className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-md bg-night-800 px-4 text-[13.5px] font-semibold text-paper hover:bg-night-700 disabled:opacity-40"
          >
            <Download size={16} /> Scarica PNG
          </button>
          <button
            onClick={scaricaSvg}
            disabled={!url}
            className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-md border border-line px-4 text-[13.5px] font-semibold text-ink hover:border-bronze-500 disabled:opacity-40"
          >
            <Download size={16} /> Scarica SVG
          </button>
        </div>
      </div>
    </Modal>
  );
}
