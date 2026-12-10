import { MappaSuRichiesta } from '../MappaSuRichiesta';
import { lazyPagina } from "../../lib/lazyPagina";
import { Suspense, useCallback, useEffect, useState } from 'react';
import { Building2, Loader2, MapPin, Navigation, Pencil, Phone, Plus, Trash2, Mail } from 'lucide-react';
import { supabase, type Agenzia } from '../../lib/supabase';
import { useToast } from '../../lib';
import { coordinateInItalia, urlApriMaps } from '../../lib/profiloAgenzia';
import { emailOk } from '../../lib/datiFiscali';
import { TitoloPagina } from '../gestionale/ui';

const MappaSede = lazyPagina(() => import('../MappaSede'), (m) => m.default);

export interface Sede {
  id: string;
  nome: string;
  indirizzo: string | null;
  comune: string | null;
  telefono: string | null;
  email: string | null;
  lat: number | null;
  lng: number | null;
  pubblica: boolean;
}

interface Bozza {
  nome: string;
  indirizzo: string;
  comune: string;
  telefono: string;
  email: string;
  lat: string;
  lng: string;
  pubblica: boolean;
}

const BOZZA_VUOTA: Bozza = { nome: '', indirizzo: '', comune: '', telefono: '', email: '', lat: '', lng: '', pubblica: true };
const num = (v: string) => (v.trim() === '' ? null : Number(v.replace(',', '.')));

export function validaSede(b: Bozza): Partial<Record<keyof Bozza, string>> {
  const e: Partial<Record<keyof Bozza, string>> = {};
  if (b.nome.trim().length < 1) e.nome = 'Indica un nome per la sede (es. «Filiale di Carpi»).';
  if (b.nome.length > 120) e.nome = 'Nome troppo lungo.';
  if (b.indirizzo.length > 200) e.indirizzo = 'Indirizzo troppo lungo.';
  if (b.telefono.length > 30) e.telefono = 'Telefono troppo lungo.';
  if (b.email.trim() && !emailOk(b.email.trim())) e.email = 'Email non valida.';
  const lat = num(b.lat);
  const lng = num(b.lng);
  if ((lat === null) !== (lng === null)) e.lat = 'Indica sia latitudine sia longitudine, oppure nessuna delle due.';
  else if (lat !== null && lng !== null && (Number.isNaN(lat) || Number.isNaN(lng) || !coordinateInItalia(lat, lng))) e.lat = 'Coordinate non valide per l’Italia.';
  return e;
}

