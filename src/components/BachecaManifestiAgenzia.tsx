import { useState, useEffect } from 'react';
import { supabase, Manifesto, isSupabaseConfigured } from '../lib/supabase';
import { Plus, Edit2, Trash2, Loader2, AlertCircle, Camera, Zap, Image as ImageIcon } from 'lucide-react';
import { KitFamiglia } from './KitFamiglia';
import { DialogoPubblicazione } from './editor/DialogoPubblicazione';
import { FormManifesto } from './editor/EditorManifesto';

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
    <p className="mt-3 rounded-lg bg-stone-50 px-3 py-2 text-sm text-gray-600" data-testid="statistiche-manifesto">
      <span className="font-semibold text-gray-800">Visite:</span> {voci.join(' · ')}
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
    <div className="bg-white rounded-xl shadow-sm p-6 sm:p-8" data-testid="primi-passi">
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
      <button onClick={onCrea} className="mt-6 px-6 py-3 bg-bronze-500 text-white rounded-lg font-medium hover:bg-bronze-600">
        Crea il primo manifesto
      </button>
    </div>
  );
}

export function BachecaManifestiAgenzia({ agenziaId }: Props) {
  const [manifesti, setManifesti] = useState<Manifesto[]>([]);
  const [caricamento, setCaricamento] = useState(true);
  const [errore, setErrore] = useState<string | null>(null);
  const [mostraForm, setMostraForm] = useState(false);
  const [manifestoEdit, setManifestoEdit] = useState<Manifesto | null>(null);
  const [daPubblicare, setDaPubblicare] = useState<Manifesto | null>(null);
  const [statistiche, setStatistiche] = useState<Record<string, StatisticheManifesto>>({});

  useEffect(() => {
    caricaManifesti();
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

  const handleElimina = async (id: string) => {
    if (!confirm('Sei sicuro di voler eliminare questo manifesto?')) return;
    const { error } = await supabase.from('manifesti').delete().eq('id', id);
    if (error) {
      alert('Errore durante l\'eliminazione');
    } else {
      setManifesti(manifesti.filter((m) => m.id !== id));
    }
  };

  // Pubblicazione: solo da azione esplicita + finestra di conferma (DialogoPubblicazione).
  const handlePubblicato = (aggiornato: Manifesto) => {
    setManifesti((prev) => prev.map((m) => (m.id === aggiornato.id ? aggiornato : m)));
    setDaPubblicare(null);
  };

  const handleRitira = async (manifesto: Manifesto) => {
    if (!confirm(`Ritirare il manifesto di ${manifesto.nome_defunto}? Tornerà in bozza e non sarà più visibile al pubblico.`)) return;
    const { error } = await supabase.from('manifesti').update({ pubblicato: false }).eq('id', manifesto.id);
    if (error) {
      alert('Errore durante il ritiro: ' + error.message);
    } else {
      setManifesti((prev) => prev.map((m) => (m.id === manifesto.id ? { ...m, pubblicato: false } : m)));
    }
  };

  // Archiviato: il link resta leggibile per 12 mesi dal funerale. Su richiesta della famiglia
  // l'agenzia lo toglie anche dal link (archiviato_il torna vuoto: diventa una bozza invisibile).
  const handleTogliDalLink = async (manifesto: Manifesto) => {
    if (!confirm(`Togliere il manifesto di ${manifesto.nome_defunto} anche dal link pubblico? Chi apre il link vedrà «Manifesto non più disponibile».`)) return;
    const { error } = await supabase.from('manifesti').update({ archiviato_il: null }).eq('id', manifesto.id);
    if (error) {
      alert('Operazione non riuscita: ' + error.message);
    } else {
      setManifesti((prev) => prev.map((m) => (m.id === manifesto.id ? { ...m, archiviato_il: null } : m)));
    }
  };

  if (caricamento) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="animate-spin w-8 h-8 text-bronze-500" />
      </div>
    );
  }

  if (errore) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="max-w-md w-full bg-red-50 border border-red-200 rounded-lg p-6">
          <div className="flex items-center gap-3 mb-3">
            <AlertCircle className="w-6 h-6 text-red-600" />
            <h3 className="text-lg font-semibold text-red-900">Errore</h3>
          </div>
          <p className="text-red-700 mb-4">{errore}</p>
          <button
            onClick={caricaManifesti}
            className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors"
          >
            Riprova
          </button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap justify-between items-center gap-3 mb-6">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">Bacheca Manifesti</h2>
          <p className="text-sm text-gray-500">Carica un manifesto compilando i campi rapidi oppure scansionando una foto.</p>
        </div>
        <button
          onClick={() => {
            setManifestoEdit(null);
            setMostraForm(true);
          }}
          className="flex items-center gap-2 px-4 py-2.5 bg-bronze-500 text-white rounded-lg font-medium hover:bg-bronze-600 shadow-sm"
        >
          <Plus className="w-5 h-5" />
          Nuovo Manifesto Rapido
        </button>
      </div>

      {manifesti.length === 0 ? (
        <PrimiPassi onCrea={() => setMostraForm(true)} />
      ) : (
        <div className="grid gap-4">
          {manifesti.map((manifesto) => (
            <div key={manifesto.id} className="bg-white rounded-xl shadow-sm p-6 border border-gray-100">
              <div className="flex justify-between items-start gap-4 mb-4">
                <div className="flex items-center gap-4">
                  {(manifesto as any).foto_url ? (
                    <img
                      src={(manifesto as any).foto_url}
                      alt={manifesto.nome_defunto}
                      className="w-16 h-20 object-cover rounded-lg border border-bronze-300 shadow-sm shrink-0"
                    />
                  ) : (
                    <div className="w-16 h-20 rounded-lg bg-stone-100 border border-stone-200 flex items-center justify-center text-stone-400 shrink-0">
                      <ImageIcon className="w-6 h-6" />
                    </div>
                  )}
                  <div>
                    <h3 className="text-xl font-bold text-gray-900">{manifesto.nome_defunto}</h3>
                    <p className="text-gray-600">
                      {manifesto.anni ? `${manifesto.anni} anni · ` : ''}{manifesto.comune} · {manifesto.rito}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <span
                    className={`px-3 py-1 rounded-lg text-sm font-semibold ${
                      manifesto.pubblicato ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    {manifesto.pubblicato
                      ? 'Pubblicato'
                      : manifesto.archiviato_il
                        ? `Archiviato il ${new Date(manifesto.archiviato_il).toLocaleDateString('it-IT')} · link attivo per 12 mesi dal funerale`
                        : 'Bozza'}
                  </span>
                  {manifesto.pubblicato ? (
                    <button
                      onClick={() => void handleRitira(manifesto)}
                      className="px-3 py-1 rounded-lg text-sm font-medium border border-gray-300 text-gray-700 hover:bg-gray-50"
                    >
                      Ritira
                    </button>
                  ) : manifesto.archiviato_il ? (
                    <button
                      onClick={() => void handleTogliDalLink(manifesto)}
                      className="px-3 py-1 rounded-lg text-sm font-medium border border-gray-300 text-gray-700 hover:bg-gray-50"
                    >
                      Togli dal link
                    </button>
                  ) : (
                    <button
                      onClick={() => setDaPubblicare(manifesto)}
                      className="px-3 py-1.5 rounded-lg text-sm font-bold bg-night-800 text-paper hover:bg-night-700"
                    >
                      Pubblica manifesto
                    </button>
                  )}
                  <button
                    onClick={() => {
                      setManifestoEdit(manifesto);
                      setMostraForm(true);
                    }}
                    className="p-2 text-gray-600 hover:text-bronze-600"
                    title="Modifica"
                  >
                    <Edit2 className="w-5 h-5" />
                  </button>
                  <button
                    onClick={() => handleElimina(manifesto.id)}
                    className="p-2 text-gray-600 hover:text-red-600"
                    title="Elimina"
                  >
                    <Trash2 className="w-5 h-5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
                <div>
                  <p className="text-gray-500">Data Morte</p>
                  <p className="font-medium">{manifesto.data_morte || 'Non specificata'}</p>
                </div>
                <div>
                  <p className="text-gray-500">Funerale</p>
                  <p className="font-medium">
                    {manifesto.funerale_giorno
                      ? `${manifesto.funerale_giorno}${manifesto.funerale_ora ? ` ore ${manifesto.funerale_ora}` : ''}`
                      : 'Non programmato'}
                  </p>
                </div>
                <div>
                  <p className="text-gray-500">Commiato</p>
                  <p className="font-medium">{manifesto.commiato_tipo || 'Non specificato'}</p>
                </div>
              </div>

              <div className="mt-4 pt-4 border-t border-gray-100 flex gap-4 text-sm text-gray-500">
                <span>Creato: {new Date(manifesto.created_at).toLocaleDateString('it-IT')}</span>
                <span>Aggiornato: {new Date(manifesto.updated_at).toLocaleDateString('it-IT')}</span>
              </div>

              <RigaStatistiche s={statistiche[manifesto.id]} pubblicato={!!manifesto.pubblicato} />

              <KitFamiglia
                manifestoId={manifesto.id}
                nomeDefunto={manifesto.nome_defunto}
                pubblicato={manifesto.pubblicato}
              />
            </div>
          ))}
        </div>
      )}

      {daPubblicare && (
        <DialogoPubblicazione
          manifesto={daPubblicare}
          onPubblicato={handlePubblicato}
          onAnnulla={() => setDaPubblicare(null)}
        />
      )}

      {mostraForm && (
        <FormManifesto
          agenziaId={agenziaId}
          manifesto={manifestoEdit}
          onSalvato={() => {
            setMostraForm(false);
            setManifestoEdit(null);
            caricaManifesti();
          }}
          onAnnullato={() => {
            setMostraForm(false);
            setManifestoEdit(null);
          }}
        />
      )}
    </div>
  );
}

