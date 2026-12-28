import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { BookOpen, Heart, Loader2 } from 'lucide-react';
import { PageMast, useToast } from './lib';
import { supabase } from './lib/supabase';
import { ListaModerazione, type PensieroDaModerare } from './components/ModerazionePensieri';
import { apriLibro, pensieriDelLibro, type DatiLibro } from './lib/libroPensieri';

const MAX_RINGRAZIAMENTO = 800;

// Pagina privata per la famiglia: si apre con il link consegnato dall'agenzia,
// senza account. Il link vale solo per un manifesto.
export function Famiglia() {
  const { token } = useParams();
  const toast = useToast();
  const [items, setItems] = useState<PensieroDaModerare[] | null>(null);
  const [errore, setErrore] = useState(false);
  const [occupato, setOccupato] = useState<string | null>(null);
  const [solo, setSolo] = useState<'attesa' | 'tutti'>('attesa');
  const [dati, setDati] = useState<DatiLibro | null>(null);
  const [testo, setTesto] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [erroreTesto, setErroreTesto] = useState('');

  const caricaPensieri = useCallback(async () => {
    const { data, error } = await supabase.rpc('famiglia_pensieri', { p_token: token ?? '' });
    if (error) return false;
    setItems((data ?? []) as PensieroDaModerare[]);
    return true;
  }, [token]);

  const carica = useCallback(async () => {
    if (!(await caricaPensieri())) {
      setErrore(true);
      return;
    }
    // Dati del manifesto per ringraziamento e libro (Blocco 12): se mancano la moderazione funziona lo stesso.
    const r = await supabase.rpc('famiglia_manifesto', { p_token: token ?? '' });
    const riga = Array.isArray(r.data) ? (r.data[0] as DatiLibro | undefined) : undefined;
    if (!r.error && riga) {
      setDati(riga);
      setTesto(riga.ringraziamento ?? '');
    }
  }, [token, caricaPensieri]);

  const salvaRingraziamento = async (nuovo: string) => {
    setErroreTesto('');
    if (nuovo.trim().length > MAX_RINGRAZIAMENTO) {
      setErroreTesto(`Al massimo ${MAX_RINGRAZIAMENTO} caratteri.`);
      return;
    }
    setSalvando(true);
    const { data, error } = await supabase.rpc('famiglia_ringrazia', { p_token: token ?? '', p_testo: nuovo });
    setSalvando(false);
    if (error) {
      setErroreTesto(error.message?.includes('link') ? 'Il testo non può contenere link, indirizzi email o codice.' : 'Salvataggio non riuscito. Riprova.');
      return;
    }
    const salvato = (data as string | null) ?? '';
    setTesto(salvato);
    setDati((d) => (d ? { ...d, ringraziamento: salvato || null } : d));
    toast(salvato ? 'Ringraziamento pubblicato sul manifesto.' : 'Ringraziamento tolto dal manifesto.');
  };

  const scaricaLibro = () => {
    if (!items) return;
    const ok = apriLibro(dati ?? { nome_defunto: items[0]?.nome_defunto ?? '' }, items);
    if (!ok) toast('Il browser ha bloccato la finestra. Consenti i popup per questo sito e riprova.');
  };

  useEffect(() => {
    void carica();
  }, [carica]);

  const modera = async (id: string, azione: 'approva' | 'elimina') => {
    if (azione === 'elimina' && !window.confirm('Eliminare definitivamente questo pensiero?')) return;
    setOccupato(id);
    const { error } = await supabase.rpc('famiglia_modera', { p_token: token ?? '', p_pensiero: id, p_azione: azione });
    setOccupato(null);
    if (error) {
      toast('Operazione non riuscita. Riprova.');
      return;
    }
    toast(azione === 'approva' ? 'Pensiero pubblicato sul manifesto.' : 'Pensiero eliminato.');
    // Solo i pensieri: il ringraziamento che la famiglia sta scrivendo non si tocca.
    void caricaPensieri();
  };

  const nome = dati?.nome_defunto ?? items?.[0]?.nome_defunto;
  const approvati = items ? pensieriDelLibro(items).length : 0;
  const modificato = testo.trim() !== (dati?.ringraziamento ?? '').trim();
  const inAttesa = items?.filter((i) => !i.approvato).length ?? 0;
  const visibili = (items ?? []).filter((i) => solo === 'tutti' || !i.approvato);

  return (
    <div>
      <Helmet>
        <title>Pensieri per la famiglia · Vicini</title>
        <meta name="robots" content="noindex,nofollow" />
      </Helmet>
      <PageMast
        kicker="Area riservata alla famiglia"
        title={<>I pensieri <em className="italic text-bronze-300">ricevuti</em></>}
        sub="Un pensiero compare sul manifesto solo se lo approvi tu. Puoi eliminare quelli che non vuoi."
      />
      <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
        {errore ? (
          <p className="rounded-lg border border-line bg-card p-6 text-center text-[14px] text-ink-soft">
            Questo link non è valido o è stato sostituito. Chiedi all’agenzia di darti il link aggiornato.
          </p>
        ) : items === null ? (
          <div className="flex items-center gap-2 text-sm text-ink-soft">
            <Loader2 className="h-4 w-4 animate-spin" /> Un momento…
          </div>
        ) : (
          <>
            {nome && <p className="mb-1 text-[13px] text-ink-faint">In memoria di</p>}
            {nome && <h2 className="font-display text-3xl font-semibold text-ink">{nome}</h2>}
            <p className="mt-2 text-[13px] text-ink-soft">
              {inAttesa > 0 ? `${inAttesa} ${inAttesa === 1 ? 'pensiero in attesa' : 'pensieri in attesa'} di approvazione.` : 'Nessun pensiero in attesa.'}
            </p>
            <div className="my-4 flex gap-1 self-start angoli-annidati border border-line bg-card p-1 text-[12.5px] font-semibold sm:w-fit">
              {(['attesa', 'tutti'] as const).map((v) => (
                <button
                  key={v}
                  onClick={() => setSolo(v)}
                  className={`min-h-[36px] rounded px-3 py-1.5 ${solo === v ? 'bg-night-800 text-paper' : 'text-ink-soft'}`}
                >
                  {v === 'attesa' ? 'In attesa' : 'Tutti'}
                </button>
              ))}
            </div>
            <ListaModerazione
              items={visibili}
              occupato={occupato}
              onApprova={(id) => void modera(id, 'approva')}
              onElimina={(id) => void modera(id, 'elimina')}
            />

            {dati && (
              <section aria-labelledby="titolo-ringraziamento" className="mt-10 rounded-xl border border-line bg-card p-5">
                <h3 id="titolo-ringraziamento" className="flex items-center gap-2 font-display text-xl font-semibold text-ink">
                  <Heart className="h-5 w-5 text-bronze-600" /> Ringraziamento
                </h3>
                <p className="mt-1 text-[13px] text-ink-soft">
                  Compare sul manifesto con il titolo «La famiglia ringrazia». Puoi cambiarlo o toglierlo quando vuoi.
                </p>
                <label htmlFor="testo-ringraziamento" className="sr-only">Testo del ringraziamento</label>
                <textarea
                  id="testo-ringraziamento"
                  value={testo}
                  onChange={(e) => setTesto(e.target.value)}
                  rows={4}
                  maxLength={MAX_RINGRAZIAMENTO + 50}
                  placeholder="Es. La famiglia ringrazia di cuore quanti, con parole e presenza, hanno partecipato al suo dolore."
                  className="mt-3 w-full rounded-md border border-line bg-paper px-3 py-2 text-[15px] text-ink focus:border-bronze-500 focus:outline-none"
                />
                <div className="mt-1 flex items-center justify-between text-[12px] text-ink-faint">
                  <span role={erroreTesto ? 'alert' : undefined} className={erroreTesto ? 'font-semibold text-red-700' : ''}>
                    {erroreTesto || 'Niente link, email o numeri di telefono.'}
                  </span>
                  <span className={testo.trim().length > MAX_RINGRAZIAMENTO ? 'font-semibold text-red-700' : ''}>
                    {testo.trim().length}/{MAX_RINGRAZIAMENTO}
                  </span>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    onClick={() => void salvaRingraziamento(testo)}
                    disabled={salvando || !modificato || testo.trim().length < 2}
                    className="min-h-[44px] rounded-md bg-night-800 px-4 py-2 text-[14px] font-semibold text-paper disabled:opacity-50"
                  >
                    {salvando ? 'Salvataggio…' : dati.ringraziamento ? 'Aggiorna il ringraziamento' : 'Pubblica il ringraziamento'}
                  </button>
                  {dati.ringraziamento && (
                    <button
                      onClick={() => {
                        if (window.confirm('Togliere il ringraziamento dal manifesto?')) void salvaRingraziamento('');
                      }}
                      disabled={salvando}
                      className="min-h-[44px] rounded-md border border-line px-4 py-2 text-[14px] font-semibold text-ink-soft"
                    >
                      Togli dal manifesto
                    </button>
                  )}
                </div>
              </section>
            )}

            <section aria-labelledby="titolo-libro" className="mt-6 rounded-xl border border-line bg-card p-5">
              <h3 id="titolo-libro" className="flex items-center gap-2 font-display text-xl font-semibold text-ink">
                <BookOpen className="h-5 w-5 text-bronze-600" /> Libro dei pensieri
              </h3>
              <p className="mt-1 text-[13px] text-ink-soft">
                Tutti i pensieri approvati in una pagina da stampare o da salvare in PDF (nella finestra di stampa scegli «Salva come PDF»).
              </p>
              <button
                onClick={scaricaLibro}
                disabled={approvati === 0}
                className="mt-3 min-h-[44px] rounded-md border border-bronze-500 px-4 py-2 text-[14px] font-semibold text-bronze-700 disabled:opacity-50"
              >
                {approvati === 0 ? 'Nessun pensiero approvato' : `Apri il libro (${approvati} ${approvati === 1 ? 'pensiero' : 'pensieri'})`}
              </button>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
