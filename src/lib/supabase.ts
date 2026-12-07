import { createClient } from '@supabase/supabase-js';

// ============================================================================
// CONFIGURAZIONE SUPABASE
// ============================================================================
// IMPORTANTE: Inserisci qui le tue credenziali Supabase
// Le trovi in: Supabase Dashboard → Settings → API

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'YOUR_SUPABASE_URL';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || 'YOUR_SUPABASE_ANON_KEY';

if (supabaseUrl === 'YOUR_SUPABASE_URL' || supabaseAnonKey === 'YOUR_SUPABASE_ANON_KEY') {
  console.warn(
    '%c⚠️ Supabase non configurato',
    'color: #ff6b6b; font-weight: bold; font-size: 14px;',
    '\n\nPer configurare Supabase:' +
    '\n1. Crea un progetto su https://supabase.com' +
    '\n2. Esegui SUPABASE_SCHEMA.sql nel SQL Editor' +
    '\n3. Copia URL e anon key da Settings → API' +
    '\n4. Crea un file .env con:' +
    '\n   VITE_SUPABASE_URL=https://xxxxx.supabase.co' +
    '\n   VITE_SUPABASE_ANON_KEY=your-anon-key' +
    '\n\nNel frattempo l\'app usa dati di esempio locali.'
  );
}

// Se le variabili d'ambiente mancano, supabaseUrl vale la stringa 'YOUR_SUPABASE_URL'
// (truthy): un semplice `|| placeholder` non scatta mai e createClient lancia
// "Invalid supabaseUrl" lasciando la pagina bianca. Usiamo quindi isSupabaseConfigured().
const configurato = isSupabaseConfigured();
export const supabase = createClient(
  configurato ? supabaseUrl : "https://placeholder-project.supabase.co",
  configurato ? supabaseAnonKey : "placeholder-anon-key"
);

// ============================================================================
// TIPI DATI
// ============================================================================

export type Ruolo = 'privato' | 'agenzia' | 'admin';

export interface ProfiloUtente {
  id: string;
  email: string;
  ruolo: Ruolo;
  nome_completo: string | null;
  telefono: string | null;
  created_at: string;
  updated_at: string;
}

export interface Agenzia {
  id: string;
  /** Non leggibile dal client dopo il Blocco 8 (arriva solo da mia_agenzia()). */
  user_id?: string;
  nome: string;
  indirizzo: string;
  descrizione: string | null;
  telefono: string;
  email: string;
  logo_url: string | null;
  foto_sede_url: string | null;
  orari_apertura: string | null;
  servizi_offerti: string[] | null;
  aree_coperte: string[] | null;
  /** Blocco 7: secondo recapito, sito, comune della sede, coordinate verificate, scheda pubblica. */
  telefono_secondario?: string | null;
  sito_web?: string | null;
  comune?: string | null;
  lat?: number | null;
  lng?: number | null;
  scheda_pubblica?: boolean;
  created_at: string;
  updated_at: string;
}

