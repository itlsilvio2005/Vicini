# Migliora forma con AI — messa in funzione

Usata dall'editor manifesti (scheda «Testi»). Corregge solo ortografia, grammatica e punteggiatura di un testo già scritto.

1. **Segreti**: gli stessi dell'assistente (`GEMINI_API_KEY` oppure `ANTHROPIC_API_KEY`, `ORIGINI_AMMESSE`). Opzionale: `MIGLIORA_MODELLO`.
2. **Funzione**: nome esatto `migliora-testo`, file `index.ts`, **verifica JWT attiva** (`verify_jwt: true`).
3. Sicurezze: risponde solo a utenti loggati che sono agenzie approvate (`e_agenzia_approvata()`), 30 richieste/ora per utente, testo da 10 a 4000 caratteri.
4. Il sito scarta comunque ogni proposta che contenga numeri o nomi propri assenti dal testo originale.
5. Il testo va a Google (Gemini) o Anthropic: è citato nell'informativa privacy.
