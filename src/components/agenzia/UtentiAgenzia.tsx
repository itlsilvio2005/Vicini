import { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, Lock, Pencil, Phone, Plus, Search, Trash2, UserCheck, UserPlus, Users } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useToast } from '../../lib';
import { emailOk } from '../../lib/datiFiscali';
import { TitoloPagina } from '../gestionale/ui';

interface Utente {
  id: string;
  email: string;
  nome: string | null;
  ruolo: 'agency_admin' | 'agency_staff';
  stato: 'invitato' | 'attivo' | 'revocato';
  proprietario: boolean;
  creato_il: string;
  accettato_il: string | null;
}

export interface Operatore {
  id: string;
  nome: string;
  telefono: string | null;
  attivo: boolean;
}

const ETICHETTA_RUOLO: Record<string, string> = { agency_admin: 'Amministratore', agency_staff: 'Collaboratore' };
const ETICHETTA_STATO: Record<string, string> = { invitato: 'Invitato', attivo: 'Attivo', revocato: 'Revocato' };
const STILE_STATO: Record<string, string> = {
  invitato: 'bg-amber-100 text-amber-900',
  attivo: 'bg-emerald-100 text-emerald-800',
  revocato: 'bg-gray-200 text-gray-700',
};

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
export const telefonoOk = (t: string) => t.trim() === '' || /^\+?[0-9 ()./-]{6,24}$/.test(t.trim());

export function cercaUtenti(items: Utente[], q: string) {
  const n = norm(q);
  return n ? items.filter((u) => norm(`${u.nome ?? ''} ${u.email}`).includes(n)) : items;
}
export function cercaOperatori(items: Operatore[], q: string) {
  const n = norm(q);
  const cifre = q.replace(/\D/g, '');
  if (!n) return items;
  return items.filter((o) => norm(o.nome).includes(n) || (cifre.length >= 3 && (o.telefono ?? '').replace(/\D/g, '').includes(cifre)));
}

