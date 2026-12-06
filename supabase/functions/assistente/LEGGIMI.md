# Assistente con IA — messa in funzione

1. **Contatore giornaliero**: già nel database (tabella `assistente_uso` e funzione `assistente_conta` in `supabase/migrations/20261206200000_schema_base.sql`).
2. **Chiave API**: Gemini (gratuito, predefinito): chiave da aistudio.google.com. Oppure Claude: chiave su console.anthropic.com con limite di spesa mensile.
3. **Segreti** (Supabase → Edge Functions → Secrets):
   - `GEMINI_API_KEY` oppure `ANTHROPIC_API_KEY` = la chiave (obbligatorio; se ci sono entrambe vale Gemini)
   - `ORIGINI_AMMESSE` = `https://IL-TUO-DOMINIO` (consigliato; più indirizzi separati da virgola)
   - `ASSISTENTE_MAX_GIORNO` = `150` (tetto di domande al giorno; opzionale)
   - `ASSISTENTE_MODELLO` = `gemini-2.5-flash` o `claude-haiku-5-5` (opzionale)
4. **Funzione**: Edge Functions → Create → nome esatto `assistente` → incolla `index.ts` → Deploy.
   Lascia attiva la verifica JWT (il sito invia la chiave pubblica).
5. Se cambi agenzie o listino in `src/data.ts`: `node scripts/genera-assistente.mjs` e ridistribuisci la funzione.

Senza questi passi il sito funziona lo stesso con le risposte rapide: l'IA parte solo se la funzione risponde
e il visitatore ha dato il consenso. Prima di attivarla aggiorna l'informativa privacy (le domande vanno a Google o Anthropic; nel piano gratuito di Google i testi possono essere usati dal fornitore: il sito lo dice nel consenso).
