import { useCallback, useEffect, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { Building2, ClipboardList, Gauge, Home, Inbox, Loader2, ShieldCheck, TrendingUp, UserPlus } from 'lucide-react';
import { useAuth } from '../../lib/auth';
import { supabase } from '../../lib/supabase';
import { ShellGestionale, type GruppoMenu } from '../gestionale/ShellGestionale';
import type { RisultatoRicerca } from '../gestionale/RicercaRapida';
import { AdminDashboard } from '../AdminDashboard';
import { AgenzieAdmin, AuditAdmin, ModerazioneAdmin, PanoramicaAdmin, RichiesteAdmin } from './SezioniAdmin';
import { AccreditamentiAdmin } from './AccreditamentiAdmin';

export const SEZIONI_ADMIN = ['panoramica', 'andamento', 'accreditamenti', 'agenzie', 'moderazione', 'richieste', 'audit'] as const;
type SezioneAdmin = (typeof SEZIONI_ADMIN)[number];
const valida = (s: string | undefined): SezioneAdmin =>
  (SEZIONI_ADMIN as readonly string[]).includes(s ?? '') ? (s as SezioneAdmin) : 'panoramica';

/**
 * Area del super-admin di Vicini. L'accesso si decide nel database
 * (riservato.super_admin, letto con sono_super_admin()): il ruolo del profilo
 * non basta. Ogni funzione admin ricontrolla comunque is_admin().
 */
export function AreaAdmin() {
  const { utente, logout, caricamento } = useAuth();
  const navigate = useNavigate();
  const { sezione: param } = useParams();
  const sezione = valida(param);
  const [autorizzato, setAutorizzato] = useState<boolean | null>(null);
  const [contatori, setContatori] = useState({ attesa: 0, richieste: 0, accreditamenti: 0 });

  useEffect(() => {
    if (caricamento || !utente) return;
    let annullato = false;
    void supabase.rpc('sono_super_admin').then(({ data, error }) => {
      if (!annullato) setAutorizzato(!error && data === true);
    });
    return () => {
      annullato = true;
    };
  }, [utente, caricamento]);

  const aggiornaContatori = useCallback(async () => {
    const [{ data }, acc] = await Promise.all([supabase.rpc('admin_panoramica'), supabase.rpc('admin_accreditamenti_nuovi')]);
    // Se lo SQL del blocco 20 non è ancora applicato la seconda chiamata fallisce: contatore a 0.
    const accreditamenti = !acc.error && typeof acc.data === 'number' ? acc.data : 0;
    if (data && typeof data === 'object' && !Array.isArray(data)) {
      const d = data as { agenzie_in_attesa?: number; richieste_aperte?: number };
      setContatori({ attesa: Number(d.agenzie_in_attesa ?? 0), richieste: Number(d.richieste_aperte ?? 0), accreditamenti });
    } else {
      setContatori((c) => ({ ...c, accreditamenti }));
    }
  }, []);
  useEffect(() => {
    if (autorizzato) void aggiornaContatori();
  }, [autorizzato, sezione, aggiornaContatori]);

  const vai = useCallback((s: string) => navigate(valida(s) === 'panoramica' ? '/admin' : `/admin/${valida(s)}`), [navigate]);

  const caricaRicerca = useCallback(async (): Promise<RisultatoRicerca[]> => {
    const { data } = await supabase.rpc('admin_agenzie');
    return ((data ?? []) as { utente_id: string; nome_agenzia: string | null; nome_completo: string | null; email: string; stato: string }[]).map((r) => ({
      id: r.utente_id,
      gruppo: 'Agenzie',
      titolo: r.nome_agenzia || r.nome_completo || r.email,
      dettaglio: `${r.email} · ${r.stato.replace('_', ' ')}`,
      icona: <Building2 size={15} />,
      azione: () => vai('agenzie'),
    }));
  }, [vai]);

  if (caricamento) return null;
  if (!utente) return <Navigate to="/login" replace />;
  if (autorizzato === null) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-bronze-500" />
      </div>
    );
  }
  if (!autorizzato) return <Navigate to="/bacheca" replace />;

  const gruppi: GruppoMenu[] = [
    {
      titolo: 'Piattaforma',
      voci: [
        { id: 'panoramica', etichetta: 'Panoramica', icona: <Gauge size={18} /> },
        { id: 'andamento', etichetta: 'Andamento agenzie', icona: <TrendingUp size={18} /> },
      ],
    },
    {
      titolo: 'Gestione',
      voci: [
        { id: 'accreditamenti', etichetta: 'Accreditamenti', icona: <UserPlus size={18} />, badge: contatori.accreditamenti },
        { id: 'agenzie', etichetta: 'Agenzie', icona: <Building2 size={18} />, badge: contatori.attesa },
        { id: 'moderazione', etichetta: 'Moderazione', icona: <ShieldCheck size={18} /> },
        { id: 'richieste', etichetta: 'Richieste e supporto', icona: <Inbox size={18} />, badge: contatori.richieste },
      ],
    },
    { titolo: 'Controllo', voci: [{ id: 'audit', etichetta: 'Audit e log errori', icona: <ClipboardList size={18} /> }] },
  ];

  const comandi: RisultatoRicerca[] = gruppi.flatMap((g) =>
    g.voci.map((v) => ({ id: `vai-${v.id}`, gruppo: 'Vai a', titolo: v.etichetta, dettaglio: g.titolo, icona: v.icona, azione: () => vai(v.id) })),
  );

  const esci = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <ShellGestionale
      marchio={{ nome: 'Amministrazione', nota: 'Super-admin' }}
      etichettaArea="Super-admin"
      gruppi={gruppi}
      attiva={sezione}
      onNaviga={vai}
      comandi={comandi}
      caricaRicerca={caricaRicerca}
      segnapostoRicerca="Cerca agenzie, sezioni…"
      campanella={{
        titolo: 'Da gestire',
        vuoto: 'Niente in sospeso.',
        avvisi: [
          ...(contatori.accreditamenti > 0
            ? [{ id: 'accreditamenti', testo: contatori.accreditamenti === 1 ? '1 nuova richiesta di accreditamento' : `${contatori.accreditamenti} nuove richieste di accreditamento`, azione: () => vai('accreditamenti') }]
            : []),
          ...(contatori.attesa > 0
            ? [{ id: 'attesa', testo: `${contatori.attesa} agenzie da approvare`, azione: () => vai('agenzie') }]
            : []),
          ...(contatori.richieste > 0
            ? [{ id: 'richieste', testo: `${contatori.richieste} richieste aperte`, azione: () => vai('richieste') }]
            : []),
        ],
      }}
      email={utente.email}
      vociUtente={[
        { etichetta: 'Sito pubblico', icona: <Home size={15} />, azione: () => navigate('/bacheca') },
      ]}
      onEsci={() => void esci()}
    >
      {sezione === 'panoramica' && <PanoramicaAdmin onNaviga={vai} />}
      {sezione === 'andamento' && <AdminDashboard />}
      {sezione === 'accreditamenti' && <AccreditamentiAdmin onNaviga={vai} onCambio={() => void aggiornaContatori()} />}
      {sezione === 'agenzie' && <AgenzieAdmin />}
      {sezione === 'moderazione' && <ModerazioneAdmin />}
      {sezione === 'richieste' && <RichiesteAdmin />}
      {sezione === 'audit' && <AuditAdmin />}
    </ShellGestionale>
  );
}
