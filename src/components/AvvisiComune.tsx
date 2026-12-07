import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BellOff, BellRing, Loader2, Share, SquarePlus } from 'lucide-react';
import { COMUNI, type Comune } from '../data';
import { Modal, ModalHeader, useToast } from '../lib';
import { attivaAvvisi, disattivaAvvisi, leggiAvvisi, type StatoAvvisi } from '../lib/avvisi';

/**
 * Blocco 10: pulsante "Avvisami" e finestra per scegliere i comuni.
 * `comuneIniziale`: comune proposto se gli avvisi non sono ancora attivi (es. su /bacheca/carpi).
 */
export function AvvisiComune({ comuneIniziale, variante = 'chiaro' }: { comuneIniziale?: Comune | null; variante?: 'chiaro' | 'scuro' }) {
  const toast = useToast();
  const [aperto, setAperto] = useState(false);
  const [stato, setStato] = useState<StatoAvvisi | null>(null);
  const [salvati, setSalvati] = useState<Comune[]>([]);
  const [scelti, setScelti] = useState<Comune[]>([]);
  const [lavoro, setLavoro] = useState(false);
  const [errore, setErrore] = useState('');

  const aggiorna = useCallback(async () => {
    const r = await leggiAvvisi().catch(() => ({ stato: 'non-supportato' as StatoAvvisi, comuni: [] as Comune[] }));
    setStato(r.stato);
    setSalvati(r.comuni);
    return r;
  }, []);

  useEffect(() => {
    void aggiorna();
  }, [aggiorna]);

  const apri = async () => {
    setErrore('');
    const r = await aggiorna();
    setScelti(r.comuni.length ? r.comuni : comuneIniziale ? [comuneIniziale] : []);
    setAperto(true);
  };

  const alterna = (c: Comune) => setScelti((s) => (s.includes(c) ? s.filter((x) => x !== c) : [...s, c]));

  const salva = async () => {
    setLavoro(true);
    setErrore('');
    const r = await attivaAvvisi(scelti);
    setLavoro(false);
    if (!r.ok) {
      setErrore(r.errore);
      void aggiorna();
      return;
    }
    setSalvati(r.comuni);
    setStato('attivo');
    setAperto(false);
    toast(`Avvisi attivi per ${r.comuni.join(', ')}.`);
  };

  const spegni = async () => {
    setLavoro(true);
    const ok = await disattivaAvvisi();
    setLavoro(false);
    setSalvati([]);
    setStato('spento');
    setAperto(false);
    toast(ok ? 'Avvisi disattivati.' : 'Avvisi disattivati su questo telefono.', 'info');
  };

  if (stato === null) return null;

  const attivo = stato === 'attivo';
  const classiPulsante =
    variante === 'scuro'
      ? 'border-night-600 text-paper hover:border-bronze-500 hover:text-bronze-300'
      : 'border-line bg-card text-ink-soft hover:border-bronze-500 hover:text-bronze-600';

  return (
    <>
      <button
        onClick={apri}
        className={`inline-flex min-h-[44px] items-center gap-2 rounded-md border px-4 py-2.5 text-[13.5px] font-semibold transition ${classiPulsante}`}
      >
        <BellRing size={15} className={attivo ? 'text-bronze-500' : ''} />
        {attivo ? `Avvisi attivi · ${salvati.join(', ')}` : 'Avvisami dei nuovi manifesti'}
      </button>

      <Modal open={aperto} onClose={() => setAperto(false)} labelledBy="avvisi-titolo">
        <ModalHeader
          id="avvisi-titolo"
          title="Avvisi per comune"
          sub="Una notifica sul telefono quando un'impresa pubblica un manifesto nei comuni che scegli."
          onClose={() => setAperto(false)}
        />
        <div className="space-y-5 px-6 py-5 text-[13.5px] leading-relaxed text-ink-soft">
          {stato === 'installa-ios' && (
            <div className="space-y-3">
              <p>
                Su iPhone e iPad le notifiche funzionano solo se Vicini è sulla <strong className="text-ink">schermata Home</strong>:
              </p>
              <ol className="list-decimal space-y-2 pl-5">
                <li>
                  Apri questa pagina con <strong className="text-ink">Safari</strong> e tocca{' '}
                  <Share size={14} className="inline align-[-2px]" aria-label="Condividi" /> Condividi.
                </li>
                <li>
                  Scegli <SquarePlus size={14} className="inline align-[-2px]" aria-hidden="true" />{' '}
                  <strong className="text-ink">Aggiungi alla schermata Home</strong>.
                </li>
                <li>Apri Vicini dall&apos;icona sulla Home e torna qui: potrai attivare gli avvisi.</li>
              </ol>
              <p className="text-[12px] text-ink-faint">Serve iOS 16.4 o successivo.</p>
            </div>
          )}

          {stato === 'non-supportato' && (
            <p>
              Questo browser non permette le notifiche. Prova con Chrome, Firefox, Edge o Safari aggiornati. Puoi sempre
              consultare i <Link to="/oggi" className="font-semibold text-bronze-700 underline" onClick={() => setAperto(false)}>funerali di oggi</Link>.
            </p>
          )}

          {stato === 'bloccato' && (
            <p>
              Le notifiche per questo sito sono bloccate. Per attivarle, consenti le notifiche di Vicini dalle impostazioni del
              browser o del telefono, poi riapri questa finestra.
            </p>
          )}

          {(stato === 'spento' || stato === 'attivo') && (
            <>
              <fieldset>
                <legend className="mb-2 text-[11px] font-bold uppercase tracking-[0.18em] text-bronze-700">Comuni</legend>
                <div className="grid grid-cols-2 gap-2">
                  {COMUNI.map((c) => (
                    <label
                      key={c}
                      className={`flex min-h-[44px] cursor-pointer items-center gap-2 rounded-md border px-3 py-2 font-semibold transition ${
                        scelti.includes(c) ? 'border-night-800 bg-night-800 text-paper' : 'border-line bg-paper text-ink-soft hover:border-bronze-500'
                      }`}
                    >
                      <input type="checkbox" className="h-4 w-4 accent-bronze-500" checked={scelti.includes(c)} onChange={() => alterna(c)} />
                      {c}
                    </label>
                  ))}
                </div>
              </fieldset>
              <p className="text-[12px] text-ink-faint">
                Non serve un account e non chiediamo nome, email o telefono: salviamo solo l&apos;indirizzo tecnico per le notifiche
                di questo browser e i comuni scelti. Ogni manifesto viene notificato una volta sola. Puoi disattivare quando vuoi.{' '}
                <Link to="/privacy#avvisi" className="underline" onClick={() => setAperto(false)}>Privacy</Link>
              </p>
              {errore && (
                <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-800">
                  {errore}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={salva}
                  disabled={lavoro || scelti.length === 0}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-md border border-night-700 bg-night-800 px-4 text-[13.5px] font-semibold text-paper transition hover:border-bronze-500 hover:text-bronze-300 disabled:opacity-50"
                >
                  {lavoro ? <Loader2 size={15} className="animate-spin" /> : <BellRing size={15} />}
                  {attivo ? 'Salva i comuni' : 'Attiva gli avvisi'}
                </button>
                {attivo && (
                  <button
                    onClick={spegni}
                    disabled={lavoro}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md border border-line bg-paper px-4 text-[13.5px] font-semibold text-ink-soft transition hover:border-red-400 hover:text-red-700 disabled:opacity-50"
                  >
                    <BellOff size={15} /> Disattiva
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </Modal>
    </>
  );
}
