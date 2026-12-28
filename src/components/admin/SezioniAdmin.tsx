import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle, Ban, Building2, Check, CircleCheck, Clock, ExternalLink, HeartHandshake, Loader2, RefreshCw, RotateCcw,
  ScrollText, Search, ShieldAlert, Trash2, X, Inbox, UserPlus,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useToast } from '../../lib';
import { manifestiCambiati } from '../../lib/manifesti';
import { Kpi, STATO_MANIFESTO, TitoloPagina, dataOra, statoManifesto } from '../gestionale/ui';
import { MODULI, STATO_RICHIESTA, URGENZA, leggiModuli, type ChiaveModulo, type Moduli, type Richiesta } from '../agenzia/ServiziAgenzia';
import { ErroriSito } from '../AdminDashboard';
import { useSfumaBordi } from '../../lib/sfumaBordi';

/** Chiede una nota interna obbligatoria. null = annullato. */
function chiediNota(domanda: string): string | null {
  const v = window.prompt(`${domanda}\n\nNota interna (obbligatoria, resta nel registro):`);
  if (v === null) return null;
  if (!v.trim()) {
    window.alert('Serve una nota con il motivo.');
    return null;
  }
  return v.trim().slice(0, 1000);
}

function messaggioErrore(e: { message?: string } | null): string {
  const m = e?.message ?? '';
  // Messaggi in italiano scritti dalle funzioni del database: si mostrano così come sono.
  return /[àèéìòù]|Scrivi|Si può|Nessuna|non trovat|Account|Azione/.test(m) ? m : 'Operazione non riuscita. Riprova.';
}

function Pulsante({ onClick, children, tono = 'neutro', disabled }: { onClick: () => void; children: React.ReactNode; tono?: 'neutro' | 'ok' | 'pericolo'; disabled?: boolean }) {
  const classi = {
    neutro: 'border border-line text-ink hover:border-bronze-500',
    ok: 'bg-emerald-700 text-white hover:bg-emerald-800',
    pericolo: 'border border-red-300 text-red-700 hover:bg-red-50',
  }[tono];
  return (
    <button onClick={onClick} disabled={disabled} className={`flex min-h-[36px] items-center gap-1.5 rounded-md px-3 text-[12.5px] font-semibold disabled:opacity-50 ${classi}`}>
      {children}
    </button>
  );
}

/* ============================== PANORAMICA ============================== */

interface Panoramica {
  agenzie_attive: number;
  agenzie_in_attesa: number;
  agenzie_sospese: number;
  agenzie_rifiutate: number;
  manifesti_oggi: number;
  manifesti_30g: number;
  manifesti_online: number;
  cordogli_totali: number;
  cordogli_in_attesa: number;
  errori_24h: number;
  errori_7g: number;
  richieste_aperte: number;
}

