import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2, Trash2 } from 'lucide-react';
import { Modal, ModalHeader, useToast } from '../lib';
import { useAuth } from '../lib/auth';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { EMAIL_CONTATTO } from '../data';

export const PAROLA_CONFERMA = 'ELIMINA';

/** Messaggio leggibile dall'errore della RPC elimina_mio_account. */
export function messaggioEliminazione(msg: string): string {
  if (/agenzi|amministrat/i.test(msg)) return msg;
  if (/function .* does not exist|Could not find the function/i.test(msg)) {
    return `La cancellazione automatica non è ancora attiva. Scrivi a ${EMAIL_CONTATTO} e cancelliamo noi l’account entro 30 giorni.`;
  }
  return 'Non è stato possibile eliminare l’account. Riprova o scrivi a ' + EMAIL_CONTATTO + '.';
}

/**
 * «Elimina il mio account» nell'area privata (diritto alla cancellazione, art. 17 GDPR).
 * Cancella l'account e, a cascata nel database, volontà, nucleo, codice personale e avvisi.
 * I pensieri già pubblicati restano senza collegamento all'account (come scritto nell'informativa).
 */
export function EliminaAccount() {
  const { utente, logout } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [aperto, setAperto] = useState(false);
  const [parola, setParola] = useState('');
  const [invio, setInvio] = useState(false);
  const [errore, setErrore] = useState('');

  if (!utente || utente.ruolo !== 'privato') return null;

  const chiudi = () => {
    setAperto(false);
    setParola('');
    setErrore('');
  };

  const elimina = async () => {
    if (parola.trim().toUpperCase() !== PAROLA_CONFERMA) return;
    setInvio(true);
    setErrore('');
    if (isSupabaseConfigured()) {
      const { error } = await supabase.rpc('elimina_mio_account');
      if (error) {
        setInvio(false);
        setErrore(messaggioEliminazione(String(error.message || '')));
        return;
      }
    }
    for (const k of ['vicini_volonta_v2', 'vicini_nucleo_v2']) {
      try {
        localStorage.removeItem(k);
      } catch {
        /* ignora */
      }
    }
    await logout().catch(() => undefined);
    setInvio(false);
    chiudi();
    toast('Il tuo account e i dati collegati sono stati eliminati.');
    navigate('/bacheca');
  };

  return (
    <section aria-labelledby="titolo-elimina-account" className="mt-12 rounded-xl border border-line bg-card p-6" data-testid="elimina-account">
      <h3 id="titolo-elimina-account" className="font-display text-xl font-semibold text-ink">Il tuo account</h3>
      <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">
        Puoi eliminare in qualsiasi momento il tuo account. Verranno cancellati email, nome, volontà, elenco del Nucleo, codice
        personale e avvisi. I pensieri che hai già lasciato su un manifesto restano, senza collegamento al tuo account: per
        toglierli scrivi a{' '}
        <a href={`mailto:${EMAIL_CONTATTO}`} className="underline">
          {EMAIL_CONTATTO}
        </a>
        .
      </p>
      <button
        type="button"
        onClick={() => setAperto(true)}
        className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-md border border-red-300 px-4 text-[13.5px] font-semibold text-red-700 transition hover:bg-red-50"
      >
        <Trash2 size={15} /> Elimina il mio account
      </button>

      <Modal open={aperto} onClose={chiudi} labelledBy="titolo-conferma-elimina">
        <ModalHeader id="titolo-conferma-elimina" onClose={chiudi} title="Eliminare l’account?" sub="L’operazione è definitiva e non si può annullare." />
        <div className="space-y-4 px-6 py-5">
          <label htmlFor="conferma-elimina" className="block text-[13px] text-ink-soft">
            Per confermare scrivi <strong className="text-ink">{PAROLA_CONFERMA}</strong>
          </label>
          <input
            id="conferma-elimina"
            value={parola}
            onChange={(e) => setParola(e.target.value)}
            autoComplete="off"
            className="w-full rounded-md border border-line bg-card px-3 py-2.5 text-sm"
          />
          {errore && (
            <p role="alert" className="text-sm text-red-700">
              {errore}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={chiudi} className="min-h-[44px] rounded-md border border-line px-4 text-sm font-semibold text-ink">
              Annulla
            </button>
            <button
              type="button"
              onClick={elimina}
              disabled={invio || parola.trim().toUpperCase() !== PAROLA_CONFERMA}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-red-700 px-4 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              {invio ? <Loader2 size={15} className="animate-spin" /> : <Trash2 size={15} />} Elimina definitivamente
            </button>
          </div>
        </div>
      </Modal>
    </section>
  );
}
