import { useState } from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';
import { supabase, type Manifesto } from '../../lib/supabase';
import { segnalaPubblicazione } from '../../lib/avvisi';
import { manifestiCambiati } from '../../lib/manifesti';
import { aggiungiGiorni, cerimoniaSvolta, oggiRoma } from '../../lib/dataFunerale';
import { campiMancanti } from '../../lib/ocrManifesto';

/** Finestra di conferma: unico punto da cui un manifesto passa da bozza a pubblicato. */
export function DialogoPubblicazione({
  manifesto,
  onPubblicato,
  onAnnulla,
}: {
  manifesto: Manifesto;
  onPubblicato: (m: Manifesto) => void;
  onAnnulla: () => void;
}) {
  const [confermato, setConfermato] = useState(false);
  const [invio, setInvio] = useState(false);
  const [errore, setErrore] = useState('');
  const mancanti = campiMancanti(manifesto as unknown as Record<string, unknown>);
  const oggi = oggiRoma();
  const svolta = cerimoniaSvolta(manifesto.funerale_data, oggi);
  const fuoriBacheca = svolta && !!manifesto.funerale_data && manifesto.funerale_data < aggiungiGiorni(oggi, -1);

  const righe: [string, string | null | undefined][] = [
    ['Nome', manifesto.nome_defunto],
    ['Comune · Rito', [manifesto.comune, manifesto.rito].filter(Boolean).join(' · ')],
    ['Data di morte', manifesto.data_morte],
    ['Cerimonia', [manifesto.funerale_giorno, manifesto.funerale_ora && `ore ${manifesto.funerale_ora}`].filter(Boolean).join(' — ')],
    ['Luogo cerimonia', manifesto.funerale_luogo],
    ['Camera ardente', [manifesto.camera_ardente_luogo, manifesto.camera_ardente_orari].filter(Boolean).join(' · ')],
    ['Commiato', [manifesto.commiato_tipo, manifesto.commiato_cimitero].filter(Boolean).join(' · ')],
  ];

  const pubblica = async () => {
    setInvio(true);
    setErrore('');
    const { data, error } = await supabase
      .from('manifesti')
      .update({ pubblicato: true })
      .eq('id', manifesto.id)
      .select('*')
      .single();
    setInvio(false);
    if (error || !data) {
      setErrore(error?.message || 'Pubblicazione non riuscita.');
      return;
    }
    // Avvisi a chi segue il comune (Blocco 10): non blocca e non mostra errori all'agenzia.
    segnalaPubblicazione();
    manifestiCambiati();
    onPubblicato(data as Manifesto);
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-labelledby="pubblica-titolo">
      <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl">
        <div className="border-b border-gray-200 px-6 py-4">
          <h3 id="pubblica-titolo" className="text-xl font-bold text-gray-900">Pubblica manifesto</h3>
          <p className="text-sm text-gray-500">Dopo la pubblicazione il manifesto è visibile a tutti sulla bacheca.</p>
        </div>
        <div className="space-y-4 px-6 py-5">
          <dl className="divide-y divide-gray-100 rounded-lg border border-gray-200 text-sm">
            {righe.map(([etichetta, valore]) => (
              <div key={etichetta} className="flex gap-3 px-3 py-2">
                <dt className="w-32 shrink-0 text-gray-500">{etichetta}</dt>
                <dd className={valore ? 'font-medium text-gray-900' : 'italic text-amber-700'}>{valore || 'non compilato'}</dd>
              </div>
            ))}
          </dl>

          {mancanti.length > 0 ? (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Non si può pubblicare: mancano <strong>{mancanti.join(', ')}</strong>. Apri la bozza con «Modifica» e compila i campi.
              </span>
            </div>
          ) : (
            <label className="flex cursor-pointer items-start gap-2 text-sm text-gray-800">
              <input type="checkbox" checked={confermato} onChange={(e) => setConfermato(e.target.checked)} className="mt-1" />
              <span>Ho confrontato tutti i dati con il manifesto originale e sono corretti.</span>
            </label>
          )}
          {svolta && mancanti.length === 0 && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" role="alert">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                <strong>La data della cerimonia è già passata.</strong> Controlla che sia giusta: il manifesto mostrerà
                «Cerimonia già svolta»
                {fuoriBacheca ? ' e non comparirà in bacheca, sarà raggiungibile solo dal link.' : '.'}
              </span>
            </div>
          )}
          {errore && <p className="text-sm font-medium text-red-700">{errore}</p>}
        </div>
        <div className="flex justify-end gap-3 border-t border-gray-200 bg-stone-50 px-6 py-4">
          <button type="button" onClick={onAnnulla} className="px-4 py-2 text-sm font-bold text-gray-600 hover:text-gray-900">
            Annulla
          </button>
          <button
            type="button"
            onClick={() => void pubblica()}
            disabled={mancanti.length > 0 || !confermato || invio}
            className="flex items-center gap-2 rounded-lg bg-night-800 px-5 py-2 text-sm font-bold text-paper hover:bg-night-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {invio && <Loader2 className="h-4 w-4 animate-spin" />} Pubblica manifesto
          </button>
        </div>
      </div>
    </div>
  );
}

