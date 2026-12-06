# Configurazione che sta nel pannello Supabase (non nel repo)

Lo schema del database si ricrea da `supabase/migrations/`. Queste cose invece vivono solo nel
pannello di Supabase: se si crea un progetto nuovo vanno rifatte a mano.

| Dove | Cosa | Stato al 6 dicembre 2026 |
|---|---|---|
| Database | Estensione `pg_cron` attiva | attiva (i job sono nello schema base) |
| Database | Segreto per l'hash degli IP: riga `sale_ip` in `riservato.segreti` | presente; su un DB nuovo: `insert into riservato.segreti values ('sale_ip', encode(extensions.gen_random_bytes(32), 'hex'));` |
| Authentication → Providers | Email/password | da controllare nel pannello |
| Authentication → URL Configuration | Site URL e Redirect URLs del dominio di produzione | da controllare nel pannello |
| Authentication → Email Templates | Testi delle email di conferma/recupero | da controllare nel pannello |
| Authentication → Password security | Protezione password trapelate | **spenta** (avviso del linter Supabase) |
| Edge Functions | `assistente` (codice in `supabase/functions/assistente/`), verifica JWT **spenta** | v5 |
| Edge Functions → Secrets | `GEMINI_API_KEY` o `ANTHROPIC_API_KEY`, `ORIGINI_AMMESSE`, `ASSISTENTE_MAX_GIORNO`, `ASSISTENTE_MODELLO` | solo i nomi qui, mai i valori |
| Edge Functions | `swift-processor` e `Assistent`: vecchie funzioni sostituite da una risposta 410 (Blocco 1) | da cancellare dal pannello |
| Realtime | La tabella `notifiche_nucleo` **non** è nella pubblicazione `supabase_realtime`: le notifiche arrivano al ricaricamento della pagina, non in diretta | così oggi |
| Storage | I 3 bucket e le loro policy | nello schema base |