export function SediAgenzia({ agenzia, puoModificare, onNaviga }: { agenzia: Agenzia; puoModificare: boolean; onNaviga: (s: string) => void }) {
  const toast = useToast();
  const [sedi, setSedi] = useState<Sede[] | null>(null);
  const [errore, setErrore] = useState(false);
  const [modifica, setModifica] = useState<{ id: string | null; bozza: Bozza } | null>(null);
  const [tentato, setTentato] = useState(false);
  const [lavoro, setLavoro] = useState(false);

  const carica = useCallback(async () => {
    const { data, error } = await supabase
      .from('agenzia_sedi')
      .select('id, nome, indirizzo, comune, telefono, email, lat, lng, pubblica')
      .eq('agenzia_id', agenzia.id)
      .order('creato_il');
    if (error) {
      setErrore(true);
      setSedi([]);
      return;
    }
    setErrore(false);
    setSedi((data ?? []) as Sede[]);
  }, [agenzia.id]);

  useEffect(() => {
    void carica();
  }, [carica]);

  const apri = (s?: Sede) => {
    setTentato(false);
    setModifica({
      id: s?.id ?? null,
      bozza: s
        ? { nome: s.nome, indirizzo: s.indirizzo ?? '', comune: s.comune ?? '', telefono: s.telefono ?? '', email: s.email ?? '', lat: s.lat?.toString() ?? '', lng: s.lng?.toString() ?? '', pubblica: s.pubblica }
        : BOZZA_VUOTA,
    });
  };

  const salva = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!modifica) return;
    setTentato(true);
    const b = modifica.bozza;
    const err = validaSede(b);
    if (Object.keys(err).length > 0) return;
    setLavoro(true);
    const riga = {
      nome: b.nome.trim(),
      indirizzo: b.indirizzo.trim() || null,
      comune: b.comune.trim() || null,
      telefono: b.telefono.trim() || null,
      email: b.email.trim().toLowerCase() || null,
      lat: num(b.lat),
      lng: num(b.lng),
      pubblica: b.pubblica,
    };
    const { error } = modifica.id
      ? await supabase.from('agenzia_sedi').update(riga).eq('id', modifica.id).eq('agenzia_id', agenzia.id)
      : await supabase.from('agenzia_sedi').insert({ ...riga, agenzia_id: agenzia.id });
    setLavoro(false);
    if (error) {
      toast(error.message.includes('massimo') ? 'Hai raggiunto il numero massimo di sedi (20).' : error.code === '42501' ? 'Operazione non consentita per questo account.' : 'Salvataggio non riuscito. Riprova.');
      return;
    }
    toast(modifica.id ? 'Sede aggiornata.' : 'Sede aggiunta.');
    setModifica(null);
    void carica();
  };

  const elimina = async (s: Sede) => {
    if (!window.confirm(`Eliminare la sede «${s.nome}»? I manifesti già pubblicati restano, ma non indicheranno più questa sede.`)) return;
    const { error } = await supabase.from('agenzia_sedi').delete().eq('id', s.id).eq('agenzia_id', agenzia.id);
    if (error) {
      toast('Eliminazione non riuscita. Riprova.');
      return;
    }
    toast('Sede eliminata.');
    void carica();
  };

  const campo = 'min-h-[44px] w-full rounded-md border border-line bg-white px-3 text-[14px] text-ink';
  const principaleMaps = urlApriMaps(agenzia.indirizzo, agenzia.comune ?? '', agenzia.lat, agenzia.lng);
  const err = modifica && tentato ? validaSede(modifica.bozza) : {};
  const imposta = (k: keyof Bozza, v: string | boolean) => setModifica((m) => (m ? { ...m, bozza: { ...m.bozza, [k]: v } } : m));

  return (
    <div>
      <TitoloPagina
        titolo="Sedi"
        sottotitolo="La sede principale e le filiali dell'impresa. Le sedi create qui compaiono nell'editor dei manifesti, nel menu «Sede dell'impresa»."
      />

      <section className="rounded-xl border border-line bg-card p-4 sm:p-5" aria-label="Sede principale" data-testid="sede-principale">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h2 className="flex items-center gap-2 font-display text-xl font-semibold text-ink">
            <Building2 className="h-5 w-5 text-bronze-600" /> Sede principale
          </h2>
          <button
            onClick={() => onNaviga('dati-aziendali')}
            className="flex min-h-[44px] items-center gap-1.5 rounded-md border border-line px-3.5 text-[13px] font-semibold text-ink-soft hover:border-bronze-500"
          >
            <Pencil size={14} /> Modifica dati
          </button>
        </div>
        <dl className="mt-3 grid gap-3 text-[14px] sm:grid-cols-3">
          <div>
            <dt className="flex items-center gap-1.5 text-[12px] text-ink-faint"><MapPin size={13} /> Indirizzo</dt>
            <dd className="text-ink">{[agenzia.indirizzo, agenzia.comune].filter(Boolean).join(', ') || '—'}</dd>
          </div>
          <div>
            <dt className="flex items-center gap-1.5 text-[12px] text-ink-faint"><Phone size={13} /> Telefono</dt>
            <dd className="text-ink">{agenzia.telefono || '—'}</dd>
          </div>
          <div>
            <dt className="flex items-center gap-1.5 text-[12px] text-ink-faint"><Mail size={13} /> Email</dt>
            <dd className="break-all text-ink">{agenzia.email || '—'}</dd>
          </div>
        </dl>
        {agenzia.lat != null && agenzia.lng != null && (
          <div className="mt-4">
            <MappaSuRichiesta altezza={220}>
              {() => (
                <Suspense fallback={<div className="h-[220px] animate-pulse rounded-lg bg-gray-100" />}>
                  <MappaSede lat={agenzia.lat!} lng={agenzia.lng!} etichetta="Posizione della sede principale sulla mappa" />
                </Suspense>
              )}
            </MappaSuRichiesta>
          </div>
        )}
        {principaleMaps && (
          <a href={principaleMaps} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-line px-4 text-sm font-medium text-ink hover:border-bronze-500">
            <Navigation className="h-4 w-4" /> Apri in Maps
          </a>
        )}
      </section>

      <section className="mt-6" aria-label="Sedi aggiuntive">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-xl font-semibold text-ink">Sedi aggiuntive / Filiali</h2>
          {puoModificare && !modifica && (
            <button onClick={() => apri()} className="flex min-h-[44px] items-center gap-1.5 rounded-md bg-night-800 px-4 text-[13px] font-bold text-paper">
              <Plus size={15} /> Aggiungi filiale
            </button>
          )}
        </div>

        {!puoModificare && (
          <p className="mb-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Le sedi le gestisce il titolare o un amministratore dell’impresa.</p>
        )}

        {modifica && (
          <form onSubmit={salva} noValidate className="mb-4 space-y-3 rounded-xl border border-bronze-500 bg-card p-4" aria-label={modifica.id ? 'Modifica sede' : 'Nuova sede'}>
            <h3 className="font-display text-lg font-semibold text-ink">{modifica.id ? 'Modifica filiale' : 'Nuova filiale'}</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-sm">
                <span className="mb-1 block font-medium text-ink">Nome della sede *</span>
                <input id="sede-nome" value={modifica.bozza.nome} onChange={(e) => imposta('nome', e.target.value)} className={campo} maxLength={120} aria-invalid={err.nome ? true : undefined} />
                {err.nome && <span className="mt-1 block text-xs text-red-700">{err.nome}</span>}
              </label>
              <label className="block text-sm">
                <span className="mb-1 block font-medium text-ink">Comune</span>
                <input value={modifica.bozza.comune} onChange={(e) => imposta('comune', e.target.value)} className={campo} maxLength={80} />
              </label>
              <label className="block text-sm sm:col-span-2">
                <span className="mb-1 block font-medium text-ink">Indirizzo</span>
                <input value={modifica.bozza.indirizzo} onChange={(e) => imposta('indirizzo', e.target.value)} className={campo} maxLength={200} />
              </label>
              <label className="block text-sm">
                <span className="mb-1 block font-medium text-ink">Telefono</span>
                <input type="tel" value={modifica.bozza.telefono} onChange={(e) => imposta('telefono', e.target.value)} className={campo} maxLength={30} />
              </label>
              <label className="block text-sm">
                <span className="mb-1 block font-medium text-ink">Email</span>
                <input type="email" value={modifica.bozza.email} onChange={(e) => imposta('email', e.target.value)} className={campo} aria-invalid={err.email ? true : undefined} />
                {err.email && <span className="mt-1 block text-xs text-red-700">{err.email}</span>}
              </label>
              <label className="block text-sm">
                <span className="mb-1 block font-medium text-ink">Latitudine (facoltativa)</span>
                <input inputMode="decimal" value={modifica.bozza.lat} onChange={(e) => imposta('lat', e.target.value)} className={campo} placeholder="44.6471" />
              </label>
              <label className="block text-sm">
                <span className="mb-1 block font-medium text-ink">Longitudine (facoltativa)</span>
                <input inputMode="decimal" value={modifica.bozza.lng} onChange={(e) => imposta('lng', e.target.value)} className={campo} placeholder="10.9252" />
              </label>
            </div>
            {err.lat && <p className="text-xs text-red-700" role="alert">{err.lat}</p>}
            <label className="flex items-start gap-3 text-sm">
              <input type="checkbox" checked={modifica.bozza.pubblica} onChange={(e) => imposta('pubblica', e.target.checked)} className="mt-1 h-5 w-5 accent-bronze-600" />
              <span>Mostra questa sede sulla scheda pubblica dell’impresa (nome, indirizzo, telefono e mappa; mai l’email).</span>
            </label>
            <div className="flex flex-wrap gap-2">
              <button type="submit" disabled={lavoro} className="flex min-h-[44px] items-center gap-2 rounded-md bg-night-800 px-4 text-[13px] font-bold text-paper disabled:opacity-60">
                {lavoro && <Loader2 className="h-4 w-4 animate-spin" />} Salva sede
              </button>
              <button type="button" onClick={() => setModifica(null)} className="min-h-[44px] rounded-md border border-line px-4 text-[13px] font-semibold text-ink-soft">
                Annulla
              </button>
            </div>
          </form>
        )}

        {sedi === null ? (
          <div className="flex items-center gap-2 py-6 text-sm text-ink-soft"><Loader2 className="h-4 w-4 animate-spin" /> Carico le sedi…</div>
        ) : errore ? (
          <p className="rounded-lg border border-line bg-card p-4 text-sm text-ink-soft" role="alert">Non riesco a caricare le sedi. Riprova tra poco.</p>
        ) : sedi.length === 0 ? (
          <p className="rounded-lg border border-dashed border-line bg-card p-6 text-center text-[13px] italic text-ink-faint" data-testid="nessuna-filiale">
            Nessuna filiale. Se l’impresa ha una sola sede non serve aggiungere nulla.
          </p>
        ) : (
          <ul className="space-y-3">
            {sedi.map((s) => {
              const maps = urlApriMaps(s.indirizzo ?? '', s.comune ?? '', s.lat, s.lng);
              return (
                <li key={s.id} className="rounded-xl border border-line bg-card p-4" data-testid="filiale">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-display text-[17px] font-semibold text-ink">{s.nome}</p>
                      <p className="text-[13px] text-ink-soft">{[s.indirizzo, s.comune].filter(Boolean).join(', ') || 'Indirizzo non indicato'}</p>
                      <p className="mt-1 text-[12.5px] text-ink-faint">
                        {[s.telefono, s.email].filter(Boolean).join(' · ') || 'Nessun recapito'}
                        {' · '}{s.pubblica ? 'Pubblica' : 'Non pubblica'}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {maps && (
                        <a href={maps} target="_blank" rel="noopener noreferrer" className="flex min-h-[40px] items-center gap-1.5 rounded-md border border-line px-3 text-[13px] font-semibold text-ink-soft hover:border-bronze-500">
                          <Navigation size={14} /> Apri in Maps
                        </a>
                      )}
                      {puoModificare && (
                        <>
                          <button onClick={() => apri(s)} className="flex min-h-[40px] items-center gap-1.5 rounded-md border border-line px-3 text-[13px] font-semibold text-ink-soft hover:border-bronze-500">
                            <Pencil size={14} /> Modifica
                          </button>
                          <button onClick={() => void elimina(s)} className="flex min-h-[40px] items-center gap-1.5 rounded-md border border-red-300 px-3 text-[13px] font-semibold text-red-700 hover:bg-red-50">
                            <Trash2 size={14} /> Elimina
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  {s.lat != null && s.lng != null && (
                    <div className="mt-3">
                      <MappaSuRichiesta altezza={160}>
                        {() => (
                          <Suspense fallback={<div className="h-[160px] animate-pulse rounded-lg bg-gray-100" />}>
                            <MappaSede lat={s.lat!} lng={s.lng!} altezza={160} etichetta={`Posizione di ${s.nome}`} />
                          </Suspense>
                        )}
                      </MappaSuRichiesta>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
