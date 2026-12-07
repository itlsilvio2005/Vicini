# Vicini

Necrologi della provincia di Modena: le agenzie funebri approvate pubblicano i manifesti, chi li legge può
lasciare un pensiero alla famiglia (moderato prima della pubblicazione) o un omaggio simbolico. In più:
mappa dei luoghi, elenco informativo delle imprese, volontà e Nucleo per i privati, assistente con risposte
rapide e, con consenso, IA.

## Stack

- React 18 + TypeScript + Vite, Tailwind CSS 4, React Router 7, MapLibre (mappa), Tesseract.js (OCR dei manifesti, nel browser)
- Supabase (progetto **Vicini Web**, UE): database Postgres con RLS, accesso, storage foto, Edge Function `assistente`
- Vercel (progetto **vicini-th38**): sito statico + funzioni in `api/` (anteprime social, sitemap, robots)

## Avvio in locale

```bash
npm ci
cp .env.example .env    # inserire VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY
npm run dev             # http://localhost:3001
```

Senza `.env`, in sviluppo si vedono manifesti di esempio; in produzione la bacheca mostra un errore.

## Variabili d'ambiente (Vercel → Settings → Environment Variables, Production e Preview)

| Variabile | Serve a |
|---|---|
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | collegamento a Supabase (chiave pubblica) |
| `VITE_CONTATTO_EMAIL` | email mostrata in footer, privacy, termini, assistente |
| `VITE_REPERIBILITA` | numero 24h di Vicini (pulsante "Chiama 24h", footer, assistente). Vuoto = nascosto: impostarlo solo se verificato |
| `SITE_URL`, `VITE_PUBLIC_URL` | dominio definitivo (anteprime social, QR, sitemap). Senza, si usa il dominio Vercel |
| `VITE_ENABLE_GRUPPO_PENSIERI` | `true` riattiva il Gruppo Pensieri (spento per il pilota) |

Le `VITE_*` entrano solo con una nuova build: dopo averle cambiate fare **Redeploy**.

## Icone e schermata Home

`public/manifest.webmanifest` e le icone in `public/icone/` permettono di aggiungere il sito alla schermata Home
(serve anche alle notifiche su iPhone). I PNG si rigenerano con `node scripts/genera-icone.mjs`.

## Controlli

```bash
npm run typecheck       # TypeScript
npm run build           # build di produzione
npm test                # anteprime social, sitemap/robots, date dell'assistente e della cerimonia
npm run test:smoke      # Playwright: bacheca, manifesto, login, pagine pubbliche (Supabase finto)
```

La CI (`.github/workflows/ci.yml`) esegue tutto su ogni pull request, più il controllo che nessuna
credenziale demo finisca nel bundle e `npm audit`.

## Database

- `supabase/migrations/20261206200000_schema_base.sql`: **schema completo** (tabelle, funzioni, trigger, policy,
  permessi, bucket, job pianificati) com'è sul DB live dopo il Blocco 6. Il database si ricrea da qui:
  `bash supabase/tests/ricostruisci.sh` su un Postgres vuoto (lo fa anche la CI, job `database`).
- Modifiche future: nuove migrazioni in `supabase/migrations/`, con data successiva. Ogni tabella o funzione nuova
  va concessa esplicitamente ad `anon`/`authenticated` nella sua migrazione (dal Blocco 6 non c'è più nessun
  permesso automatico).
- Sul DB live le modifiche si applicano a mano nel **SQL Editor** di Supabase con il file `applica_bloccoN.sql`
  preparato per ogni blocco (transazione unica: se qualcosa fallisce non cambia nulla), poi il file di verifica.
- `supabase/tests/impronta.sql`: impronta dello schema (stessa query sul live e su una copia) per controllare che
  il repo e il DB coincidano.
- `supabase/migrazioni_storiche/`: le migrazioni fino al Blocco 6, solo come storia. Non rieseguirle.
- `supabase/CONFIGURAZIONE_PANNELLO.md`: ciò che vive solo nel pannello Supabase (Auth, segreti, Edge Functions).
- Scadenza dei manifesti: la bacheca mostra i funerali da ieri in poi; il link resta aperto; ogni notte (02:30 UTC)
  il job `vicini-archivia-manifesti` ritira quelli con funerale più vecchio di 30 giorni. Nessuna cancellazione.

## Edge Function `assistente`

Codice in `supabase/functions/assistente/index.ts`, istruzioni in `LEGGIMI.md`. Dopo ogni modifica va
ridistribuita (Supabase → Edge Functions). Se cambiano agenzie o reperibilità in `src/data.ts`:
`node scripts/genera-assistente.mjs`.

## Registro errori

Gli errori del browser in produzione vengono salvati nella tabella `errori_client` (senza dati personali,
30 giorni) e si leggono nell'area admin, in fondo alla pagina.
