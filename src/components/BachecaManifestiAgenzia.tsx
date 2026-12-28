import { useState, useEffect, useMemo, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { supabase, Manifesto, isSupabaseConfigured } from '../lib/supabase';
import { AlertCircle, ChevronDown, Church, ExternalLink, Loader2, MoreHorizontal, Pencil, Plus, QrCode, Search, Trash2, Undo2, X } from 'lucide-react';
import { IconaScansione } from './icone';
import { useToast } from '../lib';
import { contaPerStato, filtraManifesti, statoRiga, type OrdineElenco, type StatoElenco } from '../lib/cruscottoAgenzia';
import { dataInLettere } from '../lib/dataFunerale';
import { manifestiCambiati } from '../lib/manifesti';
import { STATO_MANIFESTO, TitoloPagina } from './gestionale/ui';
import { useConferma } from './gestionale/Conferma';
import { KitFamiglia } from './KitFamiglia';
import { DialogoPubblicazione } from './editor/DialogoPubblicazione';
import { FormManifesto } from './editor/EditorManifesto';
import { useSfumaBordi } from '../lib/sfumaBordi';

// Il modulo del manifesto (Fase 2) vive in ./editor; si riesporta da qui perché
// pannello admin e dashboard agenzia lo importano da questo file.
export { FormManifesto, DialogoPubblicazione };

interface Props {
  agenziaId: string;
}

export interface OpzioneAgenzia {
  id: string;
  nome: string;
}

interface StatisticheManifesto {
  manifesto_id: string;
  aperture: number;
  dal_qr: number;
  da_avviso: number;
  pensieri: number;
  omaggi: number;
  avvisati: number | null;
}

/** Numeri di un manifesto: solo conteggi, nessuna persona. */
function RigaStatistiche({ s, pubblicato }: { s?: StatisticheManifesto; pubblicato: boolean }) {
  if (!s) return null;
  if (!pubblicato && !s.aperture) return null;
  const voci = [
    `${s.aperture} ${s.aperture === 1 ? 'apertura' : 'aperture'}`,
    s.dal_qr ? `${s.dal_qr} dal QR` : '',
    s.da_avviso ? `${s.da_avviso} da notifica` : '',
    `${s.pensieri} ${s.pensieri === 1 ? 'pensiero' : 'pensieri'}`,
    s.omaggi ? `${s.omaggi} ${s.omaggi === 1 ? 'omaggio' : 'omaggi'}` : '',
    s.avvisati ? `avvisate ${s.avvisati} persone` : '',
  ].filter(Boolean);
  return (
    <p className="mt-3 rounded-lg bg-paper-deep px-3 py-2 text-[13px] text-ink-soft" data-testid="statistiche-manifesto">
      <span className="font-semibold text-ink">Visite:</span> {voci.join(' · ')}
    </p>
  );
}

/** Guida per l'agenzia che non ha ancora nessun manifesto. */
function PrimiPassi({ onCrea }: { onCrea: () => void }) {
  const passi = [
    ['Completa il profilo', 'Nella scheda Profilo: telefono H24, indirizzo e foto della sede. Compaiono nella scheda pubblica dell\'agenzia.'],
    ['Crea il manifesto da una foto', 'Fotografa il manifesto di carta: il sito legge i dati e li propone, tu controlli e correggi. Resta bozza finché non lo pubblichi.'],
    ['Pubblica e invia il kit alla famiglia', 'Con un tocco la famiglia riceve il link su WhatsApp. Chi ha attivato gli avvisi nel comune riceve la notifica.'],
    ['Metti il QR sul manifesto di carta', 'Scarica il QR dal kit: chi lo inquadra lascia un pensiero senza cercare niente. Qui vedrai quante persone lo usano.'],
  ];
  return (
    <div className="rounded-xl border border-line bg-card p-6 sm:p-8" data-testid="primi-passi">
      <h3 className="font-display text-xl font-semibold text-gray-900">Il primo manifesto in 10 minuti</h3>
      <p className="mt-1 text-sm text-gray-600">Nessun manifesto creato. Quattro passi, nell'ordine:</p>
      <ol className="mt-4 space-y-3">
        {passi.map(([titolo, testo], i) => (
          <li key={titolo} className="flex gap-3">
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-bronze-100 text-sm font-bold text-bronze-700">{i + 1}</span>
            <span className="text-sm text-gray-600">
              <strong className="block text-gray-900">{titolo}</strong>
              {testo}
            </span>
          </li>
        ))}
      </ol>
      <button onClick={onCrea} className="mt-6 px-6 py-3 bg-bronze-600 text-white rounded-lg font-medium hover:bg-bronze-700">
        Crea il primo manifesto
      </button>
    </div>
  );
}


/** Menu «⋯» con le azioni meno frequenti (ritira, togli dal link, elimina): si chiude cliccando fuori o con Esc. */
function MenuAltreAzioni({ nome, children }: { nome: string; children: (chiudi: () => void) => React.ReactNode }) {
  const [aperto, setAperto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!aperto) return;
    const fuori = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setAperto(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setAperto(false);
    document.addEventListener('mousedown', fuori);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', fuori);
      document.removeEventListener('keydown', esc);
    };
  }, [aperto]);
  return (
    <div ref={ref} className="relative ml-auto">
      <button
        onClick={() => setAperto((v) => !v)}
        aria-expanded={aperto}
        aria-label={`Altre azioni per ${nome}`}
        title="Altre azioni"
        className="grid h-10 w-10 place-items-center rounded-md text-ink-soft hover:bg-paper-deep"
      >
        <MoreHorizontal size={20} />
      </button>
      {aperto && (
        <div className="absolute bottom-12 right-0 z-30 w-56 overflow-hidden rounded-xl border border-line bg-card py-1 shadow-xl sm:bottom-auto sm:top-12">
          {children(() => setAperto(false))}
        </div>
      )}
    </div>
  );
}