export function UtentiAgenzia({ agenziaId, puoModificare }: { agenziaId: string; puoModificare: boolean }) {
  const toast = useToast();
  const [q, setQ] = useState('');
  const [utenti, setUtenti] = useState<Utente[] | null>(null);
  const [operatori, setOperatori] = useState<Operatore[] | null>(null);
  const [errUtenti, setErrUtenti] = useState<string | null>(null);

  // Invito
  const [email, setEmail] = useState('');
  const [ruolo, setRuolo] = useState<'agency_admin' | 'agency_staff'>('agency_staff');
  const [invio, setInvio] = useState(false);
  const [erroreInvito, setErroreInvito] = useState<string | null>(null);

  // Operatori
  const [mod, setMod] = useState<{ id: string | null; nome: string; telefono: string } | null>(null);
  const [tentato, setTentato] = useState(false);

  const caricaUtenti = useCallback(async () => {
    const { data, error } = await supabase.rpc('agenzia_utenti_elenco');
    if (error) {
      setErrUtenti(error.code === '42501' ? 'La lista degli utenti è riservata al titolare e agli amministratori dell’impresa.' : 'Non riesco a caricare gli utenti. Riprova tra poco.');
      setUtenti([]);
      return;
    }
    setErrUtenti(null);
    setUtenti((data ?? []) as Utente[]);
  }, []);

  const caricaOperatori = useCallback(async () => {
    const { data, error } = await supabase
      .from('agenzia_operatori')
      .select('id, nome, telefono, attivo')
      .eq('agenzia_id', agenziaId)
      .order('nome');
    if (error) {
      toast('Non riesco a caricare gli operatori. Riprova.');
      setOperatori([]);
      return;
    }
    setOperatori((data ?? []) as Operatore[]);
  }, [agenziaId, toast]);

  useEffect(() => {
    void caricaUtenti();
    void caricaOperatori();
  }, [caricaUtenti, caricaOperatori]);

  const invita = async (e: React.FormEvent) => {
    e.preventDefault();
    const em = email.trim().toLowerCase();
    if (!emailOk(em)) {
      setErroreInvito('Inserisci un indirizzo email valido.');
      return;
    }
    setInvio(true);
    setErroreInvito(null);
    const { error } = await supabase.rpc('agenzia_invita_utente', { p_email: em, p_ruolo: ruolo });
    setInvio(false);
    if (error) {
      setErroreInvito(error.code === '42501' ? 'Solo il titolare o un amministratore può invitare.' : error.message && error.code === '22023' ? error.message : 'Invito non riuscito. Riprova.');
      return;
    }
    setEmail('');
    toast('Invito registrato: la persona entra registrandosi o accedendo con questa email.');
    void caricaUtenti();
  };

  const azioneUtente = async (u: Utente, azione: 'ruolo' | 'revoca' | 'elimina', nuovoRuolo?: string) => {
    if (azione === 'elimina' && !window.confirm(`Eliminare ${u.email} dall’elenco?`)) return;
    if (azione === 'revoca' && !window.confirm(`Revocare l’accesso a ${u.email}?`)) return;
    const { error } = await supabase.rpc('agenzia_imposta_utente', { p_id: u.id, p_azione: azione, p_ruolo: nuovoRuolo ?? null });
    if (error) {
      toast('Operazione non riuscita. Riprova.');
      return;
    }
    toast('Fatto.');
    void caricaUtenti();
  };

  const salvaOperatore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mod) return;
    setTentato(true);
    if (mod.nome.trim().length < 1 || mod.nome.length > 80 || !telefonoOk(mod.telefono)) return;
    const riga = { nome: mod.nome.trim(), telefono: mod.telefono.trim() || null };
    const { error } = mod.id
      ? await supabase.from('agenzia_operatori').update(riga).eq('id', mod.id).eq('agenzia_id', agenziaId)
      : await supabase.from('agenzia_operatori').insert({ ...riga, agenzia_id: agenziaId });
    if (error) {
      toast(error.code === '42501' ? 'Operazione non consentita per questo account.' : 'Salvataggio non riuscito. Riprova.');
      return;
    }
    toast(mod.id ? 'Operatore aggiornato.' : 'Operatore aggiunto.');
    setMod(null);
    setTentato(false);
    void caricaOperatori();
  };

  const attivaOperatore = async (o: Operatore) => {
    const { error } = await supabase.from('agenzia_operatori').update({ attivo: !o.attivo }).eq('id', o.id).eq('agenzia_id', agenziaId);
    if (error) toast('Operazione non riuscita. Riprova.');
    else void caricaOperatori();
  };

  const eliminaOperatore = async (o: Operatore) => {
    if (!window.confirm(`Eliminare l’operatore «${o.nome}»? I manifesti già pubblicati non cambiano.`)) return;
    const { error } = await supabase.from('agenzia_operatori').delete().eq('id', o.id).eq('agenzia_id', agenziaId);
    if (error) toast('Eliminazione non riuscita. Riprova.');
    else {
      toast('Operatore eliminato.');
      void caricaOperatori();
    }
  };

  const utentiVisibili = useMemo(() => cercaUtenti(utenti ?? [], q), [utenti, q]);
  const operatoriVisibili = useMemo(() => cercaOperatori(operatori ?? [], q), [operatori, q]);
  const campo = 'min-h-[44px] w-full rounded-md border border-line bg-white px-3 text-[14px] text-ink';

  return (
    <div>
      <TitoloPagina
        titolo="Utenti e operatori"
        sottotitolo="Due cose diverse: gli utenti accedono alla dashboard con la loro email, gli operatori sono i profili che compaiono sui manifesti e non hanno un login."
      />

      <label className="relative mb-6 block max-w-md">
        <span className="sr-only">Cerca per nome, email o telefono</span>
        <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint" />
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca per nome, email o telefono" className={`${campo} pl-9`} />
      </label>

      {!puoModificare && (
        <p className="mb-5 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900" role="status">
          <Lock className="mt-0.5 h-4 w-4 shrink-0" /> Utenti e operatori li gestisce il titolare o un amministratore dell’impresa.
        </p>
      )}

      {/* ---------------------------------------------------- Utenti */}
      <section className="mb-8" aria-label="Utenti">
        <h2 className="mb-1 flex items-center gap-2 font-display text-xl font-semibold text-ink"><Users className="h-5 w-5 text-bronze-600" /> Utenti</h2>
        <p className="mb-3 text-[13px] text-ink-soft">
          Account con accesso alla dashboard. <strong>Amministratore</strong>: gestisce dati, sedi e persone. <strong>Collaboratore</strong>: lavora su manifesti e cordogli.
        </p>

        {puoModificare && (
          <form onSubmit={invita} noValidate className="mb-4 grid gap-3 rounded-xl border border-line bg-card p-4 sm:grid-cols-[1fr_auto_auto]" aria-label="Invita un utente">
            <label className="block text-sm">
              <span className="mb-1 block font-medium text-ink">Email della persona da invitare</span>
              <input type="email" value={email} onChange={(e) => { setEmail(e.target.value); setErroreInvito(null); }} className={campo} autoComplete="off" placeholder="nome@agenzia.it" />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block font-medium text-ink">Ruolo</span>
              <select value={ruolo} onChange={(e) => setRuolo(e.target.value as typeof ruolo)} className={campo}>
                <option value="agency_staff">Collaboratore</option>
                <option value="agency_admin">Amministratore</option>
              </select>
            </label>
            <button type="submit" disabled={invio} className="flex min-h-[44px] items-center justify-center gap-2 self-end rounded-md bg-night-800 px-4 text-[13px] font-bold text-paper disabled:opacity-60">
              {invio ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus size={15} />} Invita
            </button>
            {erroreInvito && <p className="text-xs text-red-700 sm:col-span-3" role="alert">{erroreInvito}</p>}
          </form>
        )}

        {utenti === null ? (
          <div className="flex items-center gap-2 py-6 text-sm text-ink-soft"><Loader2 className="h-4 w-4 animate-spin" /> Carico gli utenti…</div>
        ) : errUtenti ? (
          <p className="rounded-lg border border-line bg-card p-4 text-sm text-ink-soft" role="status">{errUtenti}</p>
        ) : utentiVisibili.length === 0 ? (
          <p className="rounded-lg border border-dashed border-line bg-card p-6 text-center text-[13px] italic text-ink-faint">Nessun utente corrisponde.</p>
        ) : (
          <ul className="space-y-2" data-testid="elenco-utenti">
            {utentiVisibili.map((u) => (
              <li key={u.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-card p-3.5" data-testid="utente">
                <div className="min-w-0">
                  <p className="truncate text-[14px] font-semibold text-ink">{u.nome || u.email}</p>
                  {u.nome && <p className="truncate text-[12.5px] text-ink-soft">{u.email}</p>}
                  <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[11.5px]">
                    <span className="rounded-full bg-night-800 px-2 py-0.5 font-bold text-paper">{u.proprietario ? 'Titolare' : ETICHETTA_RUOLO[u.ruolo]}</span>
                    <span className={`rounded-full px-2 py-0.5 font-bold ${STILE_STATO[u.stato]}`}>{ETICHETTA_STATO[u.stato]}</span>
                  </p>
                </div>
                {puoModificare && !u.proprietario && (
                  <div className="flex flex-wrap gap-2">
                    {u.stato !== 'revocato' && (
                      <select
                        aria-label={`Ruolo di ${u.email}`}
                        value={u.ruolo}
                        onChange={(e) => void azioneUtente(u, 'ruolo', e.target.value)}
                        className="min-h-[40px] rounded-md border border-line bg-white px-2 text-[13px]"
                      >
                        <option value="agency_staff">Collaboratore</option>
                        <option value="agency_admin">Amministratore</option>
                      </select>
                    )}
                    {u.stato !== 'revocato' && (
                      <button onClick={() => void azioneUtente(u, 'revoca')} className="min-h-[40px] rounded-md border border-amber-400 px-3 text-[13px] font-semibold text-amber-900 hover:bg-amber-50">
                        Revoca
                      </button>
                    )}
                    <button onClick={() => void azioneUtente(u, 'elimina')} className="flex min-h-[40px] items-center gap-1.5 rounded-md border border-red-300 px-3 text-[13px] font-semibold text-red-700 hover:bg-red-50">
                      <Trash2 size={14} /> Elimina
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* ---------------------------------------------------- Operatori */}
      <section aria-label="Operatori">
        <div className="mb-1 flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 font-display text-xl font-semibold text-ink"><UserCheck className="h-5 w-5 text-bronze-600" /> Operatori</h2>
          {puoModificare && !mod && (
            <button onClick={() => { setTentato(false); setMod({ id: null, nome: '', telefono: '' }); }} className="flex min-h-[44px] items-center gap-1.5 rounded-md bg-night-800 px-4 text-[13px] font-bold text-paper">
              <Plus size={15} /> Aggiungi operatore
            </button>
          )}
        </div>
        <p className="mb-3 text-[13px] text-ink-soft">
          Profili operativi con nome e telefono, senza accesso. Si scelgono nella scheda «Operatori» dell’editor dei manifesti.
        </p>

        {mod && (
          <form onSubmit={salvaOperatore} noValidate className="mb-4 grid gap-3 rounded-xl border border-bronze-500 bg-card p-4 sm:grid-cols-2" aria-label={mod.id ? 'Modifica operatore' : 'Nuovo operatore'}>
            <label className="block text-sm">
              <span className="mb-1 block font-medium text-ink">Nome e cognome *</span>
              <input value={mod.nome} onChange={(e) => setMod({ ...mod, nome: e.target.value })} maxLength={80} className={campo} aria-invalid={tentato && !mod.nome.trim() ? true : undefined} />
              {tentato && !mod.nome.trim() && <span className="mt-1 block text-xs text-red-700">Indica il nome.</span>}
            </label>
            <label className="block text-sm">
              <span className="mb-1 block font-medium text-ink">Telefono</span>
              <input type="tel" value={mod.telefono} onChange={(e) => setMod({ ...mod, telefono: e.target.value })} className={campo} aria-invalid={tentato && !telefonoOk(mod.telefono) ? true : undefined} placeholder="333 123 4567" />
              {tentato && !telefonoOk(mod.telefono) && <span className="mt-1 block text-xs text-red-700">Numero di telefono non valido.</span>}
            </label>
            <div className="flex gap-2 sm:col-span-2">
              <button type="submit" className="min-h-[44px] rounded-md bg-night-800 px-4 text-[13px] font-bold text-paper">Salva operatore</button>
              <button type="button" onClick={() => setMod(null)} className="min-h-[44px] rounded-md border border-line px-4 text-[13px] font-semibold text-ink-soft">Annulla</button>
            </div>
          </form>
        )}

        {operatori === null ? (
          <div className="flex items-center gap-2 py-6 text-sm text-ink-soft"><Loader2 className="h-4 w-4 animate-spin" /> Carico gli operatori…</div>
        ) : operatoriVisibili.length === 0 ? (
          <p className="rounded-lg border border-dashed border-line bg-card p-6 text-center text-[13px] italic text-ink-faint" data-testid="nessun-operatore">
            {operatori.length === 0 ? 'Nessun operatore. Aggiungili per sceglierli sui manifesti.' : 'Nessun operatore corrisponde.'}
          </p>
        ) : (
          <ul className="space-y-2" data-testid="elenco-operatori">
            {operatoriVisibili.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-card p-3.5" data-testid="operatore">
                <div className="min-w-0">
                  <p className="truncate text-[14px] font-semibold text-ink">{o.nome}</p>
                  <p className="flex items-center gap-1.5 text-[12.5px] text-ink-soft">
                    <Phone size={12} /> {o.telefono || 'Nessun telefono'}
                    {!o.attivo && <span className="ml-2 rounded-full bg-gray-200 px-2 py-0.5 text-[11px] font-bold text-gray-700">Non attivo</span>}
                  </p>
                </div>
                {puoModificare && (
                  <div className="flex flex-wrap gap-2">
                    <button onClick={() => { setTentato(false); setMod({ id: o.id, nome: o.nome, telefono: o.telefono ?? '' }); }} className="flex min-h-[40px] items-center gap-1.5 rounded-md border border-line px-3 text-[13px] font-semibold text-ink-soft hover:border-bronze-500">
                      <Pencil size={14} /> Modifica
                    </button>
                    <button onClick={() => void attivaOperatore(o)} className="min-h-[40px] rounded-md border border-line px-3 text-[13px] font-semibold text-ink-soft hover:border-bronze-500">
                      {o.attivo ? 'Disattiva' : 'Riattiva'}
                    </button>
                    <button onClick={() => void eliminaOperatore(o)} className="flex min-h-[40px] items-center gap-1.5 rounded-md border border-red-300 px-3 text-[13px] font-semibold text-red-700 hover:bg-red-50">
                      <Trash2 size={14} /> Elimina
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
