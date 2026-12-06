// Feature flag letti a build time da Vite (variabili VITE_*).
// Valore assente o diverso da "true" = funzione spenta.

/**
 * "Gruppo Pensieri" (chat pensieri con QR sul manifesto). Spento per il lancio
 * pilota: si riattiva solo impostando VITE_ENABLE_GRUPPO_PENSIERI=true nelle
 * variabili d'ambiente del deploy. Con il flag spento Vite elimina il codice
 * del componente dal bundle.
 */
export const GRUPPO_PENSIERI_ABILITATO = import.meta.env.VITE_ENABLE_GRUPPO_PENSIERI === 'true';
