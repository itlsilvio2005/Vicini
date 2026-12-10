# Pulizia e conservazione dei dati — messa in funzione (Blocco 19)

1. **Database**: `supabase/migrations/20261210100000_blocco19_privacy_conservazione.sql`. Sul live si usa
   `applica_blocco19.sql` nel SQL Editor (contiene anche l'indirizzo del progetto), poi `verifica_blocco19.sql`.
   La Parte B della migration è **distruttiva** (tabelle e colonne tolte): va applicata solo dopo il merge del sito.
2. **Funzione**: nome esatto `pulizia`, file `index.ts`, **verifica JWT disattivata**. La protegge l'intestazione
   `x-pulizia`, che deve coincidere con `riservato.segreti.pulizia` (generato dalla migration): chi non lo conosce riceve 403.
3. **Chi la chiama**: il job `vicini-pulizia-file` (ogni notte alle 3:45 UTC) tramite `pg_net`. Se `pg_net` o
   `riservato.segreti.url_progetto` mancavano quando è stata applicata la migration, il job non esiste: rilancia il
   blocco `do $$ … $$` finale della Parte A dopo averli aggiunti.
4. **Cosa fa**:
   - toglie dal bucket i file in `riservato.file_da_eliminare` (foto dei manifesti scaduti o cancellati, file orfani da
     più di 2 giorni), a gruppi di 200, e registra l'esito;
   - manda l'avviso agli account privati inattivi da 23 mesi. L'account viene cancellato dalla pulizia notturna solo
     30 giorni dopo un avviso **consegnato**.
5. **Segreti** (Edge Functions → Secrets), solo per gli avvisi di inattività:
   - `RESEND_API_KEY` — chiave Resend
   - `EMAIL_MITTENTE` — es. `Vicini <avvisi@dominio.it>` (dominio verificato su Resend)
   - `SITO_URL` — es. `https://www.dominio.it`
   Senza questi tre segreti nessun avviso parte e quindi **nessun account inattivo viene cancellato**.

Prova: `select public.pulizia_conservazione();` nel SQL Editor (restituisce i conteggi), poi
`select bucket, percorso, tentativi, ultimo_errore from riservato.file_da_eliminare order by creato_il desc limit 20;`
dopo la notte (i file tolti con successo spariscono dalla coda).
