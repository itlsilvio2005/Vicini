# Avvisi per comune — messa in funzione (Blocco 10)

1. **Database**: `supabase/migrations/20261207160000_blocco10_avvisi.sql` (sul live: `applica_blocco10.sql` nel SQL Editor,
   poi `verifica_blocco10.sql`).
2. **Funzione**: nome esatto `avvisi`, file `index.ts` e `webpush.ts`, **verifica JWT disattivata** (come `assistente`:
   il sito usa la chiave pubblica). Nessuna libreria esterna: la cifratura usa Web Crypto.
3. **Chiavi VAPID**: nessun passo manuale. Al primo uso la funzione le genera e le salva in `riservato.segreti`
   (`vapid_pubblica`, `vapid_privata`). Non cancellarle: chi è già iscritto smetterebbe di ricevere gli avvisi.
4. **Segreti facoltativi** (Edge Functions → Secrets):
   - `ORIGINI_AMMESSE` = dominio del sito (come per l'assistente)
   - `AVVISI_SOGGETTO` = `mailto:indirizzo@dominio.it` o `https://dominio.it` (contatto che i servizi push mostrano in
     caso di problemi; senza, si usa l'indirizzo Vercel di produzione)
5. **Quando parte**: subito dopo che un'agenzia pubblica un manifesto, il sito chiama `{ "azione": "invia" }`. Ogni manifesto
   viene avvisato una sola volta (tabella `avvisi_invii`), solo se pubblicato nelle ultime 48 ore e con il funerale non
   ancora passato.

Prova: attiva gli avvisi per un comune da un telefono (su iPhone prima "Aggiungi alla schermata Home"), pubblica un
manifesto di prova in quel comune e controlla `select * from avvisi_invii order by prenotato_il desc limit 5;`.
