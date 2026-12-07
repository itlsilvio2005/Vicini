// Blocco 10: Web Push (supabase/functions/avvisi/webpush.ts)
// La cifratura si verifica decifrando come fa il browser (RFC 8291), la firma VAPID verificando il JWT.
// Si avvia con: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { b64u, cifra, daB64u, generaChiaviVapid, intestazioneVapid, inviaPush, unisci } from '../supabase/functions/avvisi/webpush.ts';

const te = new TextEncoder();

async function hmac(k, d) {
  const c = await crypto.subtle.importKey('raw', k, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', c, d));
}
async function hkdf(sale, ikm, info, n) {
  return (await hmac(await hmac(sale, ikm), unisci(info, new Uint8Array([1])))).slice(0, n);
}

/** Lato browser: genera le chiavi di un'iscrizione. */
async function browserFinto() {
  const coppia = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', coppia.publicKey));
  const auth = crypto.getRandomValues(new Uint8Array(16));
  return { coppia, p256dh: b64u(pub), auth: b64u(auth) };
}

/** Lato browser: decifra un corpo aes128gcm. */
async function decifra(corpo, browser) {
  const sale = corpo.slice(0, 16);
  const rs = new DataView(corpo.buffer, corpo.byteOffset + 16, 4).getUint32(0);
  const idlen = corpo[20];
  const asPub = corpo.slice(21, 21 + idlen);
  const cifrato = corpo.slice(21 + idlen);
  const asChiave = await crypto.subtle.importKey('raw', asPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: asChiave }, browser.coppia.privateKey, 256));
  const uaPub = daB64u(browser.p256dh);
  const ikm = await hkdf(daB64u(browser.auth), ecdh, unisci(te.encode('WebPush: info\0'), uaPub, asPub), 32);
  const cek = await hkdf(sale, ikm, te.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(sale, ikm, te.encode('Content-Encoding: nonce\0'), 12);
  const k = await crypto.subtle.importKey('raw', cek, { name: 'AES-GCM' }, false, ['decrypt']);
  const chiaro = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, k, cifrato));
  assert.equal(chiaro[chiaro.length - 1], 2, 'delimitatore di ultimo record');
  return { rs, idlen, testo: new TextDecoder().decode(chiaro.slice(0, -1)) };
}

test('base64url andata e ritorno', () => {
  const b = crypto.getRandomValues(new Uint8Array(65));
  assert.deepEqual(daB64u(b64u(b)), b);
  assert.doesNotMatch(b64u(b), /[+/=]/);
});

test('cifratura aes128gcm leggibile dal browser destinatario', async () => {
  const browser = await browserFinto();
  const msg = JSON.stringify({ titolo: 'Nuovo manifesto a Carpi', testo: 'Niccolò D’Àngelo · funerale ore 10:30' });
  const corpo = await cifra(te.encode(msg), browser);
  const out = await decifra(corpo, browser);
  assert.equal(out.testo, msg);
  assert.equal(out.rs, 4096);
  assert.equal(out.idlen, 65);
  // un altro browser non lo legge
  const altro = await browserFinto();
  await assert.rejects(decifra(corpo, { ...altro, p256dh: browser.p256dh, auth: browser.auth }));
});

test('chiavi non valide: errore chiaro', async () => {
  await assert.rejects(cifra(te.encode('x'), { p256dh: b64u(new Uint8Array(10)), auth: b64u(new Uint8Array(16)) }), /p256dh/);
});

test('firma VAPID: JWT ES256 verificabile con la chiave pubblica', async () => {
  const chiavi = await generaChiaviVapid();
  assert.equal(daB64u(chiavi.pubblica).length, 65);
  const h = await intestazioneVapid('https://fcm.googleapis.com/fcm/send/abc', chiavi, 'mailto:prova@example.invalid', 1_800_000_000);
  const m = h.match(/^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/);
  assert.ok(m, h);
  assert.equal(m[4], chiavi.pubblica);
  const claims = JSON.parse(new TextDecoder().decode(daB64u(m[2])));
  assert.deepEqual(claims, { aud: 'https://fcm.googleapis.com', exp: 1_800_000_000 + 43200, sub: 'mailto:prova@example.invalid' });
  const pub = await crypto.subtle.importKey('raw', daB64u(chiavi.pubblica), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  const valida = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, daB64u(m[3]), te.encode(`${m[1]}.${m[2]}`));
  assert.equal(valida, true);
});

test('invio: intestazioni giuste, 410 = iscrizione scaduta, errore di rete = stato 0', async () => {
  const chiavi = await generaChiaviVapid();
  const browser = await browserFinto();
  const iscr = { endpoint: 'https://updates.push.services.mozilla.com/wpush/v2/x', p256dh: browser.p256dh, auth: browser.auth };
  let vista;
  const ok = await inviaPush(iscr, 'ciao', chiavi, 'mailto:a@example.invalid', {
    ttl: 600,
    fetch: async (url, init) => {
      vista = { url, init };
      return new Response(null, { status: 201 });
    },
  });
  assert.deepEqual(ok, { stato: 201, scaduta: false, ok: true });
  assert.equal(vista.url, iscr.endpoint);
  assert.equal(vista.init.headers['Content-Encoding'], 'aes128gcm');
  assert.equal(vista.init.headers.TTL, '600');
  assert.match(vista.init.headers.Authorization, /^vapid t=/);
  assert.equal((await decifra(vista.init.body, browser)).testo, 'ciao');

  const scaduta = await inviaPush(iscr, 'x', chiavi, 's', { fetch: async () => new Response(null, { status: 410 }) });
  assert.deepEqual(scaduta, { stato: 410, scaduta: true, ok: false });
  const rete = await inviaPush(iscr, 'x', chiavi, 's', { fetch: async () => { throw new Error('rete'); } });
  assert.deepEqual(rete, { stato: 0, scaduta: false, ok: false });
});
