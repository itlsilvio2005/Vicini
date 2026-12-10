/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string;
  readonly VITE_SUPABASE_ANON_KEY: string;
  readonly VITE_ENABLE_GRUPPO_PENSIERI?: string;
  readonly VITE_CONTATTO_EMAIL?: string;
  readonly VITE_PUBLIC_URL?: string;
  readonly VITE_REPERIBILITA?: string;
  readonly VITE_TITOLARE_NOME?: string;
  readonly VITE_TITOLARE_CITTA?: string;
  readonly VITE_TITOLARE_SEDE?: string;
  readonly VITE_TITOLARE_PIVA?: string;
  readonly VITE_TITOLARE_PEC?: string;
  readonly VITE_TITOLARE_REA?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

/** Commit della build (vite.config.js), per il registro errori. */
declare const __VERSIONE_SITO__: string;