export interface Manifesto {
  id: string;
  agenzia_id: string;
  nome_defunto: string;
  anni: number | null;
  data_nascita: string | null;
  data_morte: string | null;
  comune: string;
  rito: 'Cattolico' | 'Musulmano' | 'Civile' | 'Ortodosso' | null; // null solo nelle bozze
  camera_ardente_luogo: string | null;
  camera_ardente_indirizzo: string | null;
  camera_ardente_orari: string | null;
  camera_ardente_indicazioni: string | null;
  /** Testo generato dal database da funerale_data ("Giovedì 12 febbraio 2026"). */
  funerale_giorno: string | null;
  /** Data della cerimonia (AAAA-MM-GG). Obbligatoria per pubblicare. */
  funerale_data: string | null;
  funerale_ora: string | null;
  funerale_luogo: string | null;
  funerale_indirizzo: string | null;
  funerale_dettagli: string | null;
  commiato_tipo: 'Tumulazione' | 'Cremazione' | 'Inumazione' | null;
  commiato_luogo: string | null;
  commiato_cimitero: string | null;
  pubblicato: boolean;
  foto_url?: string | null;
  /** Link https alla diretta della cerimonia (Blocco 9). */
  diretta_url?: string | null;
  /** Ringraziamento scritto dalla famiglia dal suo link privato (Blocco 12). */
  ringraziamento?: string | null;
  immagine_manifesto_url?: string | null;
  /** Campi dell'editor a schede (Blocco 15), tutti facoltativi. */
  tipo_avviso?: 'Annuncio' | 'Ringraziamento' | 'Trigesimo' | 'Anniversario';
  sede_nome?: string | null;
  nome?: string | null;
  cognome?: string | null;
  nome_visualizzato?: string | null;
  titolo?: string | null;
  seconda_riga?: string | null;
  terza_riga?: string | null;
  localita?: string | null;
  altri_comuni?: string[] | null;
  scadenza_visibilita?: string | null;
  citazione?: string | null;
  apertura?: string | null;
  corpo_testo?: string | null;
  firma_impresa?: string | null;
  chiusura_feretro_ora?: string | null;
  partenza_data?: string | null;
  partenza_ora?: string | null;
  partenza_luogo?: string | null;
  partenza_maps_url?: string | null;
  funerale_maps_url?: string | null;
  rosario_data?: string | null;
  rosario_ora?: string | null;
  rosario_luogo?: string | null;
  rosario_maps_url?: string | null;
  commiato_data?: string | null;
  commiato_ora?: string | null;
  commiato_maps_url?: string | null;
  commiato_posizione?: string | null;
  commiato_accompagnamento?: string | null;
  camera_ardente_maps_url?: string | null;
  mostra_epigrafe?: boolean;
  cordogli_nascosti?: boolean;
  omaggi_nascosti?: boolean;
  pubblicato_il: string | null;
  /** Quando il job notturno ha ritirato il manifesto (30 giorni dopo il funerale). */
  archiviato_il?: string | null;
  created_at: string;
  updated_at: string;
}

export interface Pensiero {
  id: string;
  manifesto_id: string;
  user_id: string | null;
  nome: string;
  relazione: string | null;
  testo: string;
  approvato: boolean;
  creato_il: string;
}

export interface OrdineFiori {
  id: string;
  manifesto_id: string;
  user_id: string | null;
  composizione: string;
  importo: number;
  nastro: string | null;
  cliente_nome: string;
  cliente_email: string;
  cliente_telefono: string;
  stato: 'Da evadere' | 'Confermato' | 'Completato';
  fattura_inviata: boolean;
  created_at: string;
  updated_at: string;
}

export interface Pratica {
  id: string;
  agenzia_id: string;
  manifesto_id: string | null;
  num_fattura: string;
  defunto: string;
  comune: string;
  data_cerimonia: string;
  rito: string;
  stato: 'In corso' | 'Completata';
  imponibile: number;
  famiglia: string | null;
  created_at: string;
  updated_at: string;
}

export interface Volonta {
  id: string;
  user_id: string;
  agenzia_id: string | null;
  rito: string | null;
  destinazione: string | null;
  trasporto_fuori_comune: boolean;
  trasporto_comune: string | null;
  trasporto_citta: string | null;
  rimpatrio_estero: boolean;
  rimpatrio_paese: string | null;
  dettagli_rito: Record<string, any> | null;
  note: string | null;
  created_at: string;
  updated_at: string;
}

export interface MembroNucleo {
  id: string;
  user_id: string;
  nome: string;
  relazione: string;
  comune: string;
  contatto: string;
  created_at: string;
}

// ============================================================================
// HELPER: verifica se Supabase è configurato
// ============================================================================

export function isSupabaseConfigured(): boolean {
  return supabaseUrl !== 'YOUR_SUPABASE_URL' && supabaseAnonKey !== 'YOUR_SUPABASE_ANON_KEY';
}