/** «Persona di Prova» → «PD». */
const iniziali = (nome: string) =>
  nome.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p.charAt(0).toUpperCase()).join('');

/** «2026-12-09» → «Mercoledì 9 dic». */
const dataBreve = (iso: string) => {
  const [giorno, numero, mese] = dataInLettere(iso).split(' ');
  return giorno ? `${giorno} ${numero} ${mese.slice(0, 3)}` : '';
};

const voceMenu = 'flex min-h-[44px] w-full items-center gap-2.5 px-4 text-left text-[13.5px] text-ink hover:bg-paper-deep';

const SCHEDE_STATO: { id: StatoElenco; testo: string }[] = [
  { id: 'tutti', testo: 'Tutti' },
  { id: 'bozza', testo: 'Bozze' },
  { id: 'pubblicato', testo: 'Pubblicati' },
  { id: 'archiviato', testo: 'Archiviati' },
];

const leggiStato = (v: string | null): StatoElenco =>
  v === 'bozza' || v === 'pubblicato' || v === 'archiviato' ? v : 'tutti';

/**
 * Elenco dei manifesti dell'agenzia (Blocco 18): schede per stato con i conteggi, ricerca per nome
 * o comune, ordinamento, azioni con conferma nella pagina. Lo stato scelto resta nell'indirizzo (?stato=bozza).
 */
