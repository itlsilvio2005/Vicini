import { useEffect, useMemo, useState } from 'react';
import { CalendarHeart, CheckCircle2, Loader2, Plus } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { dataInLettere } from '../../lib/dataFunerale';
import { datiDaRiga, type DatiEditor } from '../../lib/editorManifesto';
import { etichettaAnniversario, prossimiAnniversari, quandoAnniversario, type Anniversario, type RigaAnniversario } from '../../lib/anniversari';
import { TitoloPagina } from '../gestionale/ui';

const COLONNE =
  'id, nome_defunto, nome, cognome, nome_visualizzato, foto_url, comune, data_nascita, data_morte, tipo_avviso, created_at';

type Riga = RigaAnniversario & { foto_url?: string | null; comune?: string | null };

/** Bozza di manifesto di anniversario: nome, foto, comune e date dal manifesto originale; tutto il resto resta vuoto. */
export function bozzaAnniversario(riga: Riga): DatiEditor {
  return { ...datiDaRiga(riga), tipo_avviso: 'Anniversario' };
}

export function AnniversariAgenzia({ agenziaId, onCrea }: { agenziaId: string; onCrea: (iniziale: DatiEditor) => void }) {
  const [righe, setRighe] = useState<Riga[] | null>(null);
  const [errore, setErrore] = useState(false);

  useEffect(() => {
    let annullato = false;
    void (async () => {
      const { data, error } = await supabase.from('manifesti').select(COLONNE).eq('agenzia_id', agenziaId).limit(2000);
      if (annullato) return;
      setErrore(!!error);
      setRighe(error ? [] : ((data ?? []) as unknown as Riga[]));
    })();
    return () => {
      annullato = true;
    };
  }, [agenziaId]);

  const lista: Anniversario<Riga>[] = useMemo(() => (righe ? prossimiAnniversari(righe) : []), [righe]);

  return (
    <div>
      <TitoloPagina titolo="Prossimi anniversari" sottotitolo="I decessi dei tuoi manifesti che ricorrono nei prossimi 30 giorni." />
      {righe === null ? (
        <Loader2 className="h-6 w-6 animate-spin text-ink-faint" />
      ) : errore ? (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-[13.5px] text-red-800">Impossibile caricare i manifesti. Riprova tra poco.</p>
      ) : lista.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line bg-card p-8 text-center" data-testid="anniversari-vuoto">
          <CalendarHeart className="mx-auto h-8 w-8 text-bronze-500" />
          <p className="mt-3 font-display text-xl font-semibold text-ink">Nessun anniversario nei prossimi 30 giorni</p>
          <p className="mx-auto mt-1 max-w-md text-[13.5px] text-ink-soft">
            Qui compaiono i defunti dei tuoi manifesti la cui data di decesso ricorre a breve. Si basa sulla data di decesso scritta nel manifesto: i manifesti senza data leggibile non compaiono.
          </p>
        </div>
      ) : (
        <ul className="space-y-3" data-testid="elenco-anniversari">
          {lista.map((a) => (
            <li key={a.riga.id} className="flex flex-col gap-3 rounded-xl border border-line bg-card p-4 sm:flex-row sm:items-center" data-testid="anniversario">
              {a.riga.foto_url ? (
                <img src={a.riga.foto_url} alt="" loading="lazy" className="h-14 w-14 flex-none rounded-full object-cover" />
              ) : (
                <span className="grid h-14 w-14 flex-none place-items-center rounded-full bg-paper-deep text-[18px] font-semibold text-ink-soft" aria-hidden>
                  {a.riga.nome_defunto.slice(0, 1).toUpperCase()}
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className="break-words text-[15px] font-semibold text-ink">{a.riga.nome_defunto}</p>
                <p className="text-[12.5px] text-ink-soft">
                  {etichettaAnniversario(a.anni)} · {dataInLettere(a.prossima)} · <strong>{quandoAnniversario(a.giorni)}</strong>
                </p>
                <p className="text-[12px] text-ink-faint">Decesso: {dataInLettere(a.mortoIl)}</p>
              </div>
              {a.giaCreato ? (
                <span className="flex items-center gap-1.5 text-[12.5px] font-semibold text-emerald-700">
                  <CheckCircle2 size={14} /> Avviso già creato
                </span>
              ) : (
                <button
                  onClick={() => onCrea(bozzaAnniversario(a.riga))}
                  className="flex min-h-[44px] items-center justify-center gap-2 rounded-md bg-night-800 px-4 text-[13px] font-semibold text-paper hover:bg-night-700"
                >
                  <Plus size={14} /> Crea manifesto anniversario
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-4 text-[12px] text-ink-faint">Il manifesto di anniversario si apre in bozza con nome, foto e date: non viene pubblicato finché non lo confermi tu.</p>
    </div>
  );
}
