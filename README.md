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
| `SITE_URL`, `VITE_PUBLIC_URL` | dominio definitivo (anteprime social, QR, sitemap). Senza, si usa il dominio Vercel |
| `VITE_ENABLE_GRUPPO_PENSIERI` | `true` riattiva il Gruppo Pensieri (spento per il pilota) |

Le `VITE_*` entrano solo con una nuova build: dopo averle cambiate fare **Redeploy**.

## Controlli

```bash
npm run typecheck       # TypeScript
npm run build           # build di produzione
npm test                # anteprime social, sitemap/robots, date dell'assistente
npm run test:smoke      # Playwright: bacheca, manifesto, login, pagine pubbliche (Supabase finto)
```

La CI (`.github/workflows/ci.yml`) esegue tutto su ogni pull request, più il controllo che nessuna
credenziale demo finisca nel bundle e `npm audit`.

## Database

- `supabase/migrations/`: modifiche allo schema in ordine di data. Lo schema di partenza non è ancora nel repo
  (il database non si può ricreare da zero da qui: lavoro previsto).
- Le modifiche si applicano a mano nel **SQL Editor** di Supabase con il file `applica_bloccoN.sql`
  preparato per ogni blocco di lavoro (transazione unica: se qualcosa fallisce non cambia nulla), poi si lancia
  il relativo file di verifica.
- `supabase/proposals/`: vecchi script già applicati o superati, tenuti come riferimento. Non rieseguirli.

## Edge Function `assistente`

Codice in `supabase/functions/assistente/index.ts`, istruzioni in `LEGGIMI.md`. Dopo ogni modifica va
ridistribuita (Supabase → Edge Functions). Se cambiano agenzie o reperibilità in `src/data.ts`:
`node scripts/genera-assistente.mjs`.

## Registro errori

Gli errori del browser in produzione vengono salvati nella tabella `errori_client` (senza dati personali,
30 giorni) e si leggono nell'area admin, in fondo alla pagina.
