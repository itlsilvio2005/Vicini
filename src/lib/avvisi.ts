/**
 * Blocco 10: avvisi "nuovo manifesto nel tuo comune" con le notifiche del browser.
 * Nessun account: il browser crea un'iscrizione presso il proprio servizio push
 * (Google, Apple, Mozilla, Microsoft) e Vicini salva solo quella e i comuni scelti.
 */
import { supabase, isSupabaseConfigured } from './supabase';
import type { Comune } from '../data';

export type StatoAvvisi =
  | 'non-supportato'      // browser senza notifiche web
  | 'installa-ios'        // iPhone/iPad: funziona solo dal sito aggiunto alla schermata Home
  | 'bloccato'            // l'utente ha negato il permesso
  | 'spento'
  | 'attivo';

export function eIos(ua = typeof navigator !== 'undefined' ? navigator.userAgent : ''): boolean {
  return /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1);
}

export function inStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia?.('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
}

export function supportoAvvisi(): boolean {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

/** Chiave pubblica VAPID (base64url) → byte per pushManager.subscribe. */
export function chiaveInByte(b64u: string): Uint8Array {
  const pad = '='.repeat((4 - (b64u.length % 4)) % 4);
  const bin = atob(b64u.replace(/-/g, '+').replace(/_/g, '/') + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function b64u(buf: ArrayBuffer | null): string {
  if (!buf) return '';
  const b = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function registrazione(): Promise<ServiceWorkerRegistration> {
  const esistente = await navigator.serviceWorker.getRegistration('/');
  if (esistente) return esistente;
  await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  return navigator.serviceWorker.ready;
}

async function iscrizioneAttuale(): Promise<PushSubscription | null> {
  if (!supportoAvvisi()) return null;
  const reg = await navigator.serviceWorker.getRegistration('/');
  return reg ? reg.pushManager.getSubscription() : null;
}

/** Stato attuale e comuni salvati (se attivi). */
export async function leggiAvvisi(): Promise<{ stato: StatoAvvisi; comuni: Comune[] }> {
  if (!supportoAvvisi()) {
    return { stato: eIos() && !inStandalone() ? 'installa-ios' : 'non-supportato', comuni: [] };
  }
  if (Notification.permission === 'denied') return { stato: 'bloccato', comuni: [] };
  const iscr = await iscrizioneAttuale();
  if (!iscr || !isSupabaseConfigured()) return { stato: 'spento', comuni: [] };
  const { data, error } = await supabase.rpc('avvisi_comuni', { p_endpoint: iscr.endpoint });
  if (error || !Array.isArray(data) || !data.length) return { stato: 'spento', comuni: [] };
  return { stato: 'attivo', comuni: data as Comune[] };
}

/** Messaggio leggibile per gli errori del database (limiti, dati non validi). */
function messaggio(e: { message?: string } | null | undefined, ripiego: string): string {
  const m = e?.message ?? '';
  if (/riprova|Scegli|chiuse|non valid/i.test(m)) return m;
  return ripiego;
}

/**
 * Attiva o aggiorna gli avvisi per i comuni scelti. Va chiamata da un tocco
 * dell'utente (iPhone chiede il permesso solo così).
 */
export async function attivaAvvisi(comuni: Comune[]): Promise<{ ok: true; comuni: Comune[] } | { ok: false; errore: string }> {
  if (!supportoAvvisi()) return { ok: false, errore: 'Questo browser non supporta le notifiche.' };
  if (!comuni.length) return { ok: false, errore: 'Scegli almeno un comune.' };
  const permesso = await Notification.requestPermission();
  if (permesso !== 'granted') return { ok: false, errore: 'Le notifiche non sono state consentite.' };
  try {
    const reg = await registrazione();
    let iscr = await reg.pushManager.getSubscription();
    if (!iscr) {
      const { data, error } = await supabase.functions.invoke('avvisi', { body: { azione: 'chiave' } });
      const chiave = (data as { chiave?: string } | null)?.chiave;
      if (error || !chiave) return { ok: false, errore: 'Avvisi momentaneamente non disponibili. Riprova più tardi.' };
      iscr = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chiaveInByte(chiave) as BufferSource });
    }
    const { data, error } = await supabase.rpc('avvisi_iscrivi', {
      p_endpoint: iscr.endpoint,
      p_p256dh: b64u(iscr.getKey('p256dh')),
      p_auth: b64u(iscr.getKey('auth')),
      p_comuni: comuni,
    });
    if (error) return { ok: false, errore: messaggio(error, 'Salvataggio non riuscito. Riprova.') };
    return { ok: true, comuni: (data as Comune[]) ?? comuni };
  } catch {
    return { ok: false, errore: 'Non è stato possibile attivare le notifiche su questo dispositivo.' };
  }
}

export async function disattivaAvvisi(): Promise<boolean> {
  const iscr = await iscrizioneAttuale();
  if (!iscr) return true;
  const { error } = await supabase.rpc('avvisi_disiscrivi', { p_endpoint: iscr.endpoint });
  await iscr.unsubscribe().catch(() => false);
  return !error;
}

/** Dopo una pubblicazione: chiede alla Edge Function di mandare gli avvisi. Non blocca e non segnala errori. */
export function segnalaPubblicazione(): void {
  if (!isSupabaseConfigured()) return;
  void supabase.functions.invoke('avvisi', { body: { azione: 'invia' } }).catch(() => undefined);
}