export function BachecaManifestiAgenzia({ agenziaId }: Props) {
  const sfumaStati = useSfumaBordi();
  const toast = useToast();
  const [chiedi, finestraConferma] = useConferma();
  const [parametri, setParametri] = useSearchParams();
  const stato = leggiStato(parametri.get('stato'));
  const [testo, setTesto] = useState('');
  const [ordine, setOrdine] = useState<OrdineElenco>('recenti');
  const [manifesti, setManifesti] = useState<Manifesto[]>([]);
  const [caricamento, setCaricamento] = useState(true);
  const [errore, setErrore] = useState<string | null>(null);
  const [form, setForm] = useState<{ manifesto: Manifesto | null; ocr: boolean } | null>(null);
  const [daPubblicare, setDaPubblicare] = useState<Manifesto | null>(null);
  const [statistiche, setStatistiche] = useState<Record<string, StatisticheManifesto>>({});
  const [kitAperto, setKitAperto] = useState<string | null>(null);

  useEffect(() => {
    void caricaManifesti();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agenziaId]);

  const caricaManifesti = async () => {
    setErrore(null);
    if (!isSupabaseConfigured()) {
      setCaricamento(false);
      return;
    }
    try {
      const { data, error } = await supabase
        .from('manifesti')
        .select('*')
        .eq('agenzia_id', agenziaId)
        .order('created_at', { ascending: false });
      if (error) throw error;
      setManifesti(data || []);
      // Numeri di aperture: se la funzione non c'è ancora (SQL non applicato) la lista funziona lo stesso.
      const { data: righe } = await supabase.rpc('agenzia_statistiche_manifesti');
      if (Array.isArray(righe)) {
        setStatistiche(Object.fromEntries((righe as StatisticheManifesto[]).map((r) => [r.manifesto_id, r])));
      }
    } catch (err) {
      console.error('Errore caricamento bacheca:', err);
      setErrore('Impossibile caricare i manifesti. Riprova più tardi.');
    } finally {
      setCaricamento(false);
    }
  };

  const conteggi = useMemo(() => contaPerStato(manifesti), [manifesti]);
  const visibili = useMemo(() => filtraManifesti(manifesti, stato, testo, ordine), [manifesti, stato, testo, ordine]);

  const cambiaStato = (s: StatoElenco) => {
    const p = new URLSearchParams(parametri);
    if (s === 'tutti') p.delete('stato');
    else p.set('stato', s);
    setParametri(p, { replace: true });
  };

  const aggiorna = (id: string, campi: Partial<Manifesto>) =>
    setManifesti((prev) => prev.map((m) => (m.id === id ? { ...m, ...campi } : m)));

  // Si elimina solo ciò che non è pubblico: un manifesto pubblicato va prima ritirato.
  const handleElimina = async (m: Manifesto) => {
    const ok = await chiedi({
      titolo: 'Eliminare il manifesto?',
      testo: <>Il manifesto di <strong>{m.nome_defunto}</strong> verrà cancellato insieme ai suoi dati. L’operazione non si può annullare.</>,
      conferma: 'Elimina',
      pericolosa: true,
    });
    if (!ok) return;
    const { error } = await supabase.from('manifesti').delete().eq('id', m.id);
    if (error) {
      toast('Eliminazione non riuscita. Riprova tra poco.');
      return;
    }
    setManifesti((prev) => prev.filter((x) => x.id !== m.id));
    toast(`Manifesto di ${m.nome_defunto} eliminato.`);
  };

  // Pubblicazione: solo da azione esplicita + finestra di conferma (DialogoPubblicazione).
  const handlePubblicato = (aggiornato: Manifesto) => {
    setManifesti((prev) => prev.map((m) => (m.id === aggiornato.id ? aggiornato : m)));
    setDaPubblicare(null);
  };

  const handleRitira = async (m: Manifesto) => {
    const ok = await chiedi({
      titolo: 'Ritirare il manifesto?',
      testo: <>Il manifesto di <strong>{m.nome_defunto}</strong> torna in bozza e non sarà più visibile al pubblico.</>,
      conferma: 'Ritira',
    });
    if (!ok) return;
    const { error } = await supabase.from('manifesti').update({ pubblicato: false }).eq('id', m.id);
    if (error) {
      toast('Ritiro non riuscito. Riprova tra poco.');
      return;
    }
    aggiorna(m.id, { pubblicato: false });
    manifestiCambiati();
    toast(`Manifesto di ${m.nome_defunto} ritirato: ora è una bozza.`);
  };

  // Archiviato: il link resta leggibile per 12 mesi dal funerale. Su richiesta della famiglia
  // l'agenzia lo toglie anche dal link (archiviato_il torna vuoto: diventa una bozza invisibile).
  const handleTogliDalLink = async (m: Manifesto) => {
    const ok = await chiedi({
      titolo: 'Togliere anche dal link?',
      testo: <>Chi apre il link del manifesto di <strong>{m.nome_defunto}</strong> vedrà «Manifesto non più disponibile».</>,
      conferma: 'Togli dal link',
    });
    if (!ok) return;
    const { error } = await supabase.from('manifesti').update({ archiviato_il: null }).eq('id', m.id);
    if (error) {
      toast('Operazione non riuscita. Riprova tra poco.');
      return;
    }
    aggiorna(m.id, { archiviato_il: null });
    toast('Manifesto tolto dal link pubblico.');
  };

  if (caricamento) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-bronze-500" aria-label="Caricamento" />
      </div>
    );
  }

  if (errore) {
    return (
      <div className="mx-auto max-w-md rounded-xl border border-red-200 bg-red-50 p-6" role="alert">
        <div className="mb-3 flex items-center gap-3">
          <AlertCircle className="h-6 w-6 text-red-600" />
          <h2 className="text-lg font-semibold text-red-900">Errore</h2>
        </div>
        <p className="mb-4 text-red-700">{errore}</p>
        <button onClick={() => void caricaManifesti()} className="min-h-[44px] rounded-lg bg-red-600 px-4 text-white hover:bg-red-700">
          Riprova
        </button>
      </div>
    );
  }

  return (
    <div>
      <TitoloPagina
        kicker="Manifesti"
        titolo="Manifesti"
        sottotitolo="Gestione e pubblicazione dei manifesti"
        azioni={
          <div className="grid w-full grid-cols-2 gap-3 sm:flex sm:w-auto">
            <button
              onClick={() => setForm({ manifesto: null, ocr: false })}
              className="flex min-h-[48px] items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-night-800 px-2 text-[15px] font-medium text-white hover:bg-night-700 sm:px-4"
            >
              <Plus size={18} /> Nuovo manifesto
            </button>
            <button
              onClick={() => setForm({ manifesto: null, ocr: true })}
              className="flex min-h-[48px] items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-bronze-500 bg-white px-2 text-[15px] font-medium text-ink hover:bg-bronze-200/30 sm:px-4"
            >
              <IconaScansione size={18} className="text-bronze-600" /> Da epigrafe
            </button>
          </div>
        }
      />

      {manifesti.length === 0 ? (
        <PrimiPassi onCrea={() => setForm({ manifesto: null, ocr: false })} />
      ) : (
        <>
          <div className="mb-5 flex flex-col gap-4 lg:flex-row lg:items-center">
            <div ref={sfumaStati} className="sfuma-bordi nice-scroll -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
            <div role="tablist" aria-label="Stato dei manifesti" className="inline-flex gap-1 whitespace-nowrap rounded-full border border-line bg-white p-1">
              {SCHEDE_STATO.map((s) => (
                <button
                  key={s.id}
                  role="tab"
                  aria-selected={stato === s.id}
                  onClick={() => cambiaStato(s.id)}
                  className={`flex min-h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[15px] ${
                    stato === s.id ? 'bg-night-800 text-white' : 'text-ink hover:text-night-700'
                  }`}
                >
                  {s.testo}
                  <span className={stato === s.id ? 'text-white/60' : 'text-ink-faint'}>{conteggi[s.id]}</span>
                </button>
              ))}
            </div>
            </div>
            <div className="flex flex-1 gap-2.5">
              <label className="relative min-w-0 flex-1">
                <span className="sr-only">Cerca nome o comune</span>
                <Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint" />
                <input
                  type="search"
                  value={testo}
                  onChange={(e) => setTesto(e.target.value)}
                  placeholder="Cerca nome o comune"
                  className="min-h-[46px] w-full rounded-lg border border-line bg-white pl-10 pr-2 text-[15px] text-ink placeholder:text-ink-faint"
                />
              </label>
              <label className="flex shrink-0 items-center gap-2 text-[12.5px] text-ink-soft">
                <span className="sr-only lg:not-sr-only">Ordina</span>
                <select
                  value={ordine}
                  onChange={(e) => setOrdine(e.target.value as OrdineElenco)}
                  aria-label="Ordina per"
                  className="min-h-[46px] w-[122px] rounded-lg border border-line bg-white px-2.5 text-[15px] text-ink sm:w-auto"
                >
                  <option value="recenti">Più recenti</option>
                  <option value="funerale">Funerale più vicino</option>
                  <option value="nome">Nome (A-Z)</option>
                </select>
              </label>
            </div>
          </div>

          <p className="sr-only" aria-live="polite" data-testid="conteggio-manifesti">
            {visibili.length === 1 ? '1 manifesto' : `${visibili.length} manifesti`}
            {testo.trim() ? ` per «${testo.trim()}»` : ''}
          </p>

          {visibili.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line bg-card p-8 text-center" data-testid="nessun-risultato">
              <p className="text-[14px] text-ink-soft">Nessun manifesto corrisponde ai filtri scelti.</p>
              <button
                onClick={() => {
                  setTesto('');
                  cambiaStato('tutti');
                }}
                className="mt-3 inline-flex min-h-[44px] items-center gap-2 rounded-md border border-line px-4 text-[13px] font-semibold text-ink hover:border-bronze-500"
              >
                <X size={14} /> Azzera i filtri
              </button>
            </div>
          ) : (
            <ul className="grid gap-3">
              {visibili.map((m) => {
                const st = statoRiga(m);
                const badge = STATO_MANIFESTO[st];
                const pubblico = st !== 'bozza';
                return (
                  <li key={m.id} className="rounded-xl border border-line-soft bg-white p-5 shadow-[0_1px_2px_rgba(16,29,51,0.04)]" data-testid="riga-manifesto">
                    <div className="flex items-start justify-between gap-3">
                      {m.foto_url ? (
                        <img src={m.foto_url} alt="" loading="lazy" className="h-14 w-14 shrink-0 rounded-full border border-line-soft object-cover" />
                      ) : (
                        <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-[#efe1e1] text-[20px] font-semibold text-[#7d3b4c]" aria-hidden="true">
                          {iniziali(m.nome_defunto)}
                        </span>
                      )}
                      <div className="flex flex-wrap justify-end gap-1.5">
                        {m.tipo_avviso && m.tipo_avviso !== 'Annuncio' && (
                          <span className="rounded-full bg-bronze-200/60 px-2.5 py-1 text-[12px] font-semibold text-bronze-700">{m.tipo_avviso}</span>
                        )}
                        <span className={`rounded-full px-2.5 py-1 text-[12px] font-semibold ${badge.classe}`}>{badge.testo}</span>
                      </div>
                    </div>
                    <h3 className="mt-3 break-words font-display text-[24px] font-semibold leading-tight text-ink">{m.nome_defunto}</h3>
                    <p className="mt-1 text-[15px] text-ink-soft">
                      {[m.anni ? `${m.anni} anni` : '', m.comune, m.rito ? `Rito ${m.rito.toLowerCase()}` : ''].filter(Boolean).join(' · ')}
                    </p>
                    <div className="mt-3 border-t border-line-soft pt-3">
                      <p className="flex items-start gap-2 text-[15px] text-ink">
                        <Church size={17} aria-hidden className="mt-0.5 shrink-0 text-ink-soft" />
                        <span>
                          Funerale:{' '}
                          {m.funerale_data
                            ? `${dataBreve(m.funerale_data)}${m.funerale_ora ? ` · ore ${m.funerale_ora}` : ''}`
                            : m.funerale_giorno
                              ? `${m.funerale_giorno}${m.funerale_ora ? ` · ore ${m.funerale_ora}` : ''}`
                              : 'non programmato'}
                          {m.funerale_luogo && <span className="block text-[13px] text-ink-soft">{m.funerale_luogo}</span>}
                        </span>
                      </p>
                      {st === 'archiviato' && m.archiviato_il && (
                        <p className="mt-2 text-[12px] text-ink-faint">
                          Archiviato il {new Date(m.archiviato_il).toLocaleDateString('it-IT')}: il link resta attivo per 12 mesi dal funerale.
                        </p>
                      )}
                    </div>

                    <div className="mt-4 flex flex-wrap items-center gap-2.5">
                      {st === 'bozza' && (
                        <button onClick={() => setDaPubblicare(m)} className="min-h-[40px] rounded-md bg-night-800 px-3.5 text-[14px] font-medium text-white hover:bg-night-700">
                          Pubblica manifesto
                        </button>
                      )}
                      <button
                        onClick={() => setForm({ manifesto: m, ocr: false })}
                        aria-label={`Modifica ${m.nome_defunto}`}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-line bg-white px-3.5 text-[14px] font-medium text-ink hover:border-bronze-500"
                      >
                        <Pencil size={14} aria-hidden /> Modifica
                      </button>
                      {pubblico && (
                      <button
                        onClick={() => setKitAperto((id) => (id === m.id ? null : m.id))}
                        aria-expanded={kitAperto === m.id}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-bronze-600 px-3.5 text-[14px] font-medium text-white hover:bg-bronze-700"
                      >
                        <QrCode size={15} aria-hidden /> Link e QR
                      </button>
                      )}
                      <MenuAltreAzioni nome={m.nome_defunto}>
                        {(chiudi) => (
                          <>
                            {pubblico && (
                              <a href={`/manifesto/${m.id}`} target="_blank" rel="noopener" onClick={chiudi} className={voceMenu}>
                                <ExternalLink size={15} aria-hidden /> Vista pubblica
                              </a>
                            )}
                            {st === 'pubblicato' && (
                              <button onClick={() => { chiudi(); void handleRitira(m); }} className={voceMenu}>
                                <Undo2 size={15} aria-hidden /> Ritira
                              </button>
                            )}
                            {st === 'archiviato' && (
                              <button onClick={() => { chiudi(); void handleTogliDalLink(m); }} className={voceMenu}>
                                <X size={15} aria-hidden /> Togli dal link
                              </button>
                            )}
                            {st !== 'pubblicato' && (
                              <button
                                onClick={() => { chiudi(); void handleElimina(m); }}
                                aria-label={`Elimina ${m.nome_defunto}`}
                                className={`${voceMenu} border-t border-line-soft text-red-700 hover:bg-red-50`}
                              >
                                <Trash2 size={15} aria-hidden /> Elimina
                              </button>
                            )}
                            {st === 'pubblicato' && (
                              <p className="border-t border-line-soft px-4 py-2 text-[11.5px] text-ink-faint">Per eliminarlo, prima ritiralo.</p>
                            )}
                          </>
                        )}
                      </MenuAltreAzioni>
                    </div>

                    <RigaStatistiche s={statistiche[m.id]} pubblicato={!!m.pubblicato} />
                    {kitAperto === m.id && <KitFamiglia manifestoId={m.id} nomeDefunto={m.nome_defunto} pubblicato={m.pubblicato} soloPannello />}
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

      {daPubblicare && <DialogoPubblicazione manifesto={daPubblicare} onPubblicato={handlePubblicato} onAnnulla={() => setDaPubblicare(null)} />}

      {form && (
        <FormManifesto
          agenziaId={agenziaId}
          manifesto={form.manifesto}
          avviaScansione={form.ocr}
          onSalvato={() => {
            setForm(null);
            void caricaManifesti();
          }}
          onAnnullato={() => setForm(null)}
        />
      )}
      {finestraConferma}
    </div>
  );
}