export function PanoramicaAdmin({ onNaviga }: { onNaviga: (s: string) => void }) {
  const [dati, setDati] = useState<Panoramica | null>(null);
  const [errore, setErrore] = useState(false);
  const [errori, setErrori] = useState<{ id: number; creato_il: string; messaggio: string; pagina: string | null }[] | null>(null);
  const [accreditamenti, setAccreditamenti] = useState<number | string | null>(null);

  const carica = useCallback(async () => {
    setDati(null);
    setErrore(false);
    setAccreditamenti(null);
    const [p, e, a] = await Promise.all([
      supabase.rpc('admin_panoramica'),
      supabase.rpc('admin_errori_client', { p_limite: 5 }),
      supabase.rpc('admin_accreditamenti_nuovi'),
    ]);
    setAccreditamenti(a.error || typeof a.data !== 'number' ? '—' : a.data);
    if (p.error || !p.data || typeof p.data !== 'object' || Array.isArray(p.data)) setErrore(true);
    else setDati(p.data as Panoramica);
    setErrori(e.error || !Array.isArray(e.data) ? [] : e.data);
  }, []);
  useEffect(() => {
    void carica();
  }, [carica]);

  const v = (k: keyof Panoramica) => (dati ? dati[k] : errore ? '—' : null);

  return (
    <div>
      <TitoloPagina
        titolo="Panoramica piattaforma"
        sottotitolo="Stato di Vicini in tempo reale."
        azioni={
          <button onClick={() => void carica()} aria-label="Aggiorna" className="grid h-[44px] w-[44px] place-items-center rounded-lg border border-line bg-card text-ink-soft hover:border-bronze-500">
            <RefreshCw size={16} />
          </button>
        }
      />
      {errore && (
        <p className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-[13px] text-red-700" role="alert">
          Non riesco a leggere i numeri. Controlla che lo script SQL del blocco 14 sia stato eseguito.
        </p>
      )}
      <h2 className="mb-3 text-[12px] font-bold uppercase tracking-[0.16em] text-ink-faint">Agenzie</h2>
      <div className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <button onClick={() => onNaviga('accreditamenti')} className="flex rounded-xl text-left transition hover:ring-2 hover:ring-bronze-500/40 [&>div]:flex-1" aria-label="Apri le richieste di accreditamento">
          <Kpi testId="adm-accreditamenti" icona={<UserPlus size={15} />} titolo="Richieste di accreditamento" valore={accreditamenti} nota="Nuove, da contattare" />
        </button>
        <Kpi testId="adm-attive" icona={<CircleCheck size={15} />} titolo="Attive" valore={v('agenzie_attive')} />
        <Kpi testId="adm-attesa" icona={<Clock size={15} />} titolo="In attesa" valore={v('agenzie_in_attesa')} nota="Da approvare" />
        <Kpi icona={<Ban size={15} />} titolo="Sospese" valore={v('agenzie_sospese')} />
        <Kpi icona={<Inbox size={15} />} titolo="Richieste aperte" valore={v('richieste_aperte')} nota="Moduli e assistenza" />
      </div>
      <h2 className="mb-3 text-[12px] font-bold uppercase tracking-[0.16em] text-ink-faint">Contenuti</h2>
      <div className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi icona={<ScrollText size={15} />} titolo="Pubblicati oggi" valore={v('manifesti_oggi')} />
        <Kpi icona={<ScrollText size={15} />} titolo="Pubblicati 30 gg" valore={v('manifesti_30g')} nota={dati ? `${dati.manifesti_online} online ora` : undefined} />
        <Kpi icona={<HeartHandshake size={15} />} titolo="Cordogli totali" valore={v('cordogli_totali')} nota={dati ? `${dati.cordogli_in_attesa} in attesa` : undefined} />
        <Kpi icona={<AlertTriangle size={15} />} titolo="Errori 24 ore" valore={v('errori_24h')} nota={dati ? `${dati.errori_7g} negli ultimi 7 giorni` : undefined} />
      </div>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-[12px] font-bold uppercase tracking-[0.16em] text-ink-faint">Errori recenti</h2>
        <button onClick={() => onNaviga('audit')} className="text-[13px] font-semibold text-bronze-700 hover:underline">
          Vedi registro
        </button>
      </div>
      {errori === null ? (
        <Loader2 className="h-5 w-5 animate-spin text-ink-faint" />
      ) : errori.length === 0 ? (
        <p className="text-[13px] text-ink-faint">Nessun errore registrato.</p>
      ) : (
        <ul className="divide-y divide-line-soft rounded-xl border border-line bg-card text-[13px]">
          {errori.map((e) => (
            <li key={e.id} className="px-4 py-2.5">
              <p className="truncate font-mono text-[12px] text-ink">{e.messaggio}</p>
              <p className="text-[11px] text-ink-faint">
                {dataOra(e.creato_il)} · {e.pagina || '—'}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ============================== AGENZIE ============================== */

interface RigaAgenziaAdmin {
  utente_id: string;
  email: string;
  nome_completo: string | null;
  registrato_il: string;
  stato: 'attiva' | 'in_attesa' | 'sospesa' | 'rifiutata';
  nota_interna: string | null;
  stato_aggiornato_il: string | null;
  agenzia_id: string | null;
  nome_agenzia: string | null;
  comune: string | null;
  telefono: string | null;
  moduli: Moduli;
  manifesti_totali: number;
  manifesti_online: number;
  ultimo_manifesto: string | null;
}

const STATO_AGENZIA: Record<RigaAgenziaAdmin['stato'], { testo: string; classe: string }> = {
  attiva: { testo: 'Attiva', classe: 'bg-emerald-100 text-emerald-800' },
  in_attesa: { testo: 'In attesa', classe: 'bg-amber-100 text-amber-900' },
  sospesa: { testo: 'Sospesa', classe: 'bg-red-100 text-red-800' },
  rifiutata: { testo: 'Rifiutata', classe: 'bg-stone-200 text-stone-700' },
};

export function AgenzieAdmin() {
  const toast = useToast();
  const [righe, setRighe] = useState<RigaAgenziaAdmin[] | null>(null);
  const [filtro, setFiltro] = useState<'tutte' | RigaAgenziaAdmin['stato']>('tutte');
  const [occupato, setOccupato] = useState<string | null>(null);

  const carica = useCallback(async () => {
    const { data, error } = await supabase.rpc('admin_agenzie');
    if (error) {
      toast('Non riesco a caricare le agenzie.');
      setRighe([]);
      return;
    }
    setRighe(((data ?? []) as RigaAgenziaAdmin[]).map((r) => ({ ...r, moduli: leggiModuli(r.moduli) })));
  }, [toast]);
  useEffect(() => {
    void carica();
  }, [carica]);

  const azione = async (r: RigaAgenziaAdmin, tipo: 'approva' | 'sospendi' | 'riattiva' | 'rifiuta') => {
    const chi = r.nome_agenzia || r.nome_completo || r.email;
    let nota: string | null = null;
    if (tipo === 'sospendi' || tipo === 'rifiuta') {
      nota = chiediNota(`${tipo === 'sospendi' ? 'Sospendere' : 'Rifiutare'} ${chi}?`);
      if (nota === null) return;
    } else if (!window.confirm(`${tipo === 'approva' ? 'Approvare' : 'Riattivare'} ${chi}?`)) {
      return;
    }
    setOccupato(r.utente_id);
    const { error } = await supabase.rpc('admin_imposta_stato_agenzia', { p_utente: r.utente_id, p_azione: tipo, p_nota: nota });
    setOccupato(null);
    if (error) {
      toast(messaggioErrore(error));
      return;
    }
    toast('Fatto. L’azione è nel registro.');
    void carica();
  };

  const cambiaModulo = async (r: RigaAgenziaAdmin, chiave: ChiaveModulo) => {
    if (!r.agenzia_id) return;
    const prima = r.moduli;
    const nuovi = { ...r.moduli, [chiave]: !r.moduli[chiave] };
    const imposta = (m: Moduli) => setRighe((prev) => prev?.map((x) => (x.utente_id === r.utente_id ? { ...x, moduli: m } : x)) ?? null);
    imposta(nuovi); // subito a schermo, si torna indietro se il database rifiuta
    setOccupato(r.utente_id);
    const { error } = await supabase.rpc('admin_imposta_moduli', { p_agenzia: r.agenzia_id, p_moduli: nuovi });
    setOccupato(null);
    if (error) {
      imposta(prima);
      toast(messaggioErrore(error));
    }
  };

  const visibili = (righe ?? []).filter((r) => filtro === 'tutte' || r.stato === filtro);
  const conta = (s: RigaAgenziaAdmin['stato']) => (righe ?? []).filter((r) => r.stato === s).length;

  return (
    <div>
      <TitoloPagina titolo="Gestione agenzie" sottotitolo="Accreditamento, sospensioni e moduli abilitati. Ogni azione finisce nel registro." />
      <div className="mb-4 flex flex-wrap gap-1 angoli-annidati border border-line bg-card p-1 text-[12.5px] font-semibold" role="tablist">
        {(['tutte', 'in_attesa', 'attiva', 'sospesa', 'rifiutata'] as const).map((f) => (
          <button
            key={f}
            role="tab"
            aria-selected={filtro === f}
            onClick={() => setFiltro(f)}
            className={`min-h-[36px] rounded-md px-3 ${filtro === f ? 'bg-night-800 text-paper' : 'text-ink-soft'}`}
          >
            {f === 'tutte' ? 'Tutte' : `${STATO_AGENZIA[f].testo} (${conta(f)})`}
          </button>
        ))}
      </div>
      {righe === null ? (
        <Loader2 className="h-6 w-6 animate-spin text-ink-faint" />
      ) : visibili.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line bg-card p-6 text-center text-[13.5px] text-ink-faint">Nessuna agenzia in questo elenco.</p>
      ) : (
        <ul className="space-y-3">
          {visibili.map((r) => (
            <li key={r.utente_id} className="rounded-xl border border-line bg-card p-4" data-testid="riga-agenzia">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${STATO_AGENZIA[r.stato].classe}`}>{STATO_AGENZIA[r.stato].testo}</span>
                <h3 className="text-[15px] font-semibold text-ink">{r.nome_agenzia || r.nome_completo || 'Senza nome'}</h3>
                {r.comune && <span className="text-[12.5px] text-ink-faint">· {r.comune}</span>}
                <span className="ml-auto text-[12px] text-ink-faint">registrata {dataOra(r.registrato_il)}</span>
              </div>
              <p className="mt-1 text-[13px] text-ink-soft">
                {r.email}
                {r.telefono ? ` · ${r.telefono}` : ''}
                {r.agenzia_id ? ` · ${r.manifesti_totali} manifesti (${r.manifesti_online} online)` : ' · profilo agenzia non ancora compilato'}
              </p>
              {r.nota_interna && (
                <p className="mt-2 rounded-md bg-paper-deep px-3 py-2 text-[12.5px] text-ink">
                  Nota interna: {r.nota_interna} {r.stato_aggiornato_il ? `(${dataOra(r.stato_aggiornato_il)})` : ''}
                </p>
              )}

              {r.agenzia_id && r.stato === 'attiva' && (
                <div className="mt-3 flex flex-wrap gap-2" aria-label="Moduli abilitati">
                  {MODULI.map((m) => (
                    <label key={m.chiave} className="flex min-h-[36px] cursor-pointer items-center gap-2 rounded-md border border-line px-2.5 text-[12.5px]">
                      <input
                        type="checkbox"
                        checked={r.moduli[m.chiave]}
                        disabled={occupato === r.utente_id}
                        onChange={() => void cambiaModulo(r, m.chiave)}
                      />
                      {m.nome}
                    </label>
                  ))}
                </div>
              )}

              <div className="mt-3 flex flex-wrap gap-2 border-t border-line-soft pt-3">
                {r.stato === 'in_attesa' && (
                  <>
                    <Pulsante tono="ok" disabled={occupato === r.utente_id} onClick={() => void azione(r, 'approva')}>
                      <Check size={14} /> Approva
                    </Pulsante>
                    <Pulsante tono="pericolo" disabled={occupato === r.utente_id} onClick={() => void azione(r, 'rifiuta')}>
                      <X size={14} /> Rifiuta
                    </Pulsante>
                  </>
                )}
                {r.stato === 'attiva' && (
                  <Pulsante tono="pericolo" disabled={occupato === r.utente_id} onClick={() => void azione(r, 'sospendi')}>
                    <Ban size={14} /> Sospendi
                  </Pulsante>
                )}
                {(r.stato === 'sospesa' || r.stato === 'rifiutata') && (
                  <Pulsante disabled={occupato === r.utente_id} onClick={() => void azione(r, 'riattiva')}>
                    <RotateCcw size={14} /> {r.stato === 'sospesa' ? 'Riattiva' : 'Rimetti in attesa'}
                  </Pulsante>
                )}
                {r.agenzia_id && (
                  <a href={`/agenzia/${r.agenzia_id}`} target="_blank" rel="noopener" className="flex min-h-[36px] items-center gap-1.5 rounded-md px-3 text-[12.5px] font-semibold text-ink-soft hover:text-ink">
                    <ExternalLink size={14} /> Pagina pubblica
                  </a>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ============================== MODERAZIONE ============================== */

interface ManifestoAdmin {
  id: string;
  agenzia_id: string;
  nome_agenzia: string;
  nome_defunto: string;
  comune: string;
  pubblicato: boolean;
  archiviato_il: string | null;
  pubblicato_il: string | null;
  created_at: string;
  cordogli: number;
  cordogli_in_attesa: number;
}
interface CordoglioAdmin {
  pensiero_id: string;
  manifesto_id: string;
  nome_defunto: string;
  nome_agenzia: string;
  nome: string;
  relazione: string | null;
  testo: string;
  approvato: boolean;
  creato_il: string;
}

export function ModerazioneAdmin() {
  const toast = useToast();
  const [vista, setVista] = useState<'manifesti' | 'cordogli'>('manifesti');
  const [agenzie, setAgenzie] = useState<{ id: string; nome: string }[]>([]);
  const [agenzia, setAgenzia] = useState('');
  const [cerca, setCerca] = useState('');
  const [soloAttesa, setSoloAttesa] = useState(true);
  const [manifesti, setManifesti] = useState<ManifestoAdmin[] | null>(null);
  const [cordogli, setCordogli] = useState<CordoglioAdmin[] | null>(null);
  const [occupato, setOccupato] = useState<string | null>(null);

  useEffect(() => {
    void supabase.rpc('admin_agenzie').then(({ data }) => {
      const lista = ((data ?? []) as RigaAgenziaAdmin[])
        .filter((r) => r.agenzia_id)
        .map((r) => ({ id: r.agenzia_id as string, nome: r.nome_agenzia ?? r.email }));
      setAgenzie(lista);
    });
  }, []);

  // Solo l'ultima richiesta conta: cambiando filtro in fretta una risposta lenta non copre quella nuova.
  const richiesta = useRef(0);
  const carica = useCallback(async () => {
    const questa = ++richiesta.current;
    if (vista === 'manifesti') {
      setManifesti(null);
      const { data, error } = await supabase.rpc('admin_manifesti', { p_agenzia: agenzia || null, p_cerca: cerca.trim() || null, p_limite: 200 });
      if (questa !== richiesta.current) return;
      setManifesti(error ? [] : ((data ?? []) as ManifestoAdmin[]));
    } else {
      setCordogli(null);
      const { data, error } = await supabase.rpc('admin_cordogli', { p_agenzia: agenzia || null, p_solo_in_attesa: soloAttesa, p_limite: 300 });
      if (questa !== richiesta.current) return;
      setCordogli(error ? [] : ((data ?? []) as CordoglioAdmin[]));
    }
  }, [vista, agenzia, cerca, soloAttesa]);

  useEffect(() => {
    const t = setTimeout(() => void carica(), 250);
    return () => clearTimeout(t);
  }, [carica]);

  const moderaManifesto = async (m: ManifestoAdmin, azione: 'ritira' | 'togli_dal_link' | 'elimina') => {
    const testo = {
      ritira: `Ritirare dalla bacheca il manifesto di ${m.nome_defunto}? Torna in bozza per l'agenzia.`,
      togli_dal_link: `Togliere il manifesto di ${m.nome_defunto} anche dal link diretto?`,
      elimina: `ELIMINARE definitivamente il manifesto di ${m.nome_defunto} con cordogli e omaggi? Non si può annullare.`,
    }[azione];
    const nota = chiediNota(testo);
    if (nota === null) return;
    setOccupato(m.id);
    const { error } = await supabase.rpc('admin_modera_manifesto', { p_manifesto: m.id, p_azione: azione, p_nota: nota });
    setOccupato(null);
    if (error) {
      toast(messaggioErrore(error));
      return;
    }
    toast('Fatto. L’intervento è nel registro.');
    manifestiCambiati();
    void carica();
  };

  const moderaCordoglio = async (c: CordoglioAdmin, azione: 'approva' | 'elimina') => {
    let nota: string | null = null;
    if (azione === 'elimina') {
      nota = chiediNota(`Eliminare il cordoglio di ${c.nome} per ${c.nome_defunto}?`);
      if (nota === null) return;
    }
    setOccupato(c.pensiero_id);
    const { error } = await supabase.rpc('admin_modera_cordoglio', { p_pensiero: c.pensiero_id, p_azione: azione, p_nota: nota });
    setOccupato(null);
    if (error) {
      toast(messaggioErrore(error));
      return;
    }
    void carica();
  };

  return (
    <div>
      <TitoloPagina titolo="Moderazione e controllo" sottotitolo="Interventi rapidi su manifesti e cordogli di tutte le agenzie (richieste legali, GDPR, rimozioni urgenti)." />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex gap-1 angoli-annidati border border-line bg-card p-1 text-[12.5px] font-semibold" role="tablist">
          {(['manifesti', 'cordogli'] as const).map((v) => (
            <button key={v} role="tab" aria-selected={vista === v} onClick={() => setVista(v)} className={`min-h-[36px] rounded-md px-3 ${vista === v ? 'bg-night-800 text-paper' : 'text-ink-soft'}`}>
              {v === 'manifesti' ? 'Manifesti' : 'Cordogli'}
            </button>
          ))}
        </div>
        <select value={agenzia} onChange={(e) => setAgenzia(e.target.value)} aria-label="Filtra per agenzia" className="min-h-[44px] rounded-md border border-line bg-white px-3 text-[13.5px]">
          <option value="">Tutte le agenzie</option>
          {agenzie.map((a) => (
            <option key={a.id} value={a.id}>
              {a.nome}
            </option>
          ))}
        </select>
        {vista === 'manifesti' ? (
          <label className="flex min-h-[44px] items-center gap-2 rounded-md border border-line bg-white px-3">
            <Search size={14} className="text-ink-faint" />
            <input value={cerca} onChange={(e) => setCerca(e.target.value)} placeholder="Nome del defunto" aria-label="Cerca per nome del defunto" className="bg-transparent text-[13.5px] outline-none" />
          </label>
        ) : (
          <label className="flex min-h-[44px] items-center gap-2 text-[13px] text-ink-soft">
            <input type="checkbox" checked={soloAttesa} onChange={(e) => setSoloAttesa(e.target.checked)} /> Solo in attesa
          </label>
        )}
      </div>

      {vista === 'manifesti' &&
        (manifesti === null ? (
          <Loader2 className="h-6 w-6 animate-spin text-ink-faint" />
        ) : manifesti.length === 0 ? (
          <p className="text-[13px] text-ink-faint">Nessun manifesto.</p>
        ) : (
          <ul className="divide-y divide-line-soft rounded-xl border border-line bg-card">
            {manifesti.map((m) => {
              const st = STATO_MANIFESTO[statoManifesto(m)];
              return (
                <li key={m.id} className="flex flex-wrap items-center gap-2 p-3 sm:p-4">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14px] font-semibold text-ink">{m.nome_defunto}</p>
                    <p className="text-[12px] text-ink-faint">
                      {m.nome_agenzia} · {m.comune} · inserito {dataOra(m.created_at)} · {m.cordogli} cordogli
                      {m.cordogli_in_attesa ? ` (${m.cordogli_in_attesa} in attesa)` : ''}
                    </p>
                  </div>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${st.classe}`}>{st.testo}</span>
                  {(m.pubblicato || m.archiviato_il) && (
                    <a href={`/manifesto/${m.id}`} target="_blank" rel="noopener" aria-label="Apri" className="grid h-9 w-9 place-items-center rounded-md border border-line text-ink-soft">
                      <ExternalLink size={14} />
                    </a>
                  )}
                  {m.pubblicato && (
                    <Pulsante disabled={occupato === m.id} onClick={() => void moderaManifesto(m, 'ritira')}>
                      <ShieldAlert size={14} /> Ritira
                    </Pulsante>
                  )}
                  {(m.pubblicato || m.archiviato_il) && (
                    <Pulsante disabled={occupato === m.id} onClick={() => void moderaManifesto(m, 'togli_dal_link')}>
                      Togli dal link
                    </Pulsante>
                  )}
                  <Pulsante tono="pericolo" disabled={occupato === m.id} onClick={() => void moderaManifesto(m, 'elimina')}>
                    <Trash2 size={14} /> Elimina
                  </Pulsante>
                </li>
              );
            })}
          </ul>
        ))}

      {vista === 'cordogli' &&
        (cordogli === null ? (
          <Loader2 className="h-6 w-6 animate-spin text-ink-faint" />
        ) : cordogli.length === 0 ? (
          <p className="text-[13px] text-ink-faint">Nessun cordoglio.</p>
        ) : (
          <ul className="space-y-2">
            {cordogli.map((c) => (
              <li key={c.pensiero_id} className="rounded-xl border border-line bg-card p-4">
                <div className="flex flex-wrap items-center gap-2 text-[12px] text-ink-faint">
                  <span className={`rounded-full px-2 py-0.5 font-bold ${c.approvato ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-900'}`}>
                    {c.approvato ? 'Pubblicato' : 'In attesa'}
                  </span>
                  per {c.nome_defunto} · {c.nome_agenzia} · {dataOra(c.creato_il)}
                </div>
                <p className="mt-2 text-[14px] italic text-ink-soft"><span className="virgoletta-aperta">«</span>{c.testo}»</p>
                <p className="text-[12.5px] text-ink-faint">— {c.nome}{c.relazione ? `, ${c.relazione}` : ''}</p>
                <div className="mt-2 flex gap-2">
                  {!c.approvato && (
                    <Pulsante tono="ok" disabled={occupato === c.pensiero_id} onClick={() => void moderaCordoglio(c, 'approva')}>
                      <Check size={14} /> Approva
                    </Pulsante>
                  )}
                  <Pulsante tono="pericolo" disabled={occupato === c.pensiero_id} onClick={() => void moderaCordoglio(c, 'elimina')}>
                    <Trash2 size={14} /> Elimina
                  </Pulsante>
                </div>
              </li>
            ))}
          </ul>
        ))}
    </div>
  );
}

/* ============================== RICHIESTE ============================== */

type RichiestaAdmin = Richiesta & { agenzia_id: string; nome_agenzia: string; email: string | null };

export function RichiesteAdmin() {
  const toast = useToast();
  const [filtro, setFiltro] = useState<'aperte' | Richiesta['stato'] | 'tutte'>('aperte');
  const [righe, setRighe] = useState<RichiestaAdmin[] | null>(null);
  const [occupato, setOccupato] = useState<number | null>(null);

  const carica = useCallback(async () => {
    setRighe(null);
    const p_stato = filtro === 'aperte' || filtro === 'tutte' ? null : filtro;
    const { data, error } = await supabase.rpc('admin_richieste_servizi', { p_stato });
    let lista = error ? [] : ((data ?? []) as RichiestaAdmin[]);
    if (filtro === 'aperte') lista = lista.filter((r) => r.stato !== 'chiusa');
    setRighe(lista);
  }, [filtro]);
  useEffect(() => {
    void carica();
  }, [carica]);

  const cambia = async (r: RichiestaAdmin, stato: Richiesta['stato']) => {
    const nota = window.prompt(`Nota per l'agenzia (facoltativa, la vedrà nella sua pagina):`, r.nota_admin ?? '');
    if (nota === null) return;
    setOccupato(r.id);
    const { error } = await supabase.rpc('admin_aggiorna_richiesta', { p_id: r.id, p_stato: stato, p_nota: nota.trim() || null });
    setOccupato(null);
    if (error) {
      toast(messaggioErrore(error));
      return;
    }
    void carica();
  };

  return (
    <div>
      <TitoloPagina titolo="Richieste servizi e supporto" sottotitolo="Attivazioni di moduli e ticket di assistenza inviati dalle agenzie." />
      <div className="mb-4 flex flex-wrap gap-1 angoli-annidati border border-line bg-card p-1 text-[12.5px] font-semibold" role="tablist">
        {(['aperte', 'nuova', 'in_lavorazione', 'chiusa', 'tutte'] as const).map((f) => (
          <button key={f} role="tab" aria-selected={filtro === f} onClick={() => setFiltro(f)} className={`min-h-[36px] rounded-md px-3 ${filtro === f ? 'bg-night-800 text-paper' : 'text-ink-soft'}`}>
            {f === 'aperte' ? 'Aperte' : f === 'tutte' ? 'Tutte' : STATO_RICHIESTA[f].testo}
          </button>
        ))}
      </div>
      {righe === null ? (
        <Loader2 className="h-6 w-6 animate-spin text-ink-faint" />
      ) : righe.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line bg-card p-6 text-center text-[13.5px] text-ink-faint">Nessuna richiesta.</p>
      ) : (
        <ul className="space-y-3">
          {righe.map((r) => (
            <li key={r.id} className="rounded-xl border border-line bg-card p-4" data-testid="richiesta-admin">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${STATO_RICHIESTA[r.stato].classe}`}>{STATO_RICHIESTA[r.stato].testo}</span>
                <span className="rounded border border-line px-1.5 text-[11px] text-ink-faint">{r.tipo === 'modulo' ? `Modulo ${MODULI.find((m) => m.chiave === r.modulo)?.nome ?? r.modulo}` : 'Assistenza'}</span>
                {r.tipo === 'assistenza' && r.urgenza && r.urgenza !== 'normale' && (
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${URGENZA[r.urgenza].classe}`} data-testid="urgenza-admin">Urgenza {URGENZA[r.urgenza].testo.toLowerCase()}</span>
                )}
                <span className="text-[14px] font-semibold text-ink">{r.oggetto}</span>
                <span className="ml-auto text-[12px] text-ink-faint">{dataOra(r.creata_il)}</span>
              </div>
              <p className="mt-1 text-[12.5px] text-ink-faint">
                <Building2 size={12} className="mr-1 inline" />
                {r.nome_agenzia}
                {r.email ? ` · ${r.email}` : ''}
              </p>
              {r.messaggio && <p className="mt-2 whitespace-pre-line text-[13px] text-ink-soft">{r.messaggio}</p>}
              {r.nota_admin && <p className="mt-2 rounded-md bg-paper-deep px-3 py-2 text-[12.5px] text-ink">Nota: {r.nota_admin}</p>}
              <div className="mt-3 flex flex-wrap gap-2 border-t border-line-soft pt-3">
                {r.stato !== 'in_lavorazione' && (
                  <Pulsante disabled={occupato === r.id} onClick={() => void cambia(r, 'in_lavorazione')}>
                    In lavorazione
                  </Pulsante>
                )}
                {r.stato !== 'chiusa' && (
                  <Pulsante tono="ok" disabled={occupato === r.id} onClick={() => void cambia(r, 'chiusa')}>
                    <Check size={14} /> Chiudi
                  </Pulsante>
                )}
                {r.stato === 'chiusa' && (
                  <Pulsante disabled={occupato === r.id} onClick={() => void cambia(r, 'nuova')}>
                    <RotateCcw size={14} /> Riapri
                  </Pulsante>
                )}
              </div>
              {r.tipo === 'modulo' && (
                <p className="mt-2 text-[11.5px] text-ink-faint">Per attivare il modulo usa la casella in «Gestione agenzie».</p>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ============================== AUDIT ============================== */

interface VoceLog {
  id: number;
  creato_il: string;
  admin_email: string | null;
  azione: string;
  oggetto_tipo: string;
  oggetto_id: string | null;
  descrizione: string | null;
  nota: string | null;
}

export function AuditAdmin() {
  const sfumaRegistro = useSfumaBordi();
  const [voci, setVoci] = useState<VoceLog[] | null>(null);
  useEffect(() => {
    void supabase.rpc('admin_log_azioni', { p_limite: 300 }).then(({ data, error }) => setVoci(error ? [] : ((data ?? []) as VoceLog[])));
  }, []);
  return (
    <div>
      <TitoloPagina titolo="Audit e log errori" sottotitolo="Azioni sensibili dei super-admin e errori registrati dai browser dei visitatori." />
      <h2 className="mb-3 text-[12px] font-bold uppercase tracking-[0.16em] text-ink-faint">Azioni admin</h2>
      {voci === null ? (
        <Loader2 className="h-5 w-5 animate-spin text-ink-faint" />
      ) : voci.length === 0 ? (
        <p className="mb-8 text-[13px] text-ink-faint">Nessuna azione registrata.</p>
      ) : (
        <div className="mb-10 overflow-hidden rounded-xl border border-line bg-card">
          <div ref={sfumaRegistro} className="sfuma-bordi overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-[12.5px]">
              <thead className="border-b border-line text-[11px] uppercase tracking-wider text-ink-faint">
                <tr>
                  <th className="px-3 py-2">Quando</th>
                  <th className="px-3 py-2">Chi</th>
                  <th className="px-3 py-2">Azione</th>
                  <th className="px-3 py-2">Oggetto</th>
                  <th className="px-3 py-2">Nota</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-soft">
                {voci.map((v) => (
                  <tr key={v.id} data-testid="voce-log">
                    <td className="whitespace-nowrap px-3 py-2 text-ink-faint">{dataOra(v.creato_il)}</td>
                    <td className="px-3 py-2">{v.admin_email ?? '—'}</td>
                    <td className="px-3 py-2 font-semibold text-ink">{v.azione.replace(/_/g, ' ')}</td>
                    <td className="px-3 py-2 text-ink-soft">{v.descrizione ?? v.oggetto_id}</td>
                    <td className="px-3 py-2 text-ink-soft">{v.nota ?? ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <ErroriSito apertoAllInizio />
    </div>
  );
}
