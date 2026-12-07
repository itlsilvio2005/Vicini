// ============================================================================
// Web Push senza librerie esterne: solo Web Crypto (presente in Deno, nei
// browser e in Node 20+), così la Edge Function non dipende da pacchetti npm.
//  - RFC 8291: cifratura del messaggio (aes128gcm) per il browser destinatario
//  - RFC 8292: firma VAPID (JWT ES256) che identifica Vicini al servizio push
// I test sono in tests/webpush.test.mjs (cifratura verificata decifrando come
// fa il browser).
// ============================================================================

const te = new TextEncoder();
/** Per i tipi di TypeScript: i nostri Uint8Array sono sempre su ArrayBuffer normali. */
const bs = (u: Uint8Array) => u as unknown as BufferSource;

export function b64u(dati: ArrayBuffer | Uint8Array): string {
  const b = dati instanceof Uint8Array ? dati : new Uint8Array(dati);
  let s = '';
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function daB64u(s: string): Uint8Array {
  const pad = '='.repeat((4 - (s.length % 4)) % 4);
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function unisci(...parti: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parti.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of parti) {
    out.set(p, i);
    i += p.length;
  }
  return out;
}

async function hmac(chiave: Uint8Array, dati: Uint8Array): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey('raw', bs(chiave), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, bs(dati)));
}

/** HKDF con un solo blocco di uscita (bastano 32 byte): T(1) = HMAC(PRK, info || 0x01). */
async function hkdf(sale: Uint8Array, ikm: Uint8Array, info: Uint8Array, lunghezza: number): Promise<Uint8Array> {
  const prk = await hmac(sale, ikm);
  const t1 = await hmac(prk, unisci(info, new Uint8Array([1])));
  return t1.slice(0, lunghezza);
}

export interface ChiaviVapid {
  /** Punto pubblico P-256 non compresso (65 byte) in base64url: va al browser come applicationServerKey. */
  pubblica: string;
  /** Chiave privata in formato JWK (JSON). */
  privata: string;
}

export async function generaChiaviVapid(): Promise<ChiaviVapid> {
  const coppia = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', coppia.publicKey));
  const jwk = await crypto.subtle.exportKey('jwk', coppia.privateKey);
  return { pubblica: b64u(raw), privata: JSON.stringify({ kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y, d: jwk.d }) };
}

/** Intestazione Authorization VAPID per l'endpoint indicato (validità 12 ore). */
export async function intestazioneVapid(endpoint: string, chiavi: ChiaviVapid, soggetto: string, adessoSec = Math.floor(Date.now() / 1000)): Promise<string> {
  const aud = new URL(endpoint).origin;
  const testata = b64u(te.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const corpo = b64u(te.encode(JSON.stringify({ aud, exp: adessoSec + 12 * 3600, sub: soggetto })));
  const jwk = JSON.parse(chiavi.privata);
  const chiave = await crypto.subtle.importKey('jwk', { ...jwk, ext: true, key_ops: ['sign'] }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  // Web Crypto restituisce già r||s (64 byte), il formato richiesto da JWS.
  const firma = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, chiave, te.encode(`${testata}.${corpo}`));
  return `vapid t=${testata}.${corpo}.${b64u(firma)}, k=${chiavi.pubblica}`;
}

export interface IscrizionePush {
  endpoint: string;
  p256dh: string;
  auth: string;
}

/**
 * Cifra il messaggio per un browser (RFC 8291, un solo record).
 * `sale` e `effimera` si passano solo nei test.
 */
export async function cifra(
  messaggio: Uint8Array,
  iscr: Pick<IscrizionePush, 'p256dh' | 'auth'>,
  sale: Uint8Array = crypto.getRandomValues(new Uint8Array(16)),
  effimera?: CryptoKeyPair,
): Promise<Uint8Array> {
  const uaPub = daB64u(iscr.p256dh);
  const segretoAuth = daB64u(iscr.auth);
  if (uaPub.length !== 65 || uaPub[0] !== 4) throw new Error('p256dh non valida');
  if (segretoAuth.length !== 16) throw new Error('auth non valida');

  const as = effimera ?? ((await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair);
  const asPub = new Uint8Array(await crypto.subtle.exportKey('raw', as.publicKey));
  const uaChiave = await crypto.subtle.importKey('raw', bs(uaPub), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaChiave }, as.privateKey, 256));

  const infoChiave = unisci(te.encode('WebPush: info\0'), uaPub, asPub);
  const ikm = await hkdf(segretoAuth, ecdh, infoChiave, 32);
  const cek = await hkdf(sale, ikm, te.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(sale, ikm, te.encode('Content-Encoding: nonce\0'), 12);

  const chiaveAes = await crypto.subtle.importKey('raw', bs(cek), { name: 'AES-GCM' }, false, ['encrypt']);
  const inChiaro = unisci(messaggio, new Uint8Array([2])); // 0x02 = ultimo record, senza riempimento
  const cifrato = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: bs(nonce) }, chiaveAes, bs(inChiaro)));

  const rs = new Uint8Array([0, 0, 16, 0]); // 4096
  return unisci(sale, rs, new Uint8Array([asPub.length]), asPub, cifrato);
}

export interface EsitoPush {
  stato: number;
  /** true se l'iscrizione non esiste più (404/410): va cancellata. */
  scaduta: boolean;
  ok: boolean;
}

/** Manda una notifica. Non lancia eccezioni: un errore di rete diventa stato 0. */
export async function inviaPush(
  iscr: IscrizionePush,
  messaggio: string,
  chiavi: ChiaviVapid,
  soggetto: string,
  opzioni: { ttl?: number; fetch?: typeof fetch } = {},
): Promise<EsitoPush> {
  const f = opzioni.fetch ?? fetch;
  try {
    const corpo = await cifra(te.encode(messaggio), iscr);
    const r = await f(iscr.endpoint, {
      method: 'POST',
      headers: {
        Authorization: await intestazioneVapid(iscr.endpoint, chiavi, soggetto),
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: String(opzioni.ttl ?? 86400),
        Urgency: 'normal',
      },
      body: bs(corpo),
    });
    return { stato: r.status, scaduta: r.status === 404 || r.status === 410, ok: r.status >= 200 && r.status < 300 };
  } catch {
    return { stato: 0, scaduta: false, ok: false };
  }
}
