import { test, expect, type Page } from '@playwright/test';

// Un manifesto pubblicato finto, con la stessa forma che restituisce Supabase
// (colonne pubbliche + agenzia collegata). Nessun dato reale.
const ID = '0b5c3a52-7d1e-4c1a-9a43-5f2d8c6e1a01';
const MANIFESTO = {
  id: ID,
  agenzia_id: 'a0000000-0000-4000-8000-000000000001',
  nome_defunto: 'Persona di Prova',
  anni: 80,
  data_nascita: null,
  data_morte: '1 dicembre 2026',
  comune: 'Modena',
  rito: 'Civile',
  camera_ardente_luogo: 'Sala del commiato di prova',
  camera_ardente_indirizzo: 'Via di Prova 1, Modena',
  camera_ardente_orari: '9-12',
  camera_ardente_indicazioni: null,
  funerale_giorno: 'Sabato 5 dicembre 2026',
  funerale_ora: '10:30',
  funerale_luogo: 'Luogo della cerimonia di prova',
  funerale_indirizzo: 'Piazza di Prova 2, Modena',
  funerale_dettagli: null,
  commiato_tipo: null,
  commiato_luogo: null,
  commiato_cimitero: null,
  pubblicato: true,
  pubblicato_il: '2026-12-01T10:00:00Z',
  created_at: '2026-12-01T09:00:00Z',
  foto_url: null,
  immagine_manifesto_url: null,
  agenzie: {
    id: 'a0000000-0000-4000-8000-000000000001',
    nome: 'Agenzia di Prova',
    indirizzo: 'Via Agenzia 3, Modena',
    telefono: '059 000000',
    email: 'prova@example.invalid',
  },
};

async function supabaseFinto(page: Page, manifesti: unknown[] = [MANIFESTO]) {
  await page.route('https://test.supabase.co/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith('/rest/v1/manifesti')) {
      const filtroId = url.searchParams.get('id');
      const righe = filtroId ? manifesti.filter((m: any) => `eq.${m.id}` === filtroId) : manifesti;
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(righe) });
    }
    if (url.pathname.startsWith('/rest/v1/rpc/')) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });
}

function raccogliErrori(page: Page): string[] {
  const errori: string[] = [];
  page.on('pageerror', (e) => errori.push(`pageerror: ${e.message}`));
  return errori;
}

test('la bacheca mostra i manifesti pubblicati', async ({ page }) => {
  const errori = raccogliErrori(page);
  await supabaseFinto(page);
  await page.goto('/bacheca');
  await expect(page.getByText('1 manifesto in pubblicazione')).toBeVisible();
  await expect(page.getByText('Persona di Prova').first()).toBeVisible();
  expect(errori).toEqual([]);
});

test('la bacheca vuota lo dice senza errori', async ({ page }) => {
  const errori = raccogliErrori(page);
  await supabaseFinto(page, []);
  await page.goto('/bacheca');
  await expect(page.getByText('Nessun manifesto in pubblicazione al momento.')).toBeVisible();
  expect(errori).toEqual([]);
});

test('un link diretto apre la pagina del manifesto', async ({ page }) => {
  const errori = raccogliErrori(page);
  await supabaseFinto(page);
  await page.goto(`/manifesto/${ID}`);
  await expect(page).toHaveURL(new RegExp(`/manifesto/${ID}$`));
  await expect(page.getByRole('heading', { name: /Persona di Prova/ })).toBeVisible();
  await expect(page.getByText('Luogo della cerimonia di prova').first()).toBeVisible();
  expect(errori).toEqual([]);
});

// Blocco 6: in bacheca solo i funerali da ieri in poi; il link diretto resta aperto.
function isoTraGiorni(giorni: number): string {
  const oggi = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const d = new Date(`${oggi}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + giorni);
  return d.toISOString().slice(0, 10);
}
const ID_PASSATO = '0b5c3a52-7d1e-4c1a-9a43-5f2d8c6e1a02';
const FUTURO = { ...MANIFESTO, nome_defunto: 'Persona Funerale Domani', funerale_data: isoTraGiorni(1) };
const PASSATO = { ...MANIFESTO, id: ID_PASSATO, nome_defunto: 'Persona Funerale Passato', funerale_data: isoTraGiorni(-5) };

test('la bacheca nasconde i funerali passati', async ({ page }) => {
  const errori = raccogliErrori(page);
  await supabaseFinto(page, [FUTURO, PASSATO]);
  await page.goto('/bacheca');
  await expect(page.getByText('1 manifesto in pubblicazione')).toBeVisible();
  await expect(page.getByText('Persona Funerale Domani').first()).toBeVisible();
  await expect(page.getByText('Persona Funerale Passato')).toHaveCount(0);
  expect(errori).toEqual([]);
});

test('il link di un funerale passato si apre ancora', async ({ page }) => {
  const errori = raccogliErrori(page);
  await supabaseFinto(page, [FUTURO, PASSATO]);
  await page.goto(`/manifesto/${ID_PASSATO}`);
  await expect(page).toHaveURL(new RegExp(`/manifesto/${ID_PASSATO}$`));
  await expect(page.getByRole('heading', { name: /Persona Funerale Passato/ })).toBeVisible();
  expect(errori).toEqual([]);
});

test('la pagina di accesso mostra il modulo', async ({ page }) => {
  const errori = raccogliErrori(page);
  await supabaseFinto(page);
  await page.goto('/login');
  await expect(page.locator('input[type="email"]')).toBeVisible();
  await expect(page.locator('input[type="password"]')).toBeVisible();
  expect(errori).toEqual([]);
});

test('Nucleo senza accesso: niente codice finto, niente recapito, avviso onesto', async ({ page }) => {
  const errori = raccogliErrori(page);
  await supabaseFinto(page);
  await page.goto('/volonta-nucleo');
  await expect(page.getByRole('link', { name: 'Accedi o registrati' })).toBeVisible();
  await expect(page.getByText('Il tuo Codice ID Personale')).toHaveCount(0);
  await expect(page.getByText(/VCN-/)).toHaveCount(0);
  await expect(page.getByLabel(/Recapito|recapito per gli avvisi/)).toHaveCount(0);
  await expect(page.getByText(/non genera avvisi/).first()).toBeVisible();
  expect(errori).toEqual([]);
});

for (const percorso of ['/bacheca', '/volonta-nucleo', '/privacy', '/termini', '/dpa', '/mappa', '/imprese', '/oggi', '/accreditamento']) {
  test(`la pagina ${percorso} si apre`, async ({ page }) => {
    const errori = raccogliErrori(page);
    // Le immagini locali mancanti non danno 404: il fallback SPA (vite preview e Vercel)
    // risponde con index.html. Si controlla quindi che ogni immagine sia davvero un'immagine.
    const mancanti: string[] = [];
    page.on('response', (r) => {
      const u = new URL(r.url());
      if (u.hostname !== '127.0.0.1' || r.request().resourceType() !== 'image') return;
      const tipo = r.headers()['content-type'] ?? '';
      if (r.status() >= 400 || !tipo.startsWith('image/')) mancanti.push(u.pathname);
    });
    await supabaseFinto(page);
    await page.goto(percorso);
    await expect(page).toHaveURL(new RegExp(`${percorso}$`));
    await expect(page.locator('main, #root').first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(mancanti, 'immagini locali mancanti').toEqual([]);
    expect(errori).toEqual([]);
  });
}

// ---------------------------------------------------------------------------
// Blocco 7: scheda pubblica dell'agenzia, manifesti archiviati, profilo in dashboard
// ---------------------------------------------------------------------------
const AG_ID = 'a0000000-0000-4000-8000-000000000001';
const UTENTE_AG = 'c0000000-0000-4000-8000-0000000000aa';
const SCHEDA = {
  id: AG_ID, nome: 'Agenzia di Prova', indirizzo: 'Via Agenzia 3', telefono: '059 000000', email: 'prova@example.invalid',
  descrizione: 'Impresa di prova per i test automatici.', logo_url: null, foto_sede_url: null,
  orari_apertura: 'Lun-Ven 9-12', servizi_offerti: ['Cremazione'], aree_coperte: ['Modena', 'Nonantola'],
  telefono_secondario: '333 123 4567', sito_web: 'https://agenzia.example', comune: 'Modena', lat: null, lng: null,
  scheda_pubblica: true,
};
const ID_ARCH = '0b5c3a52-7d1e-4c1a-9a43-5f2d8c6e1a03';
const ARCHIVIATO = {
  ...MANIFESTO, id: ID_ARCH, nome_defunto: 'Persona Archiviata', pubblicato: false,
  funerale_data: isoTraGiorni(-40), archiviato_il: `${isoTraGiorni(-9)}T01:30:00Z`,
};

/** Supabase finto con risposte per singolo oggetto (maybeSingle/single) e per tabella. */
async function supabaseCompleto(page: Page, opz: {
  manifesti?: unknown[]; singoli?: Record<string, unknown>; agenzia?: unknown | null; archiviati?: unknown[];
  profilo?: unknown; agenziaPropria?: unknown; patch?: (corpo: any) => void;
} = {}) {
  await page.route('https://test.supabase.co/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const oggetto = (req.headers()['accept'] ?? '').includes('vnd.pgrst.object');
    const rispondi = (dati: unknown) => {
      if (oggetto) {
        const riga = Array.isArray(dati) ? dati[0] : dati;
        if (!riga) return route.fulfill({ status: 406, contentType: 'application/json', body: JSON.stringify({ code: 'PGRST116', message: 'no rows' }) });
        return route.fulfill({ status: 200, contentType: 'application/vnd.pgrst.object+json', body: JSON.stringify(riga) });
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(dati) });
    };
    const p = url.pathname;
    if (p.startsWith('/rest/v1/manifesti')) {
      const filtroId = url.searchParams.get('id');
      if (filtroId) return rispondi(opz.singoli?.[filtroId.replace('eq.', '')] ? [opz.singoli[filtroId.replace('eq.', '')]] : []);
      if (url.searchParams.get('archiviato_il')) return rispondi(opz.archiviati ?? []);
      return rispondi(opz.manifesti ?? [MANIFESTO]);
    }
    if (p.startsWith('/rest/v1/agenzie')) {
      if (req.method() === 'PATCH') {
        const corpo = JSON.parse(req.postData() || '{}');
        opz.patch?.(corpo);
        return rispondi({ ...(opz.agenziaPropria as object), ...corpo });
      }
      // Blocco 8: il client non filtra più per user_id (colonna non leggibile).
      if (url.searchParams.get('user_id')) throw new Error('filtro su agenzie.user_id non più permesso');
      return rispondi(opz.agenzia ? [opz.agenzia] : []);
    }
    if (p.startsWith('/rest/v1/profilo_utenti')) return rispondi(opz.profilo ? [opz.profilo] : []);
    if (p === '/rest/v1/rpc/mia_agenzia') {
      // Come il database: la riga propria senza user_id (la funzione la restituirebbe, il sito non la usa).
      const { user_id: _u, ...riga } = (opz.agenziaPropria ?? {}) as Record<string, unknown>;
      return rispondi(opz.agenziaPropria ? [riga] : []);
    }
    if (p.startsWith('/rest/v1/rpc/')) return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    if (p.startsWith('/auth/v1/user')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: UTENTE_AG, email: 'agenzia@example.invalid' }) });
    return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });
}

test('scheda pubblica dell\'agenzia da anonimo: chiamata H24, Maps, manifesti', async ({ page }) => {
  const errori = raccogliErrori(page);
  await supabaseCompleto(page, { agenzia: SCHEDA, archiviati: [] });
  await page.goto(`/agenzia/${AG_ID}`);
  await expect(page.getByRole('heading', { name: 'Agenzia di Prova', level: 1 })).toBeVisible();
  await expect(page.getByText('Impresa accreditata')).toBeVisible();
  await expect(page.getByRole('link', { name: /Chiama 24 ore su 24/ })).toHaveAttribute('href', 'tel:+39059000000');
  await expect(page.getByRole('link', { name: /Apri in Google Maps/ })).toHaveAttribute('href', /google\.com\/maps\/search\/\?api=1&query=/);
  await expect(page.getByRole('link', { name: /Sito web/ })).toHaveAttribute('href', 'https://agenzia.example');
  await expect(page.getByRole('link', { name: /Persona di Prova/ })).toBeVisible();
  expect(errori).toEqual([]);
});

test('dal manifesto si arriva alla scheda dell\'agenzia', async ({ page }) => {
  await supabaseCompleto(page, { agenzia: SCHEDA });
  await page.goto(`/manifesto/${ID}`);
  await page.getByRole('link', { name: 'Agenzia di Prova' }).first().click();
  await expect(page).toHaveURL(new RegExp(`/agenzia/${AG_ID}$`));
  await expect(page.getByRole('heading', { name: 'Agenzia di Prova', level: 1 })).toBeVisible();
});

test('agenzia non visibile: scheda non disponibile', async ({ page }) => {
  await supabaseCompleto(page, { agenzia: null });
  await page.goto(`/agenzia/${AG_ID}`);
  await expect(page.getByRole('heading', { name: 'Scheda non disponibile' })).toBeVisible();
});

test('manifesto archiviato: il link si apre in sola lettura', async ({ page }) => {
  const errori = raccogliErrori(page);
  await supabaseCompleto(page, { manifesti: [], singoli: { [ID_ARCH]: ARCHIVIATO } });
  await page.goto(`/manifesto/${ID_ARCH}`);
  await expect(page).toHaveURL(new RegExp(`/manifesto/${ID_ARCH}$`));
  await expect(page.getByRole('heading', { name: /Persona Archiviata/ })).toBeVisible();
  await expect(page.getByText('Manifesto archiviato.')).toBeVisible();
  await expect(page.getByRole('button', { name: /Lascia un Pensiero/ })).toHaveCount(0);
  expect(errori).toEqual([]);
});

test('manifesto oltre i 12 mesi o ritirato: avviso, non rinvio muto', async ({ page }) => {
  await supabaseCompleto(page, { manifesti: [] });
  await page.goto(`/manifesto/${ID_ARCH}`);
  await expect(page.getByRole('heading', { name: 'Manifesto non più disponibile' })).toBeVisible();
});

/** Sessione Supabase finta in localStorage: il client la legge senza chiamare la rete. */
async function accediComeAgenzia(page: Page) {
  const scade = Math.floor(Date.now() / 1000) + 3600;
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: UTENTE_AG, role: 'authenticated', exp: scade, aud: 'authenticated' })}.firma`;
  const sessione = {
    access_token: jwt, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: scade,
    user: { id: UTENTE_AG, email: 'agenzia@example.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' },
  };
  await page.addInitScript((s) => localStorage.setItem('sb-test-auth-token', s), JSON.stringify(sessione));
}

test('vista profilo in dashboard: sezioni, completezza, validazione e salvataggio sicuro', async ({ page }) => {
  const errori = raccogliErrori(page);
  const patch: any[] = [];
  const propria = { ...SCHEDA, user_id: UTENTE_AG, logo_url: null, scheda_pubblica: false, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' };
  await accediComeAgenzia(page);
  await supabaseCompleto(page, {
    profilo: { id: UTENTE_AG, email: 'agenzia@example.invalid', ruolo: 'agenzia', nome_completo: null, telefono: null },
    agenziaPropria: propria,
    patch: (c) => patch.push(c),
  });
  await page.goto('/dashboard-agenzia/dati-aziendali');

  await expect(page.getByTestId('banner-azienda')).toContainText('Agenzia di Prova');
  await expect(page.getByRole('tablist', { name: 'Sezioni dei dati aziendali' }).getByRole('tab')).toHaveText(['Generale', 'Contatti', 'Servizi & GDPR']);
  for (const s of ['Anagrafica', 'Sede legale', 'Dati fiscali', 'Stato del servizio']) {
    await expect(page.getByRole('heading', { name: s })).toBeVisible();
  }
  await expect(page.getByText('Aggiungi il logo e una breve descrizione per completare la scheda.')).toBeVisible();
  await expect(page.getByTestId('piano')).toContainText('Pilota');
  await page.getByRole('tab', { name: 'Servizi & GDPR' }).click();
  await expect(page.getByRole('region', { name: 'Account e sicurezza' }).getByText('agenzia@example.invalid')).toBeVisible();
  await page.getByRole('tab', { name: 'Contatti' }).click();

  // Validazione inline e stato "modifiche non salvate"
  const email = page.getByLabel(/Email pubblica/);
  await email.fill('non-una-email');
  await email.blur();
  await expect(page.getByText('Email non valida (es. info@agenzia.it).')).toBeVisible();
  await expect(page.getByText('Modifiche non salvate')).toBeVisible();
  await page.getByRole('button', { name: 'Salva', exact: true }).click();
  await expect(page.getByText('Correggi i campi evidenziati prima di salvare.')).toBeVisible();
  expect(patch).toHaveLength(0);

  // Correzione e salvataggio: nel corpo della richiesta mai campi protetti
  await email.fill('info@agenzia.example');
  await page.getByLabel(/Telefono reperibilità H24/).fill('0591234567');
  await page.getByRole('button', { name: 'Salva', exact: true }).click();
  await expect(page.getByText(/Dati aziendali salvati alle/)).toBeVisible();
  expect(patch).toHaveLength(1);
  expect(patch[0].telefono).toBe('059 123 4567');
  for (const vietato of ['id', 'user_id', 'created_at', 'updated_at', 'ruolo']) expect(patch[0]).not.toHaveProperty(vietato);
  await expect(page.getByText('Modifiche non salvate')).toBeHidden();
  expect(errori).toEqual([]);
});

// Blocco 9: funerali di oggi e domani, link alla diretta, icone per la schermata Home.
const OGGI_A = { ...MANIFESTO, id: '0b5c3a52-7d1e-4c1a-9a43-5f2d8c6e1a91', nome_defunto: 'Persona Oggi Pomeriggio', funerale_data: isoTraGiorni(0), funerale_ora: '15:00', comune: 'Carpi' };
const OGGI_B = {
  ...MANIFESTO, id: '0b5c3a52-7d1e-4c1a-9a43-5f2d8c6e1a92', nome_defunto: 'Persona Oggi Mattina', funerale_data: isoTraGiorni(0), funerale_ora: '9:30',
  diretta_url: 'https://www.youtube.com/live/prova',
};

test('funerali di oggi: ordinati per ora, filtro per comune, domani a parte', async ({ page }) => {
  const errori = raccogliErrori(page);
  await supabaseFinto(page, [OGGI_A, OGGI_B, FUTURO]);
  await page.goto('/oggi');
  const righe = page.locator('ol > li');
  await expect(righe).toHaveCount(2);
  await expect(righe.nth(0)).toContainText('Persona Oggi Mattina');
  await expect(righe.nth(1)).toContainText('Persona Oggi Pomeriggio');
  await expect(righe.nth(0).getByRole('link', { name: 'Diretta' })).toHaveAttribute('href', 'https://www.youtube.com/live/prova');
  await page.getByRole('group', { name: 'Comune' }).getByRole('button', { name: /^Carpi/ }).click();
  await expect(righe).toHaveCount(1);
  await expect(page).toHaveURL(/comune=Carpi/);
  await page.getByRole('group', { name: 'Giorno' }).getByRole('button', { name: /^Domani/ }).click();
  await expect(righe).toHaveCount(1);
  await expect(righe.nth(0)).toContainText('Persona Funerale Domani');
  expect(errori).toEqual([]);
});

test('manifesto con diretta: pulsante che apre il link in un\'altra pagina', async ({ page }) => {
  const errori = raccogliErrori(page);
  await supabaseFinto(page, [OGGI_B]);
  await page.goto(`/manifesto/${OGGI_B.id}`);
  const link = page.getByRole('link', { name: /Segui la diretta/ });
  await expect(link).toHaveAttribute('href', 'https://www.youtube.com/live/prova');
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toContainText('YouTube');
  expect(errori).toEqual([]);
});

test('icone e manifest per la schermata Home', async ({ page, request }) => {
  await supabaseFinto(page);
  await page.goto('/bacheca');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  expect(href).toBe('/manifest.webmanifest');
  const manifest = await (await request.get(href!)).json();
  expect(manifest.display).toBe('standalone');
  for (const icona of [...manifest.icons.map((i: { src: string }) => i.src), '/icone/apple-touch-icon.png']) {
    const r = await request.get(icona);
    expect(r.status(), icona).toBe(200);
    expect(r.headers()['content-type'], icona).toContain('image/png');
  }
});

// Blocco 10: avvisi per comune.
test('avvisi: la finestra propone il comune della pagina, nessun dato personale richiesto', async ({ page }) => {
  const errori = raccogliErrori(page);
  // Il Chromium "headless shell" usato in CI risponde sempre "denied" alle
  // notifiche (anche con grantPermissions), quindi la finestra mostrerebbe lo
  // stato "bloccato". Qui si prova la scelta dei comuni: permesso "da chiedere".
  await page.addInitScript(() => {
    if ('Notification' in window) Object.defineProperty(Notification, 'permission', { get: () => 'default' });
  });
  await supabaseFinto(page);
  await page.goto('/bacheca/carpi');
  await page.getByRole('button', { name: 'Avvisami dei nuovi manifesti' }).click();
  const finestra = page.getByRole('dialog', { name: 'Avvisi per comune' });
  await expect(finestra).toBeVisible();
  await expect(finestra.getByRole('checkbox', { name: 'Carpi' })).toBeChecked();
  await expect(finestra.getByRole('checkbox', { name: 'Modena' })).not.toBeChecked();
  await expect(finestra.locator('input[type="email"], input[type="tel"]')).toHaveCount(0);
  await finestra.getByRole('checkbox', { name: 'Carpi' }).uncheck();
  await expect(finestra.getByRole('button', { name: 'Attiva gli avvisi' })).toBeDisabled();
  expect(errori).toEqual([]);
});

// Blocco 11: conteggio aperture, statistiche e primi passi per l'agenzia.
test('visita da QR: si conta una sola volta e "?da=qr" sparisce dall\'indirizzo', async ({ page }) => {
  const errori = raccogliErrori(page);
  const chiamate: any[] = [];
  await supabaseFinto(page);
  await page.route('https://test.supabase.co/rest/v1/rpc/registra_visita_manifesto', async (route) => {
    chiamate.push(JSON.parse(route.request().postData() || '{}'));
    return route.fulfill({ status: 200, contentType: 'application/json', body: 'true' });
  });
  await page.goto(`/manifesto/${ID}?da=qr`);
  await expect(page.getByRole('heading', { name: 'Persona di Prova' }).first()).toBeVisible();
  await expect.poll(() => chiamate.length).toBe(1);
  expect(chiamate[0]).toEqual({ p_manifesto: ID, p_origine: 'qr' });
  await expect.poll(() => new URL(page.url()).search).toBe('');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Persona di Prova' }).first()).toBeVisible();
  await expect.poll(() => chiamate.length).toBe(2);
  expect(chiamate[1].p_origine).toBe('link');
  expect(errori).toEqual([]);
});

test('agenzia senza manifesti: guida ai primi passi; con manifesti: numeri di visita', async ({ page }) => {
  const errori = raccogliErrori(page);
  const propria = { ...SCHEDA, user_id: UTENTE_AG, logo_url: null, scheda_pubblica: false, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' };
  await accediComeAgenzia(page);
  await supabaseCompleto(page, {
    profilo: { id: UTENTE_AG, email: 'agenzia@example.invalid', ruolo: 'agenzia', nome_completo: null, telefono: null },
    agenziaPropria: propria,
    agenzia: propria,
    manifesti: [],
  });
  await page.goto('/dashboard-agenzia/manifesti');
  await expect(page.getByTestId('primi-passi')).toBeVisible();
  await expect(page.getByText('Il primo manifesto in 10 minuti')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Crea il primo manifesto' })).toBeVisible();

  await page.unroute('https://test.supabase.co/**');
  await supabaseCompleto(page, {
    profilo: { id: UTENTE_AG, email: 'agenzia@example.invalid', ruolo: 'agenzia', nome_completo: null, telefono: null },
    agenziaPropria: propria,
    agenzia: propria,
    manifesti: [{ ...MANIFESTO, agenzia_id: propria.id, updated_at: '2026-12-01T09:00:00Z' }],
  });
  await page.route('https://test.supabase.co/rest/v1/rpc/agenzia_statistiche_manifesti', (route) =>
    route.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify([{ manifesto_id: ID, aperture: 12, dal_qr: 4, da_avviso: 3, pensieri: 2, omaggi: 1, avvisati: 7 }]),
    }),
  );
  await page.reload();
  const riga = page.getByTestId('statistiche-manifesto');
  await expect(riga).toContainText('12 aperture');
  await expect(riga).toContainText('4 dal QR');
  await expect(riga).toContainText('3 da notifica');
  await expect(riga).toContainText('avvisate 7 persone');
  expect(errori).toEqual([]);
});

// Blocco 12: ringraziamento della famiglia e libro dei pensieri.
test('manifesto con ringraziamento: blocco "La famiglia ringrazia"', async ({ page }) => {
  const errori = raccogliErrori(page);
  await supabaseFinto(page, [{ ...MANIFESTO, ringraziamento: 'Grazie di cuore\na tutti voi.' }]);
  await page.goto(`/manifesto/${ID}`);
  const blocco = page.getByRole('region', { name: 'La famiglia ringrazia' });
  await expect(blocco).toBeVisible();
  await expect(blocco).toContainText('Grazie di cuore');
  expect(errori).toEqual([]);
});

test('pagina famiglia: ringraziamento salvato con il token e libro solo con i pensieri approvati', async ({ page }) => {
  const errori = raccogliErrori(page);
  const TOKEN = 'f'.repeat(64);
  const chiamate: any[] = [];
  await page.route('https://test.supabase.co/**', async (route) => {
    const p = new URL(route.request().url()).pathname;
    const corpo = JSON.parse(route.request().postData() || '{}');
    const json = (d: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(d) });
    if (p.endsWith('/rpc/famiglia_pensieri')) {
      return json([
        { pensiero_id: '1', nome_defunto: 'Persona di Prova', nome: 'Anna', relazione: 'vicina', testo: 'Un abbraccio', approvato: true, creato_il: '2026-12-01T09:00:00Z' },
        { pensiero_id: '2', nome_defunto: 'Persona di Prova', nome: 'Bruno', relazione: null, testo: 'Da approvare', approvato: false, creato_il: '2026-12-02T09:00:00Z' },
      ]);
    }
    if (p.endsWith('/rpc/famiglia_manifesto')) {
      return json([{ manifesto_id: ID, nome_defunto: 'Persona di Prova', anni: 80, comune: 'Modena', data_morte: '1 dicembre 2026', funerale_giorno: 'Sabato 5 dicembre 2026', funerale_luogo: 'Duomo', ringraziamento: null, ringraziamento_il: null, agenzia: 'Agenzia di Prova' }]);
    }
    if (p.endsWith('/rpc/famiglia_ringrazia')) {
      chiamate.push(corpo);
      return json(corpo.p_testo.trim() || null);
    }
    return json([]);
  });
  await page.goto(`/famiglia/${TOKEN}`);
  await expect(page.getByRole('heading', { name: 'Persona di Prova' })).toBeVisible();

  const campo = page.getByLabel('Testo del ringraziamento');
  await campo.fill('La famiglia ringrazia tutti.');
  await page.getByRole('button', { name: 'Pubblica il ringraziamento' }).click();
  await expect.poll(() => chiamate.length).toBe(1);
  expect(chiamate[0]).toEqual({ p_token: TOKEN, p_testo: 'La famiglia ringrazia tutti.' });
  await expect(page.getByRole('button', { name: 'Togli dal manifesto' })).toBeVisible();

  const [libro] = await Promise.all([
    page.waitForEvent('popup'),
    page.getByRole('button', { name: 'Apri il libro (1 pensiero)' }).click(),
  ]);
  await expect(libro.locator('h1')).toHaveText('Persona di Prova');
  await expect(libro.locator('body')).toContainText('Un abbraccio');
  await expect(libro.locator('body')).not.toContainText('Da approvare');
  await expect(libro.locator('body')).toContainText('La famiglia ringrazia tutti.');
  expect(errori).toEqual([]);
});

// Blocco 13: cruscotto admin con aperture e iscritti agli avvisi, senza fiori.
test('cruscotto admin: aperture per agenzia e iscritti agli avvisi, niente fiori', async ({ page }) => {
  const errori = raccogliErrori(page);
  await accediComeAgenzia(page);
  await supabaseCompleto(page, { profilo: { id: UTENTE_AG, email: 'agenzia@example.invalid', ruolo: 'admin', nome_completo: null, telefono: null } });
  await page.route('https://test.supabase.co/rest/v1/rpc/admin_andamento', (route) =>
    route.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify([{
        agenzia_id: AG_ID, nome: 'Agenzia di Prova', email: 'ag@example.invalid', iscritta_il: '2026-11-01T00:00:00Z',
        manifesti_periodo: 2, manifesti_totali: 5, pensieri_periodo: 3,
        aperture_periodo: 40, aperture_qr: 11, aperture_avviso: 6, ultimo_manifesto: '2026-12-01T09:00:00Z',
      }]),
    }),
  );
  await page.route('https://test.supabase.co/rest/v1/rpc/admin_iscritti_avvisi', (route) =>
    route.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify({ totale: 3, per_comune: [{ comune: 'Modena', iscritti: 2 }, { comune: 'Carpi', iscritti: 1 }] }),
    }),
  );
  await page.route('https://test.supabase.co/rest/v1/rpc/sono_super_admin', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: 'true' }),
  );
  await page.goto('/admin/andamento');
  await expect(page.getByRole('heading', { name: /Andamento per agenzia/ })).toBeVisible();
  await expect(page.getByText('11 da QR · 6 da avviso')).toBeVisible();
  await expect(page.getByText('3 telefoni iscritti', { exact: false })).toBeVisible();
  await expect(page.getByText('Carpi 1')).toBeVisible();
  await expect(page.getByText(/fiori/i)).toHaveCount(0);
  await expect(page.getByText('Importo')).toHaveCount(0);
  expect(errori).toEqual([]);
});

// Pannello della campanella: non deve finire sotto il contenuto della pagina.
test('campanella: il pannello degli avvisi sta sopra la pagina', async ({ page }) => {
  const errori = raccogliErrori(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await accediComeAgenzia(page);
  await supabaseCompleto(page, { profilo: { id: UTENTE_AG, email: 'agenzia@example.invalid', ruolo: 'privato', nome_completo: null, telefono: null } });
  await page.goto('/bacheca');
  await page.getByRole('button', { name: 'Notifiche del Nucleo' }).click();
  const vuoto = page.getByText('Nessun avviso dal tuo Elenco Nucleo');
  await expect(vuoto).toBeVisible();
  // Il punto in mezzo al testo deve appartenere al pannello, non alla pagina sotto.
  const sopra = await vuoto.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!top && el.contains(top);
  });
  expect(sopra).toBe(true);
  expect(await page.locator('header').first().evaluate((h) => getComputedStyle(h).position)).toBe('sticky');
  expect(errori).toEqual([]);
});

test('service worker delle notifiche servito come JavaScript', async ({ request }) => {
  const r = await request.get('/sw.js');
  expect(r.status()).toBe(200);
  expect(r.headers()['content-type']).toContain('javascript');
  expect(await r.text()).toContain("addEventListener('push'");
});

// Blocco 14 — Fase 1: area agenzia con barra laterale e area super-admin.
const AGENZIA_PROPRIA = { ...SCHEDA, user_id: UTENTE_AG, logo_url: null, scheda_pubblica: false, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' };
const MODULI_BASE = { whatsapp: false, foto_cordogli: false, stanze: false, fiori: false, monitor: false, streaming: false, santini: false, altri_servizi: false };
const PROFILO_AG = { id: UTENTE_AG, email: 'agenzia@example.invalid', ruolo: 'agenzia', nome_completo: null, telefono: null };

test('area agenzia: KPI reali, azioni rapide, QR, ricerca rapida e voci senza 404', async ({ page }) => {
  const errori = raccogliErrori(page);
  await accediComeAgenzia(page);
  await supabaseCompleto(page, {
    profilo: PROFILO_AG,
    agenziaPropria: AGENZIA_PROPRIA,
    manifesti: [{ ...MANIFESTO, agenzia_id: AG_ID, archiviato_il: null }],
  });
  const json = (route: any, d: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(d) });
  let periodoChiesto: number[] = [];
  await page.route('https://test.supabase.co/rest/v1/rpc/agenzia_andamento', (route) => {
    periodoChiesto.push(JSON.parse(route.request().postData() || '{}').p_giorni);
    return json(route, [{ nome: 'Agenzia di Prova', pensieri_periodo: 4, omaggi_periodo: 9, aperture_periodo: 27, manifesti_periodo: 1 }]);
  });
  await page.route('https://test.supabase.co/rest/v1/rpc/agenzia_pensieri', (route) =>
    json(route, [
      { pensiero_id: 'p1', manifesto_id: ID, nome_defunto: 'Persona di Prova', nome: 'Anna', relazione: null, testo: 'Un abbraccio', approvato: false, creato_il: '2026-12-01T09:00:00Z' },
      { pensiero_id: 'p2', manifesto_id: ID, nome_defunto: 'Persona di Prova', nome: 'Bruno', relazione: null, testo: 'Ciao', approvato: true, creato_il: '2026-12-01T09:00:00Z' },
    ]),
  );
  await page.route('https://test.supabase.co/rest/v1/rpc/mia_configurazione_agenzia', (route) =>
    json(route, { stato: 'attiva', moduli: { whatsapp: true, stanze: false, fiori: false, altri_servizi: false } }),
  );
  await page.route('https://test.supabase.co/rest/v1/manifesti*', (route) => {
    if (route.request().method() === 'HEAD') {
      return route.fulfill({ status: 200, headers: { 'content-range': '*/3', 'access-control-expose-headers': 'content-range' }, body: '' });
    }
    return route.fallback();
  });

  await page.goto('/dashboard-agenzia');
  await expect(page.getByRole('heading', { name: 'Agenzia di Prova', level: 1 })).toBeVisible();
  await expect(page.getByTestId('kpi-pubblicati')).toContainText('3');
  await expect(page.getByTestId('kpi-cordogli')).toContainText('4');
  await expect(page.getByTestId('kpi-omaggi')).toContainText('9');
  await expect(page.getByTestId('kpi-visite')).toContainText('27');
  expect(periodoChiesto).toContain(7);
  await page.getByRole('tab', { name: '30 giorni' }).click();
  await expect.poll(() => periodoChiesto.includes(30)).toBe(true);

  // Azioni rapide: badge rosso dei cordogli in attesa, ultimi manifesti con stato
  // su telefono il badge sta sotto l'agenda, su desktop nelle azioni rapide: uno solo è visibile
  await expect(page.getByLabel('1 cordogli in attesa').filter({ visible: true })).toBeVisible();
  await expect(page.getByTestId('manifesto-recente').first()).toContainText('Persona di Prova');
  await expect(page.getByTestId('manifesto-recente').first()).toContainText('Pubblicato');

  // Generatore QR: anteprima e link con ?da=qr
  await page.getByRole('button', { name: /Generatore QR code/ }).click();
  await expect(page.getByTestId('qr-anteprima').locator('svg')).toBeVisible();
  await expect(page.getByText(`/manifesto/${ID}?da=qr`)).toBeVisible();
  await page.getByRole('button', { name: 'Chiudi' }).click();

  // Ricerca rapida Ctrl+K: trova il defunto e i comandi
  await page.keyboard.press('Control+k');
  const cerca = page.getByRole('dialog', { name: 'Ricerca rapida' });
  await expect(cerca).toBeVisible();
  await cerca.getByLabel('Cerca').fill('prova');
  await expect(cerca.getByText('Persona di Prova').first()).toBeVisible();
  await cerca.getByLabel('Cerca').fill('report');
  await cerca.getByLabel('Cerca').press('Enter');
  await expect(page).toHaveURL(/\/dashboard-agenzia\/report$/);

  // Voce delle fasi successive: pagina pulita, mai 404; sezione sconosciuta = Dashboard
  await page.goto('/dashboard-agenzia/utenti');
  await expect(page.getByRole('heading', { name: 'Utenti e operatori' })).toBeVisible();
  await page.goto('/dashboard-agenzia/non-esiste');
  await expect(page.getByTestId('kpi-visite')).toBeVisible();

  // Altri servizi: stato dei moduli deciso dal super-admin
  await page.goto('/dashboard-agenzia/servizi');
  await expect(page.getByTestId('badge-whatsapp')).toHaveText('Attivo');
  await expect(page.getByTestId('badge-fiori')).toHaveText('Servizio attivabile');

  // Menu laterale su telefono: cassetto con le voci e badge
  await page.getByRole('button', { name: 'Apri menu' }).click();
  const menu = page.getByRole('dialog', { name: 'Menu' });
  await expect(menu.getByRole('button', { name: /Cordogli/ }).first()).toBeVisible();
  await menu.getByRole('button', { name: /Dati aziendali/ }).click();
  await expect(page).toHaveURL(/\/dashboard-agenzia\/dati-aziendali$/);
  expect(errori).toEqual([]);
});

test('agenzia sospesa: nessun accesso all\'area, messaggio chiaro', async ({ page }) => {
  const errori = raccogliErrori(page);
  await accediComeAgenzia(page);
  await supabaseCompleto(page, { profilo: PROFILO_AG, agenziaPropria: AGENZIA_PROPRIA });
  await page.route('https://test.supabase.co/rest/v1/rpc/mia_configurazione_agenzia', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ stato: 'sospesa', moduli: {} }) }),
  );
  await page.goto('/dashboard-agenzia');
  await expect(page.getByRole('heading', { name: 'Account sospeso' })).toBeVisible();
  await expect(page.getByTestId('kpi-visite')).toHaveCount(0);
  expect(errori).toEqual([]);
});

test('/admin: il ruolo admin nel profilo non basta, serve il super-admin nel database', async ({ page }) => {
  const errori = raccogliErrori(page);
  await accediComeAgenzia(page);
  await supabaseCompleto(page, { profilo: { ...PROFILO_AG, ruolo: 'admin' } });
  await page.route('https://test.supabase.co/rest/v1/rpc/sono_super_admin', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: 'false' }),
  );
  await page.goto('/admin/agenzie');
  await expect(page).toHaveURL(/\/bacheca$/);
  expect(errori).toEqual([]);
});

test('/admin super-admin: panoramica, approvazione con registro, rifiuto con nota', async ({ page }) => {
  const errori = raccogliErrori(page);
  const chiamate: { fn: string; corpo: any }[] = [];
  await accediComeAgenzia(page);
  await supabaseCompleto(page, { profilo: { ...PROFILO_AG, ruolo: 'admin' } });
  const json = (route: any, d: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(d) });
  await page.route('https://test.supabase.co/rest/v1/rpc/**', (route) => {
    const fn = new URL(route.request().url()).pathname.split('/').pop()!;
    const corpo = JSON.parse(route.request().postData() || '{}');
    chiamate.push({ fn, corpo });
    if (fn === 'sono_super_admin') return json(route, true);
    if (fn === 'admin_panoramica') {
      return json(route, {
        agenzie_attive: 5, agenzie_in_attesa: 2, agenzie_sospese: 1, agenzie_rifiutate: 0, manifesti_oggi: 3, manifesti_30g: 40,
        manifesti_online: 12, cordogli_totali: 88, cordogli_in_attesa: 4, errori_24h: 0, errori_7g: 2, richieste_aperte: 1,
      });
    }
    if (fn === 'admin_agenzie') {
      return json(route, [
        { utente_id: 'u1', email: 'nuova@example.invalid', nome_completo: 'Onoranze Nuove', registrato_il: '2026-12-01T09:00:00Z', stato: 'in_attesa', nota_interna: null, stato_aggiornato_il: null, agenzia_id: null, nome_agenzia: null, comune: null, telefono: null, moduli: {}, manifesti_totali: 0, manifesti_online: 0, ultimo_manifesto: null },
        { utente_id: 'u2', email: 'attiva@example.invalid', nome_completo: null, registrato_il: '2026-11-01T09:00:00Z', stato: 'attiva', nota_interna: null, stato_aggiornato_il: null, agenzia_id: AG_ID, nome_agenzia: 'Agenzia di Prova', comune: 'Modena', telefono: '059 000000', moduli: { ...MODULI_BASE }, manifesti_totali: 4, manifesti_online: 2, ultimo_manifesto: null },
      ]);
    }
    return json(route, []);
  });

  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'Panoramica piattaforma' })).toBeVisible();
  await expect(page.getByTestId('adm-attive')).toContainText('5');
  await expect(page.getByTestId('adm-attesa')).toContainText('2');

  await page.goto('/admin/agenzie');
  await expect(page.getByTestId('riga-agenzia')).toHaveCount(2);
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Approva' }).click();
  await expect.poll(() => chiamate.find((c) => c.fn === 'admin_imposta_stato_agenzia')?.corpo).toEqual({ p_utente: 'u1', p_azione: 'approva', p_nota: null });

  page.once('dialog', (d) => d.accept('Non è del territorio'));
  await page.getByRole('button', { name: 'Rifiuta' }).click();
  await expect.poll(() => chiamate.filter((c) => c.fn === 'admin_imposta_stato_agenzia').at(-1)?.corpo).toEqual({ p_utente: 'u1', p_azione: 'rifiuta', p_nota: 'Non è del territorio' });

  // Modulo acceso per l'agenzia attiva
  await page.getByRole('checkbox', { name: 'WhatsApp' }).check();
  await expect.poll(() => chiamate.find((c) => c.fn === 'admin_imposta_moduli')?.corpo).toEqual({
    p_agenzia: AG_ID, p_moduli: { ...MODULI_BASE, whatsapp: true },
  });
  for (const s of ['moderazione', 'richieste', 'audit']) {
    await page.goto(`/admin/${s}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  }
  expect(errori).toEqual([]);
});

// ---------------------------------------------------------------------------
// Fase 2 (Blocco 15): editor manifesti a 6 schede, anteprima, pagina pubblica con i nuovi campi
// ---------------------------------------------------------------------------
const NUOVI_CAMPI = {
  tipo_avviso: 'Trigesimo', titolo: 'Dott.', seconda_riga: 'ved. Verdi', terza_riga: 'già insegnante', localita: 'Baggiovara',
  altri_comuni: ['Carpi'], citazione: 'Nel cuore di chi resta', apertura: "È mancato all'affetto dei suoi cari",
  corpo_testo: 'Lo ricordano **con affetto** i familiari.\n\nSecondo paragrafo.', firma_impresa: 'Agenzia di Prova',
  partenza_data: isoTraGiorni(1), partenza_ora: '09:15', partenza_luogo: 'Casa del defunto', chiusura_feretro_ora: '09:00',
  funerale_maps_url: 'https://www.google.com/maps/search/?api=1&query=Chiesa', rosario_data: isoTraGiorni(0), rosario_ora: '18:00',
  rosario_luogo: 'Chiesa del rosario di prova', commiato_posizione: 'Campo 4', foto_url: 'https://test.supabase.co/storage/v1/object/public/manifesti-foto/x/foto.jpg',
  mostra_epigrafe: true, immagine_manifesto_url: 'https://test.supabase.co/storage/v1/object/public/manifesti-foto/x/epigrafe.jpg',
  nome_visualizzato: 'Mario Verdi',
};

test('pagina pubblica: nuovi campi dell\'editor, link Maps, foto ed epigrafe', async ({ page }) => {
  const errori = raccogliErrori(page);
  await supabaseFinto(page, [{ ...MANIFESTO, ...NUOVI_CAMPI }]);
  await page.goto(`/manifesto/${ID}`);
  await expect(page.getByRole('heading', { name: /Dott\. Persona di Prova/ })).toBeVisible();
  await expect(page.getByText('ved. Verdi')).toBeVisible();
  await expect(page.getByText('Trigesimo', { exact: true })).toBeVisible();
  await expect(page.getByText('Nel cuore di chi resta')).toBeVisible();
  await expect(page.locator('strong', { hasText: 'con affetto' })).toBeVisible();
  await expect(page.getByText('Chiusura feretro e partenza')).toBeVisible();
  await expect(page.getByText('Chiesa del rosario di prova')).toBeVisible();
  await expect(page.getByRole('link', { name: /Apri su Google Maps/ })).toHaveAttribute('href', /google\.com\/maps/);
  await expect(page.getByAltText(/Fotografia di/)).toBeVisible();
  await expect(page.getByAltText('Epigrafe del manifesto')).toBeVisible();
  expect(errori).toEqual([]);
});

test('pagina pubblica: cordogli e omaggi nascosti non compaiono', async ({ page }) => {
  const errori = raccogliErrori(page);
  await supabaseFinto(page, [{ ...MANIFESTO, cordogli_nascosti: true, omaggi_nascosti: true }]);
  await page.goto(`/manifesto/${ID}`);
  await expect(page.getByRole('heading', { name: /Persona di Prova/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Lascia un Pensiero/ })).toHaveCount(0);
  await expect(page.getByText(/Pensieri e cordogli/)).toHaveCount(0);
  await expect(page.getByText(/Deponi un fiore|Un fiore/)).toHaveCount(0);
  expect(errori).toEqual([]);
});

test('anteprima: usa la pagina pubblica vera, senza recapiti, non indicizzabile', async ({ page }) => {
  const errori = raccogliErrori(page);
  await supabaseFinto(page);
  await page.addInitScript(() =>
    sessionStorage.setItem('vicini:anteprima-manifesto', JSON.stringify({
      id: 'anteprima', nome: 'Luigi Anteprima', anni: 70, nascita: '', morte: '1 dicembre 2026', comune: 'Modena', rito: 'Civile',
      cameraArdente: { luogo: '', indirizzo: '', orari: '', indicazioni: '' },
      funerale: { giorno: 'Sabato 5 dicembre 2026', ora: '10:00', luogo: 'Chiesa di Anteprima', indirizzo: '', dettagli: '' },
      commiato: { tipo: 'Cremazione', luogo: '', cimitero: '' }, agenzia: '', pubblicato: 'oggi', pensieri: [], citazione: 'Una citazione di prova',
    })),
  );
  await page.goto('/anteprima-manifesto');
  await expect(page.getByRole('heading', { name: /Luigi Anteprima/ })).toBeVisible();
  await expect(page.getByText('Una citazione di prova')).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
  expect(errori).toEqual([]);
});

async function apriEditorNuovo(page: Page, extra: Record<string, unknown> = {}) {
  await accediComeAgenzia(page);
  await supabaseCompleto(page, { profilo: PROFILO_AG, agenziaPropria: AGENZIA_PROPRIA, manifesti: [{ ...MANIFESTO, agenzia_id: AG_ID, archiviato_il: null }], ...extra });
  await page.goto('/dashboard-agenzia');
  await page.getByRole('button', { name: /Nuovo manifesto/ }).first().click();
  await expect(page.getByRole('dialog', { name: 'Nuovo manifesto' })).toBeVisible();
}

test('editor: 6 schede, nome e età automatici, scorciatoie di data, pubblicazione bloccata', async ({ page }) => {
  const errori = raccogliErrori(page);
  await apriEditorNuovo(page);
  const schede = page.getByRole('tablist', { name: 'Sezioni del manifesto' }).getByRole('tab');
  await expect(schede).toHaveText([/Dati/, /Testi/, /Cerimonia e Luoghi/, /Immagini/, /Opzioni/, /Operatori/]);
  await expect(page.getByRole('button', { name: 'Importa da Epigrafe (AI OCR)' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Anteprima pubblicazione' })).toBeVisible();

  // nome visualizzato compilato da nome e cognome, ma modificabile
  await page.getByLabel('Nome', { exact: true }).fill('Mario');
  await page.getByLabel('Cognome', { exact: true }).fill('Verdi');
  await expect(page.getByLabel(/Nome visualizzato/)).toHaveValue('Mario Verdi');
  await page.getByLabel(/Nome visualizzato/).fill('Mario Verdi detto Lino');
  await page.getByLabel('Nome', { exact: true }).fill('Marione');
  await expect(page.getByLabel(/Nome visualizzato/)).toHaveValue('Mario Verdi detto Lino');

  // età calcolata dalle date; "Ieri" e "Oggi" riempiono la data del decesso
  await page.getByLabel('Data di nascita').fill('1940-01-01');
  await page.getByRole('button', { name: 'Ieri', exact: true }).click();
  const ieri = isoTraGiorni(-1);
  await expect(page.getByLabel(/Data del decesso/)).toHaveValue(ieri);
  const eta = new Date(`${ieri}T12:00:00Z`).getUTCFullYear() - 1940 - (ieri.slice(5) < '01-01' ? 1 : 0);
  await expect(page.getByLabel(/^Età/)).toHaveValue(String(eta));
  await page.getByLabel(/^Età/).fill('99');
  await page.getByLabel('Data di nascita').fill('1941-01-01');
  await expect(page.getByLabel(/^Età/)).toHaveValue('99'); // modificata a mano: non si tocca più

  // scheda Cerimonia: +1gg e link Maps generato
  await page.getByRole('tab', { name: /Cerimonia e Luoghi/ }).click();
  await page.getByRole('button', { name: '+1gg' }).nth(1).click();
  await expect(page.getByLabel(/Data del funerale/)).toHaveValue(isoTraGiorni(1));
  await page.getByLabel(/Chiesa \/ luogo del funerale/).fill('Chiesa di San Pietro');
  await page.getByRole('button', { name: 'Genera link Maps' }).nth(1).click();
  await expect(page.locator('#ed-fun-maps')).toHaveValue(/google\.com\/maps\/search\/\?api=1&query=Chiesa%20di%20San%20Pietro/);

  // Pubblica con campi mancanti: finestra di blocco, nessuna chiamata di pubblicazione
  let pubblicazioni = 0;
  await page.route('https://test.supabase.co/rest/v1/manifesti*', (route) => {
    const r = route.request();
    if (r.method() !== 'GET' && r.method() !== 'HEAD') pubblicazioni += 1;
    return route.fallback();
  });
  await page.getByRole('button', { name: 'Pubblica', exact: true }).click();
  const blocco = page.getByRole('alertdialog', { name: /Non si può ancora pubblicare/ });
  await expect(blocco).toBeVisible();
  await expect(blocco).toContainText('Comune');
  await expect(blocco).toContainText('Rito');
  await blocco.getByRole('button', { name: 'Ho capito' }).click();
  expect(pubblicazioni).toBe(0);
  expect(errori).toEqual([]);
});

test('editor: salva bozza senza recapiti della famiglia (minimizzazione), niente nel browser dopo il salvataggio', async ({ page }) => {
  const errori = raccogliErrori(page);
  await apriEditorNuovo(page);
  const corpi: { url: string; metodo: string; corpo: any }[] = [];
  await page.route('https://test.supabase.co/rest/v1/**', (route) => {
    const r = route.request();
    if (r.method() === 'POST' || r.method() === 'PATCH') {
      corpi.push({ url: new URL(r.url()).pathname, metodo: r.method(), corpo: JSON.parse(r.postData() || '{}') });
      if (new URL(r.url()).pathname.startsWith('/rest/v1/manifesti_riservati')) return route.fulfill({ status: 201, body: '' });
    }
    return route.fallback();
  });

  // I campi dei recapiti della famiglia non esistono più
  await expect(page.getByText('Recapiti della famiglia')).toHaveCount(0);
  await expect(page.getByLabel('Email famiglia')).toHaveCount(0);
  await expect(page.getByLabel(/Telefono \/ WhatsApp famiglia/)).toHaveCount(0);

  await page.getByLabel('Nome', { exact: true }).fill('Anna');
  await page.getByLabel('Cognome', { exact: true }).fill('Bianchi');
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('vicini:bozza-editor:')).length)).toBe(1);

  await page.getByRole('button', { name: 'Salva bozza' }).click();
  await expect.poll(() => corpi.some((c) => c.url === '/rest/v1/manifesti')).toBe(true);
  const manif = corpi.find((c) => c.url === '/rest/v1/manifesti');
  // il manifesto nuovo è sempre una bozza e non contiene recapiti né operatori
  const riga = Array.isArray(manif!.corpo) ? manif!.corpo[0] : manif!.corpo;
  expect(riga.pubblicato).toBe(false);
  expect(riga.nome_defunto).toBe('Anna Bianchi');
  for (const k of ['email_famiglia', 'telefono_famiglia', 'operatori']) expect(riga).not.toHaveProperty(k);
  // senza operatori assegnati la tabella riservata non viene toccata
  expect(corpi.some((c) => c.url.startsWith('/rest/v1/manifesti_riservati'))).toBe(false);
  // salvato nel database: la copia locale sparisce
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('vicini:bozza-editor:')).length)).toBe(0);
  expect(errori).toEqual([]);
});

test('editor: bozza locale ritrovata, ripristina e scarta', async ({ page }) => {
  const errori = raccogliErrori(page);
  const bozza = { salvata: Date.now() - 60000, dati: { nome: 'Piero', cognome: 'Locale', nome_visualizzato: 'Piero Locale', comune: 'Carpi' } };
  await page.addInitScript((b) => localStorage.setItem(`vicini:bozza-editor:${'a0000000-0000-4000-8000-000000000001'}:nuovo`, b), JSON.stringify(bozza));
  await apriEditorNuovo(page);
  const banner = page.getByRole('status').filter({ hasText: 'Bozza locale disponibile' });
  await expect(banner).toBeVisible();
  await banner.getByRole('button', { name: 'Ripristina' }).click();
  await expect(banner).toHaveCount(0);
  await expect(page.getByLabel(/Nome visualizzato/)).toHaveValue('Piero Locale');
  await expect(page.getByLabel(/Comune/).first()).toHaveValue('Carpi');
  expect(errori).toEqual([]);
});

test('editor: anteprima in una finestra con la pagina pubblica, computer e telefono', async ({ page }) => {
  const errori = raccogliErrori(page);
  await apriEditorNuovo(page);
  await page.getByLabel('Nome', { exact: true }).fill('Carla');
  await page.getByLabel('Cognome', { exact: true }).fill('Anteprimi');
  await page.getByRole('button', { name: 'Anteprima pubblicazione' }).click();
  const finestra = page.getByRole('dialog', { name: 'Anteprima pubblicazione' });
  await expect(finestra).toBeVisible();
  const cornice = page.frameLocator('iframe[title="Anteprima computer"]');
  await expect(cornice.getByRole('heading', { name: /Carla Anteprimi/ })).toBeVisible();
  await finestra.getByRole('button', { name: 'Telefono' }).click();
  await expect(page.frameLocator('iframe[title="Anteprima telefono"]').getByRole('heading', { name: /Carla Anteprimi/ })).toBeVisible();
  await finestra.getByRole('button', { name: 'Chiudi anteprima' }).click();
  await expect(finestra).toHaveCount(0);
  expect(errori).toEqual([]);
});

test('editor: opzioni, operatori ed epigrafe', async ({ page }) => {
  const errori = raccogliErrori(page);
  await apriEditorNuovo(page);
  await page.getByRole('tab', { name: 'Opzioni' }).click();
  const cordogli = page.getByRole('switch', { name: /Nascondi i cordogli/ });
  await cordogli.click();
  await expect(cordogli).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('tab', { name: 'Immagini' }).click();
  await expect(page.getByRole('switch', { name: /Mostra epigrafe sul sito pubblico/ })).toBeDisabled();
  await page.getByRole('tab', { name: 'Operatori' }).click();
  await expect(page.getByText('Non ci sono ancora operatori')).toBeVisible();
  expect(errori).toEqual([]);
});

// Blocco 16 — Fase 4: report, anniversari, servizi attivabili, assistenza, note di rilascio.
const jsonRoute = (route: any, d: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(d) });

async function apriAreaAgenzia(page: Page, opz: { manifesti?: unknown[]; moduli?: Record<string, boolean> } = {}) {
  await accediComeAgenzia(page);
  await supabaseCompleto(page, { profilo: PROFILO_AG, agenziaPropria: AGENZIA_PROPRIA, manifesti: opz.manifesti ?? [] });
  await page.route('https://test.supabase.co/rest/v1/rpc/mia_configurazione_agenzia', (route) =>
    jsonRoute(route, { stato: 'attiva', moduli: { ...MODULI_BASE, ...(opz.moduli ?? {}) } }),
  );
}

test('report: 4 numeri reali, andamento 12 mesi e classifica con link al manifesto', async ({ page }) => {
  const errori = raccogliErrori(page);
  await apriAreaAgenzia(page);
  const chiesti: number[] = [];
  const serie = Array.from({ length: 12 }, (_, i) => ({ mese: `${i < 1 ? 2025 : 2026}-${String(((i + 11) % 12) + 1).padStart(2, '0')}`, manifesti: i === 11 ? 3 : 0, visite: i === 11 ? 40 : i }));
  await page.route('https://test.supabase.co/rest/v1/rpc/agenzia_report', (route) => {
    chiesti.push(JSON.parse(route.request().postData() || '{}').p_giorni);
    return jsonRoute(route, {
      giorni: 30,
      kpi: { manifesti_pubblicati: 3, visite_totali: 51, cordogli_ricevuti: 7, omaggi_ricevuti: 12 },
      serie,
      top: [
        { id: ID, nome_defunto: 'Persona di Prova', foto_url: null, comune: 'Modena', visite: 30, cordogli: 4 },
        { id: ID_PASSATO, nome_defunto: 'Seconda Persona', foto_url: null, comune: null, visite: 1, cordogli: 0 },
      ],
    });
  });
  await page.goto('/dashboard-agenzia/report');
  await expect(page.getByRole('heading', { name: 'Report e performance' })).toBeVisible();
  await expect(page.getByTestId('rep-pubblicati')).toContainText('3');
  await expect(page.getByTestId('rep-visite')).toContainText('51');
  await expect(page.getByTestId('rep-cordogli')).toContainText('7');
  await expect(page.getByTestId('rep-omaggi')).toContainText('12');
  await expect(page.getByRole('heading', { name: /Andamento ultimi 12 mesi/ })).toBeVisible();
  await expect(page.getByTestId('andamento-grafico')).toBeVisible();
  const righe = page.getByTestId('classifica-riga');
  await expect(righe).toHaveCount(2);
  await expect(righe.first()).toContainText('30 visite · 4 cordogli');
  await expect(righe.nth(1)).toContainText('1 visita · 0 cordogli');
  await expect(righe.first().getByRole('link', { name: 'Persona di Prova' })).toHaveAttribute('href', `/manifesto/${ID}`);
  expect(chiesti).toContain(30);
  await page.getByRole('tab', { name: '12 mesi' }).click();
  await expect.poll(() => chiesti.includes(365)).toBe(true);
  expect(errori).toEqual([]);
});

test('report con pochi dati: stato vuoto pulito, senza grafico rotto', async ({ page }) => {
  const errori = raccogliErrori(page);
  await apriAreaAgenzia(page);
  await page.route('https://test.supabase.co/rest/v1/rpc/agenzia_report', (route) =>
    jsonRoute(route, {
      giorni: 30,
      kpi: { manifesti_pubblicati: 0, visite_totali: 0, cordogli_ricevuti: 0, omaggi_ricevuti: 0 },
      serie: Array.from({ length: 12 }, (_, i) => ({ mese: `2026-${String(i + 1).padStart(2, '0')}`, manifesti: 0, visite: 0 })),
      top: [],
    }),
  );
  await page.goto('/dashboard-agenzia/report');
  await expect(page.getByTestId('rep-visite')).toContainText('0');
  await expect(page.getByTestId('andamento-vuoto')).toBeVisible();
  await expect(page.getByTestId('top-vuoto')).toBeVisible();
  expect(errori).toEqual([]);
});

test('anniversari: elenco dei prossimi 30 giorni e bozza precompilata, non pubblicata', async ({ page }) => {
  const errori = raccogliErrori(page);
  const tra = (g: number, anniFa: number) => {
    // L'anno è quello della data, non di oggi: a fine dicembre «tra 5 giorni» è già l'anno dopo.
    const [a, m, d] = isoTraGiorni(g).split('-');
    return `${Number(a) - anniFa}-${m}-${d}`;
  };
  const scritture: string[] = [];
  await apriAreaAgenzia(page, {
    manifesti: [
      { ...MANIFESTO, id: ID, agenzia_id: AG_ID, nome_defunto: 'Anna Rossi', nome: 'Anna', cognome: 'Rossi', nome_visualizzato: 'Anna Rossi', foto_url: 'https://foto.example/anna.jpg', data_nascita: '1940-05-01', data_morte: tra(5, 1), tipo_avviso: 'Annuncio', comune: 'Carpi' },
      { ...MANIFESTO, id: ID_PASSATO, agenzia_id: AG_ID, nome_defunto: 'Lontano Verdi', data_morte: tra(90, 2), tipo_avviso: 'Annuncio' },
      { ...MANIFESTO, id: '0b5c3a52-7d1e-4c1a-9a43-5f2d8c6e1a09', agenzia_id: AG_ID, nome_defunto: 'Recente Neri', data_morte: isoTraGiorni(-3), tipo_avviso: 'Annuncio' },
    ],
  });
  page.on('request', (r) => {
    if (['POST', 'PATCH'].includes(r.method()) && r.url().includes('/rest/v1/manifesti')) scritture.push(r.url());
  });
  await page.goto('/dashboard-agenzia/anniversari');
  const voci = page.getByTestId('anniversario');
  await expect(voci).toHaveCount(1);
  await expect(voci.first()).toContainText('Anna Rossi');
  await expect(voci.first()).toContainText('Primo anniversario');
  await expect(voci.first()).toContainText('Tra 5 giorni');
  await voci.first().getByRole('button', { name: 'Crea manifesto anniversario' }).click();
  await expect(page.getByLabel(/Nome visualizzato/)).toHaveValue('Anna Rossi');
  await expect(page.getByLabel('Comune *')).toHaveValue('Carpi');
  await expect(page.getByLabel(/Tipo di avviso/)).toHaveValue('Anniversario');
  expect(scritture).toEqual([]); // nulla viene scritto finché non si salva la bozza
  expect(errori).toEqual([]);
});

test('anniversari: stato vuoto elegante quando nessun decesso ricorre a breve', async ({ page }) => {
  const errori = raccogliErrori(page);
  await apriAreaAgenzia(page, { manifesti: [{ ...MANIFESTO, agenzia_id: AG_ID, data_morte: isoTraGiorni(-3) }] });
  await page.goto('/dashboard-agenzia/anniversari');
  await expect(page.getByTestId('anniversari-vuoto')).toBeVisible();
  expect(errori).toEqual([]);
});

test('servizi: 8 schede con badge, cosa include, WhatsApp con 3 opzioni senza prezzi, richiesta reale', async ({ page }) => {
  const errori = raccogliErrori(page);
  await apriAreaAgenzia(page, { moduli: { streaming: true } });
  const inviate: any[] = [];
  let aperta = false;
  await page.route('https://test.supabase.co/rest/v1/rpc/agenzia_invia_richiesta', (route) => {
    inviate.push(JSON.parse(route.request().postData() || '{}'));
    aperta = true;
    return jsonRoute(route, 1);
  });
  await page.route('https://test.supabase.co/rest/v1/rpc/agenzia_mie_richieste', (route) =>
    jsonRoute(route, aperta ? [{ id: 1, tipo: 'modulo', modulo: 'whatsapp', oggetto: 'Attivazione modulo WhatsApp', messaggio: null, stato: 'nuova', nota_admin: null, creata_il: '2026-12-07T10:00:00Z', aggiornata_il: '2026-12-07T10:00:00Z', urgenza: 'normale' }] : []),
  );
  await page.goto('/dashboard-agenzia/servizi');
  for (const k of ['whatsapp', 'foto_cordogli', 'stanze', 'fiori', 'monitor', 'streaming', 'santini', 'altri_servizi']) {
    await expect(page.getByTestId(`modulo-${k}`)).toBeVisible();
    await expect(page.getByTestId(`modulo-${k}`).getByText('Cosa include')).toBeVisible();
  }
  await expect(page.getByTestId('badge-streaming')).toHaveText('Attivo');
  await expect(page.getByTestId('badge-santini')).toHaveText('Servizio attivabile');
  await expect(page.getByTestId('modulo-streaming').getByRole('button', { name: 'Richiedi attivazione' })).toHaveCount(0);
  const opzioni = page.getByTestId('opzioni-whatsapp');
  await expect(opzioni).toContainText('Nessuno');
  await expect(opzioni).toContainText('Numero di servizio Vicini');
  await expect(opzioni).toContainText('Numero WhatsApp dell’impresa');
  expect(await page.locator('main').innerText()).not.toMatch(/€|euro|\/mese/i);

  await page.getByTestId('modulo-whatsapp').getByRole('button', { name: 'Richiedi attivazione' }).click();
  const dlg = page.getByRole('dialog', { name: /Richiedi attivazione WhatsApp/ });
  await dlg.getByLabel('Numero di servizio Vicini').check();
  await dlg.getByLabel(/Note per Vicini/).fill('Siamo in tre');
  await dlg.getByRole('button', { name: 'Invia richiesta' }).click();
  await expect.poll(() => inviate.length).toBe(1);
  expect(inviate[0]).toMatchObject({ p_tipo: 'modulo', p_modulo: 'whatsapp', p_oggetto: 'Attivazione modulo WhatsApp' });
  expect(inviate[0].p_messaggio).toContain('Opzione preferita: Numero di servizio Vicini');
  expect(inviate[0].p_messaggio).toContain('Siamo in tre');
  await expect(page.getByTestId('richiesta-aperta-whatsapp')).toContainText('Richiesta inviata');
  await expect(page.getByTestId('modulo-whatsapp').getByRole('button', { name: 'Richiedi attivazione' })).toHaveCount(0);
  expect(errori).toEqual([]);
});

test('pagina di un modulo (Stanze): stessa scheda, attivabile', async ({ page }) => {
  const errori = raccogliErrori(page);
  await apriAreaAgenzia(page);
  await page.goto('/dashboard-agenzia/stanze');
  await expect(page.getByRole('heading', { name: 'Stanze / Sale del commiato', level: 1 })).toBeVisible();
  await expect(page.getByTestId('badge-stanze')).toHaveText('Servizio attivabile');
  expect(errori).toEqual([]);
});

test('assistenza: urgenza inviata, storico con risposta di Vicini e contatto email', async ({ page }) => {
  const errori = raccogliErrori(page);
  await apriAreaAgenzia(page);
  const inviate: any[] = [];
  await page.route('https://test.supabase.co/rest/v1/rpc/agenzia_invia_richiesta', (route) => {
    inviate.push(JSON.parse(route.request().postData() || '{}'));
    return jsonRoute(route, 2);
  });
  await page.route('https://test.supabase.co/rest/v1/rpc/agenzia_mie_richieste', (route) =>
    jsonRoute(route, [
      { id: 9, tipo: 'assistenza', modulo: null, oggetto: 'Foto che non carica', messaggio: 'Dettagli', stato: 'chiusa', nota_admin: 'Risolto, riprova ora', creata_il: '2026-12-06T10:00:00Z', aggiornata_il: '2026-12-06T11:00:00Z', urgenza: 'alta' },
      { id: 8, tipo: 'modulo', modulo: 'santini', oggetto: 'Attivazione modulo Santini', messaggio: null, stato: 'nuova', nota_admin: null, creata_il: '2026-12-05T10:00:00Z', aggiornata_il: '2026-12-05T10:00:00Z', urgenza: 'normale' },
    ]),
  );
  await page.goto('/dashboard-agenzia/assistenza');
  await expect(page.getByTestId('contatti-assistenza').getByRole('link', { name: /@/ })).toHaveAttribute('href', /^mailto:.+@.+/);
  const storico = page.getByTestId('elenco-richieste');
  await expect(storico.getByRole('listitem')).toHaveCount(1); // solo l'assistenza, non le attivazioni
  await expect(storico).toContainText('Risposta di Vicini: Risolto, riprova ora');
  await expect(storico).toContainText('Urgente');
  await page.getByLabel('Oggetto').fill('Il manifesto non si pubblica');
  await page.getByText('Alta', { exact: true }).click();
  await page.getByLabel('Messaggio').fill('Resta in attesa');
  await page.getByRole('button', { name: 'Invia richiesta' }).click();
  await expect.poll(() => inviate.length).toBe(1);
  expect(inviate[0]).toMatchObject({ p_tipo: 'assistenza', p_oggetto: 'Il manifesto non si pubblica', p_urgenza: 'alta', p_modulo: null });
  expect(errori).toEqual([]);
});

test('note di rilascio: versioni reali, ricerca e filtro per tag', async ({ page }) => {
  const errori = raccogliErrori(page);
  await apriAreaAgenzia(page);
  await page.goto('/dashboard-agenzia/novita');
  const note = page.getByTestId('nota-rilascio');
  await expect(note.first()).toContainText('Blocco 18');
  const tutte = await note.count();
  expect(tutte).toBeGreaterThanOrEqual(5);
  await page.getByLabel('Cerca nelle note di rilascio').fill('anniversari');
  await expect(note).toHaveCount(1);
  await page.getByLabel('Cerca nelle note di rilascio').fill('zzzz');
  await expect(page.getByTestId('note-vuote')).toBeVisible();
  await page.getByLabel('Cerca nelle note di rilascio').fill('');
  await page.getByRole('button', { name: 'Sicurezza', exact: true }).click();
  expect(await note.count()).toBeLessThan(tutte);
  expect(errori).toEqual([]);
});

test('admin: richiesta di assistenza urgente visibile con agenzia e urgenza', async ({ page }) => {
  const errori = raccogliErrori(page);
  await accediComeAgenzia(page);
  await supabaseCompleto(page, { profilo: { ...PROFILO_AG, ruolo: 'admin' } });
  await page.route('https://test.supabase.co/rest/v1/rpc/**', (route) => {
    const fn = new URL(route.request().url()).pathname.split('/').pop()!;
    if (fn === 'sono_super_admin') return jsonRoute(route, true);
    if (fn === 'admin_richieste_servizi') {
      return jsonRoute(route, [
        { id: 1, agenzia_id: AG_ID, nome_agenzia: 'Agenzia di Prova', email: 'a@example.invalid', tipo: 'assistenza', modulo: null, oggetto: 'Non si pubblica', messaggio: 'Aiuto', stato: 'nuova', nota_admin: null, creata_il: '2026-12-07T10:00:00Z', aggiornata_il: '2026-12-07T10:00:00Z', urgenza: 'alta' },
        { id: 2, agenzia_id: AG_ID, nome_agenzia: 'Agenzia di Prova', email: 'a@example.invalid', tipo: 'modulo', modulo: 'santini', oggetto: 'Attivazione modulo Santini', messaggio: null, stato: 'nuova', nota_admin: null, creata_il: '2026-12-07T09:00:00Z', aggiornata_il: '2026-12-07T09:00:00Z', urgenza: 'normale' },
      ]);
    }
    return jsonRoute(route, []);
  });
  await page.goto('/admin/richieste');
  const r = page.getByTestId('richiesta-admin');
  await expect(r).toHaveCount(2);
  await expect(r.first()).toContainText('Agenzia di Prova');
  await expect(r.first().getByTestId('urgenza-admin')).toContainText('alta');
  await expect(r.nth(1)).toContainText('Modulo Santini');
  expect(errori).toEqual([]);
});

test('telefono 375px: nessuno scorrimento orizzontale nelle pagine della dashboard agenzia', async ({ page }) => {
  const errori = raccogliErrori(page);
  await page.setViewportSize({ width: 375, height: 800 });
  await apriAreaAgenzia(page, { manifesti: [{ ...MANIFESTO, agenzia_id: AG_ID, nome_defunto: 'Un nome molto molto lungo di una persona di prova che deve andare a capo' }] });
  await page.route('https://test.supabase.co/rest/v1/rpc/agenzia_report', (route) =>
    jsonRoute(route, {
      giorni: 30,
      kpi: { manifesti_pubblicati: 1234, visite_totali: 98765, cordogli_ricevuti: 321, omaggi_ricevuti: 4567 },
      serie: Array.from({ length: 12 }, (_, i) => ({ mese: `2026-${String(i + 1).padStart(2, '0')}`, manifesti: i, visite: i * 100 })),
      top: [{ id: ID, nome_defunto: 'Un nome molto molto lungo di una persona di prova che deve andare a capo', foto_url: null, comune: 'Castelfranco Emilia', visite: 30, cordogli: 4 }],
    }),
  );
  for (const sezione of ['dashboard', 'manifesti', 'report', 'anniversari', 'cordogli', 'servizi', 'whatsapp', 'sedi', 'utenti', 'dati-aziendali', 'assistenza', 'novita']) {
    await page.goto(`/dashboard-agenzia/${sezione}`);
    await expect(page.getByRole('heading').first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    const { sw, iw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
    expect(sw, `scorrimento orizzontale in /${sezione}`).toBeLessThanOrEqual(iw);
  }
  expect(errori).toEqual([]);
});

test('telefono 375px: cassetto del menu e 6 schede dell\'editor senza scorrimento orizzontale', async ({ page }) => {
  const errori = raccogliErrori(page);
  await page.setViewportSize({ width: 375, height: 800 });
  const larghezzaOk = async (dove: string) => {
    const { sw, iw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
    expect(sw, `scorrimento orizzontale: ${dove}`).toBeLessThanOrEqual(iw);
  };
  await apriEditorNuovo(page);
  const dialogo = page.getByRole('dialog', { name: 'Nuovo manifesto' });
  const schede = page.getByRole('tablist', { name: 'Sezioni del manifesto' }).getByRole('tab');
  const n = await schede.count();
  expect(n).toBe(6);
  for (let i = 0; i < n; i++) {
    await schede.nth(i).click();
    await larghezzaOk(`editor, scheda ${i + 1}`);
    const eccede = await dialogo.evaluate((el) => {
      // il contenuto del modulo non deve essere più largo dello schermo (la sola riga delle schede può scorrere)
      const larghi = Array.from(el.querySelectorAll<HTMLElement>('*')).filter((e) => !e.closest('[role="tablist"]') && e.getBoundingClientRect().right > window.innerWidth + 1 && e.getBoundingClientRect().width > 0 && getComputedStyle(e).position !== 'fixed');
      return larghi.slice(0, 3).map((e) => `${e.tagName}.${e.className}`.slice(0, 80));
    });
    expect(eccede, `elementi fuori schermo nella scheda ${i + 1}`).toEqual([]);
  }
  await page.getByRole('button', { name: /Annulla|Chiudi/ }).first().click().catch(() => undefined);

  await page.goto('/dashboard-agenzia/servizi');
  await page.getByRole('button', { name: 'Apri menu' }).click();
  await expect(page.getByRole('dialog', { name: 'Menu' })).toBeVisible();
  await larghezzaOk('cassetto menu');

  expect(errori).toEqual([]);
});

test('telefono 375px: area admin senza scorrimento orizzontale', async ({ page }) => {
  const errori = raccogliErrori(page);
  await page.setViewportSize({ width: 375, height: 800 });
  await accediComeAgenzia(page);
  await supabaseCompleto(page, { profilo: { ...PROFILO_AG, ruolo: 'admin' } });
  await page.route('https://test.supabase.co/rest/v1/rpc/**', (route) => {
    const fn = new URL(route.request().url()).pathname.split('/').pop()!;
    if (fn === 'sono_super_admin') return jsonRoute(route, true);
    if (fn === 'admin_richieste_servizi') {
      return jsonRoute(route, [{ id: 1, agenzia_id: AG_ID, nome_agenzia: 'Onoranze Funebri Con Un Nome Molto Lungo', email: 'indirizzo.molto.lungo.di.prova@example.invalid', tipo: 'assistenza', modulo: null, oggetto: 'Una richiesta con un oggetto molto lungo che deve andare a capo', messaggio: 'Aiuto', stato: 'nuova', nota_admin: null, creata_il: '2026-12-07T10:00:00Z', aggiornata_il: '2026-12-07T10:00:00Z', urgenza: 'alta' }]);
    }
    return jsonRoute(route, fn === 'admin_panoramica' ? { agenzie_attive: 5, agenzie_in_attesa: 2, agenzie_sospese: 1, agenzie_rifiutate: 0, manifesti_oggi: 3, manifesti_30g: 40, manifesti_online: 12, cordogli_totali: 88, cordogli_in_attesa: 4, errori_24h: 0, errori_7g: 2, richieste_aperte: 1 } : []);
  });
  for (const sezione of ['panoramica', 'agenzie', 'moderazione', 'richieste', 'audit']) {
    await page.goto(`/admin/${sezione}`);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    const { sw, iw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
    expect(sw, `scorrimento orizzontale in /admin/${sezione}`).toBeLessThanOrEqual(iw);
  }
  expect(errori).toEqual([]);
});


// ---------------------------------------------------------------------------
// Blocco 17 — Fase 3: cordogli, dati aziendali, sedi, utenti e operatori
// ---------------------------------------------------------------------------
const CORDOGLI = [
  { pensiero_id: 'c1', manifesto_id: ID, nome_defunto: 'Persona di Prova', foto_url: null, nome: 'Anna Rossi', relazione: 'amica', testo: 'Un abbraccio forte alla famiglia', approvato: false, stato: 'attesa', privato: false, recapito: '333 111 2222', creato_il: '2026-12-03T09:00:00Z', approvato_il: null, modificato_il: null },
  { pensiero_id: 'c2', manifesto_id: ID, nome_defunto: 'Persona di Prova', foto_url: null, nome: 'Bruno Verdi', relazione: null, testo: 'Sentite condoglianze', approvato: true, stato: 'approvato', privato: false, recapito: null, creato_il: '2026-12-02T09:00:00Z', approvato_il: '2026-12-02T10:00:00Z', modificato_il: null },
  { pensiero_id: 'c3', manifesto_id: ID, nome_defunto: 'Persona di Prova', foto_url: null, nome: 'Carla Neri', relazione: 'vicina', testo: 'Solo per voi, con affetto', approvato: false, stato: 'respinto', privato: true, recapito: null, creato_il: '2026-12-01T09:00:00Z', approvato_il: null, modificato_il: null },
  { pensiero_id: 'c4', manifesto_id: ID, nome_defunto: 'Persona di Prova', foto_url: null, nome: 'Dario Blu', relazione: null, testo: 'Vi siamo vicini', approvato: true, stato: 'approvato', privato: true, recapito: null, creato_il: '2026-12-04T09:00:00Z', approvato_il: '2026-12-04T10:00:00Z', modificato_il: null },
];

test('gestione cordogli: KPI come filtri, ricerca, badge, azioni e stampa raccolta', async ({ page }) => {
  const errori = raccogliErrori(page);
  await apriAreaAgenzia(page, { manifesti: [{ ...MANIFESTO, agenzia_id: AG_ID }] });
  const chiamate: { fn: string; corpo: any }[] = [];
  await page.route('https://test.supabase.co/rest/v1/rpc/agenzia_pensieri', (route) => jsonRoute(route, CORDOGLI));
  for (const fn of ['agenzia_modera_pensiero', 'agenzia_modifica_pensiero']) {
    await page.route(`https://test.supabase.co/rest/v1/rpc/${fn}`, (route) => {
      chiamate.push({ fn, corpo: JSON.parse(route.request().postData() || '{}') });
      return jsonRoute(route, true);
    });
  }
  await page.goto('/dashboard-agenzia/cordogli');
  await expect(page.getByRole('heading', { name: 'Gestione cordogli' })).toBeVisible();

  await expect(page.getByTestId('kpi-tutti')).toContainText('4');
  await expect(page.getByTestId('kpi-attesa')).toContainText('1');
  await expect(page.getByTestId('kpi-approvato')).toContainText('2');
  await expect(page.getByTestId('kpi-respinto')).toContainText('1');
  await expect(page.getByTestId('cordoglio')).toHaveCount(4);
  // più recenti per primi
  await expect(page.getByTestId('cordoglio').first()).toContainText('Dario Blu');

  // Badge di stato e visibilità, recapito e date
  const anna = page.getByTestId('cordoglio').filter({ hasText: 'Anna Rossi' });
  await expect(anna).toContainText('In attesa');
  await expect(anna).toContainText('Pubblico');
  await expect(anna.getByTestId('recapito')).toHaveText('333 111 2222');
  await expect(page.getByTestId('cordoglio').filter({ hasText: 'Carla Neri' })).toContainText('Respinto');
  await expect(page.getByTestId('cordoglio').filter({ hasText: 'Carla Neri' })).toContainText('Privato');
  await expect(page.getByTestId('cordoglio').filter({ hasText: 'Bruno Verdi' })).toContainText('approvato il');

  // KPI cliccabile = filtro
  await page.getByTestId('kpi-respinto').click();
  await expect(page.getByTestId('cordoglio')).toHaveCount(1);
  await expect(page.getByTestId('kpi-respinto')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('kpi-tutti').click();
  await page.getByLabel('Ordinamento').selectOption('vecchi');
  await expect(page.getByTestId('cordoglio').first()).toContainText('Carla Neri');

  // Ricerca per mittente/testo e per defunto
  await page.getByLabel('Cerca per mittente o testo').fill('abbraccio');
  await expect(page.getByTestId('cordoglio')).toHaveCount(1);
  await page.getByLabel('Cerca per mittente o testo').fill('');
  await page.getByLabel('Cerca per defunto').fill('inesistente');
  await expect(page.getByTestId('nessun-cordoglio')).toBeVisible();
  await page.getByLabel('Cerca per defunto').fill('');

  // Azioni
  await anna.getByRole('button', { name: 'Approva' }).click();
  await expect.poll(() => chiamate.find((c) => c.fn === 'agenzia_modera_pensiero')?.corpo).toEqual({ p_pensiero: 'c1', p_azione: 'approva' });
  await anna.getByRole('button', { name: 'Respingi' }).click();
  await expect.poll(() => chiamate.filter((c) => c.fn === 'agenzia_modera_pensiero').length).toBe(2);
  expect(chiamate[1].corpo).toEqual({ p_pensiero: 'c1', p_azione: 'rifiuta' });
  await anna.getByRole('button', { name: 'Modifica refusi' }).click();
  await anna.getByLabel('Testo del cordoglio').fill('Un abbraccio forte alla famiglia.');
  await anna.getByRole('button', { name: 'Salva correzione' }).click();
  await expect.poll(() => chiamate.find((c) => c.fn === 'agenzia_modifica_pensiero')?.corpo).toEqual({ p_pensiero: 'c1', p_testo: 'Un abbraccio forte alla famiglia.' });
  page.once('dialog', (d) => void d.accept());
  await anna.getByRole('button', { name: 'Elimina' }).click();
  await expect.poll(() => chiamate.filter((c) => c.fn === 'agenzia_modera_pensiero').length).toBe(3);
  expect(chiamate.filter((c) => c.fn === 'agenzia_modera_pensiero')[2].corpo).toEqual({ p_pensiero: 'c1', p_azione: 'elimina' });

  // Stampa raccolta: nel libro solo gli approvati (anche privati) di quel manifesto
  const [popup] = await Promise.all([page.waitForEvent('popup'), page.getByRole('button', { name: 'Stampa raccolta' }).click()]);
  await popup.waitForLoadState();
  const testo = await popup.locator('body').innerText();
  expect(testo).toContain('Sentite condoglianze');
  expect(testo).toContain('Vi siamo vicini');
  expect(testo).not.toContain('Un abbraccio forte');
  expect(testo).not.toContain('Solo per voi');
  expect(errori).toEqual([]);
});

test('dati aziendali: dopo un salvataggio rifiutato il cursore va subito sul campo da correggere e non salta mentre si scrive', async ({ page }) => {
  await apriAreaAgenzia(page);
  await page.goto('/dashboard-agenzia/dati-aziendali');
  await page.getByLabel('Partita IVA').fill('12345678901');
  const ragione = page.getByLabel('Ragione sociale');
  const idRagione = await ragione.getAttribute('id');
  // Nello stesso istante: Salva, poi l'utente passa a un altro campo.
  const subito = await page.getByRole('button', { name: 'Salva', exact: true }).evaluate((b: HTMLElement, id) => {
    b.click();
    const attivo = document.activeElement?.id;
    document.getElementById(id!)!.focus();
    return attivo;
  }, idRagione);
  expect(subito).toBe('fiscale-partita_iva');
  await page.waitForTimeout(200);
  await expect(ragione).toBeFocused();
});

test('dati aziendali: dati fiscali riservati validati e salvati a parte, piano e accreditamento di sola lettura', async ({ page }) => {
  const errori = raccogliErrori(page);
  await apriAreaAgenzia(page);
  const upsert: any[] = [];
  const patch: any[] = [];
  await page.route('https://test.supabase.co/rest/v1/agenzia_fiscali*', (route) => {
    const m = route.request().method();
    if (m === 'POST' || m === 'PATCH') {
      upsert.push(JSON.parse(route.request().postData() || '{}'));
      return route.fulfill({ status: 201, contentType: 'application/json', body: '[]' });
    }
    return jsonRoute(route, []);
  });
  await page.route('https://test.supabase.co/rest/v1/agenzie*', (route) => {
    if (route.request().method() === 'PATCH') patch.push(JSON.parse(route.request().postData() || '{}'));
    return route.fallback();
  });
  await page.route('https://test.supabase.co/rest/v1/rpc/mia_configurazione_agenzia', (route) =>
    jsonRoute(route, { stato: 'attiva', piano: 'pro', ruolo_agenzia: 'titolare', moduli: { ...MODULI_BASE, whatsapp: true } }),
  );
  await page.goto('/dashboard-agenzia/dati-aziendali');
  await expect(page.getByTestId('piano')).toContainText('Pro');
  // Piano e accreditamento non sono campi modificabili
  await expect(page.getByLabel('Piano')).toHaveCount(0);

  await page.getByLabel('Partita IVA').fill('12345678901');
  await expect(page.getByText('La partita IVA ha 11 cifre e una cifra di controllo valida.')).toBeVisible();
  await page.getByRole('button', { name: 'Salva', exact: true }).click();
  await expect(page.getByText('Correggi i campi evidenziati prima di salvare.')).toBeVisible();
  expect(upsert).toHaveLength(0);

  await page.getByLabel('Partita IVA').fill('12345678903');
  await page.getByLabel('Ragione sociale').fill('Onoranze Prova S.r.l.');
  await page.getByLabel('Codice fiscale').fill('12345678903');
  // Pilota gratuito: niente campi di fatturazione (minimizzazione)
  await expect(page.getByLabel('Codice SDI')).toHaveCount(0);
  await expect(page.getByLabel('PEC')).toHaveCount(0);
  await page.getByRole('button', { name: 'Salva', exact: true }).click();
  await expect(page.getByText(/Dati aziendali salvati alle/)).toBeVisible();
  expect(upsert).toHaveLength(1);
  expect(upsert[0]).toMatchObject({ agenzia_id: AG_ID, partita_iva: '12345678903', codice_fiscale: '12345678903' });
  // I dati fiscali non finiscono mai nell'update pubblico della tabella agenzie
  for (const c of patch) for (const k of ['partita_iva', 'pec', 'codice_sdi', 'ragione_sociale']) expect(c).not.toHaveProperty(k);

  await page.getByRole('tab', { name: 'Servizi & GDPR' }).click();
  await expect(page.getByTestId('moduli-attivi')).toContainText('WhatsApp');
  await expect(page.getByTestId('moduli-non-attivi')).toContainText('Stanze');
  await expect(page.getByRole('link', { name: 'Termini d’uso' })).toHaveAttribute('href', '/termini');
  await expect(page.getByRole('link', { name: 'Informativa privacy' })).toHaveAttribute('href', '/privacy');
  await expect(page.getByRole('link', { name: /Richiedi la rimozione di dati/ })).toHaveAttribute('href', /^mailto:/);
  await expect(page.getByRole('link', { name: /DPA\): leggi e stampa/ })).toHaveAttribute('href', '/dpa');
  await expect(page.getByRole('link', { name: 'Richiedi la firma del DPA' })).toHaveAttribute('href', /^mailto:.*Firma%20DPA/);
  expect(errori).toEqual([]);
});

test('sedi: sede principale con Apri in Maps e filiali (aggiunta, validazione, eliminazione)', async ({ page }) => {
  const errori = raccogliErrori(page);
  await apriAreaAgenzia(page);
  let filiali: any[] = [{ id: 's1', nome: 'Filiale di Carpi', indirizzo: 'Via Roma 1', comune: 'Carpi', telefono: '059 111111', email: null, lat: null, lng: null, pubblica: true }];
  const inseriti: any[] = [];
  const cancellati: string[] = [];
  await page.route('https://test.supabase.co/rest/v1/agenzia_sedi*', (route) => {
    const m = route.request().method();
    if (m === 'POST') {
      const c = JSON.parse(route.request().postData() || '{}');
      inseriti.push(c);
      filiali = [...filiali, { id: 's2', ...c }];
      return route.fulfill({ status: 201, contentType: 'application/json', body: '[]' });
    }
    if (m === 'DELETE') {
      cancellati.push(route.request().url());
      filiali = filiali.filter((f) => f.id !== 's1');
      return route.fulfill({ status: 204, body: '' });
    }
    return jsonRoute(route, filiali);
  });
  await page.goto('/dashboard-agenzia/sedi');
  await expect(page.getByRole('heading', { name: 'Sedi', level: 1 })).toBeVisible();
  const principale = page.getByTestId('sede-principale');
  await expect(principale.getByRole('link', { name: /Apri in Maps/ })).toHaveAttribute('href', /google\.com\/maps\/search\/\?api=1&query=/);
  await expect(page.getByTestId('filiale')).toHaveCount(1);
  await expect(page.getByTestId('filiale').first()).toContainText('Filiale di Carpi');

  await page.getByRole('button', { name: 'Aggiungi filiale' }).click();
  await page.getByRole('button', { name: 'Salva sede' }).click();
  await expect(page.getByText(/Indica un nome per la sede/)).toBeVisible();
  expect(inseriti).toHaveLength(0);
  await page.getByLabel('Nome della sede *').fill('Filiale di Soliera');
  await page.getByLabel('Latitudine (facoltativa)').fill('44.7');
  await page.getByRole('button', { name: 'Salva sede' }).click();
  await expect(page.getByText(/sia latitudine sia longitudine/)).toBeVisible();
  await page.getByLabel('Latitudine (facoltativa)').fill('');
  await page.getByRole('button', { name: 'Salva sede' }).click();
  await expect(page.getByTestId('filiale')).toHaveCount(2);
  expect(inseriti[0]).toMatchObject({ agenzia_id: AG_ID, nome: 'Filiale di Soliera', pubblica: true, lat: null, lng: null });

  page.once('dialog', (d) => void d.accept());
  await page.getByTestId('filiale').first().getByRole('button', { name: 'Elimina' }).click();
  await expect(page.getByTestId('filiale')).toHaveCount(1);
  expect(cancellati).toHaveLength(1);
  expect(errori).toEqual([]);
});

test('utenti e operatori: due entità distinte, invito, ruolo, operatori con telefono e ricerca', async ({ page }) => {
  const errori = raccogliErrori(page);
  await apriAreaAgenzia(page);
  const inviti: any[] = [];
  const operatoriInseriti: any[] = [];
  let operatori: any[] = [{ id: 'o1', nome: 'Mario Bianchi', telefono: '333 123 4567', attivo: true }];
  await page.route('https://test.supabase.co/rest/v1/rpc/agenzia_utenti_elenco', (route) =>
    jsonRoute(route, [
      { id: 'u0', email: 'agenzia@example.invalid', nome: 'Titolare Prova', ruolo: 'agency_admin', stato: 'attivo', proprietario: true, creato_il: '2026-01-01T00:00:00Z', accettato_il: '2026-01-01T00:00:00Z' },
      { id: 'u1', email: 'collega@example.invalid', nome: null, ruolo: 'agency_staff', stato: 'invitato', proprietario: false, creato_il: '2026-02-01T00:00:00Z', accettato_il: null },
    ]),
  );
  await page.route('https://test.supabase.co/rest/v1/rpc/agenzia_invita_utente', (route) => {
    inviti.push(JSON.parse(route.request().postData() || '{}'));
    return jsonRoute(route, 'u2');
  });
  await page.route('https://test.supabase.co/rest/v1/agenzia_operatori*', (route) => {
    if (route.request().method() === 'POST') {
      const c = JSON.parse(route.request().postData() || '{}');
      operatoriInseriti.push(c);
      operatori = [...operatori, { id: 'o2', attivo: true, ...c }];
      return route.fulfill({ status: 201, contentType: 'application/json', body: '[]' });
    }
    return jsonRoute(route, operatori);
  });
  await page.goto('/dashboard-agenzia/utenti');
  await expect(page.getByRole('heading', { name: 'Utenti', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Operatori', exact: true })).toBeVisible();
  await expect(page.getByTestId('utente')).toHaveCount(2);
  await expect(page.getByTestId('utente').first()).toContainText('Titolare');
  await expect(page.getByTestId('utente').nth(1)).toContainText('Invitato');
  await expect(page.getByTestId('operatore')).toContainText('333 123 4567');

  await page.getByLabel('Email della persona da invitare').fill('non-una-email');
  await page.getByRole('button', { name: 'Invita' }).click();
  await expect(page.getByText('Inserisci un indirizzo email valido.')).toBeVisible();
  expect(inviti).toHaveLength(0);
  await page.getByLabel('Email della persona da invitare').fill('Nuovo@Example.invalid');
  await page.getByRole('form', { name: 'Invita un utente' }).locator('select').selectOption('agency_admin');
  await page.getByRole('button', { name: 'Invita' }).click();
  await expect.poll(() => inviti[0]).toEqual({ p_email: 'nuovo@example.invalid', p_ruolo: 'agency_admin' });

  await page.getByRole('button', { name: 'Aggiungi operatore' }).click();
  await page.getByRole('form', { name: 'Nuovo operatore' }).locator('input[type=tel]').fill('abc');
  await page.getByRole('button', { name: 'Salva operatore' }).click();
  await expect(page.getByText('Indica il nome.')).toBeVisible();
  await expect(page.getByText('Numero di telefono non valido.')).toBeVisible();
  await page.getByLabel('Nome e cognome *').fill('Luca Gialli');
  await page.getByRole('form', { name: 'Nuovo operatore' }).locator('input[type=tel]').fill('339 765 4321');
  await page.getByRole('button', { name: 'Salva operatore' }).click();
  await expect(page.getByTestId('operatore')).toHaveCount(2);
  expect(operatoriInseriti[0]).toEqual({ nome: 'Luca Gialli', telefono: '339 765 4321', agenzia_id: AG_ID });

  // Ricerca per nome, email o telefono
  await page.getByLabel('Cerca per nome, email o telefono').fill('collega');
  await expect(page.getByTestId('utente')).toHaveCount(1);
  await page.getByLabel('Cerca per nome, email o telefono').fill('765 43');
  await expect(page.getByTestId('operatore')).toHaveCount(1);
  await expect(page.getByTestId('operatore')).toContainText('Luca Gialli');
  expect(errori).toEqual([]);
});

test('scheda pubblica: mostra le sedi pubbliche e non chiede né mostra dati fiscali', async ({ page }) => {
  const errori = raccogliErrori(page);
  const richieste: string[] = [];
  page.on('request', (r) => richieste.push(r.url()));
  await supabaseCompleto(page, { agenzia: SCHEDA, archiviati: [] });
  await page.route('https://test.supabase.co/rest/v1/rpc/sedi_pubbliche', (route) =>
    jsonRoute(route, [{ nome: 'Filiale di Carpi', indirizzo: 'Via Roma 1', comune: 'Carpi', telefono: '059 111111', lat: null, lng: null }]),
  );
  await page.goto(`/agenzia/${AG_ID}`);
  const sedi = page.getByTestId('sedi-pubbliche');
  await expect(sedi).toContainText('Filiale di Carpi');
  await expect(sedi.getByRole('link', { name: /Apri in Maps/ })).toHaveAttribute('href', /google\.com\/maps\/search/);
  expect(richieste.some((u) => /agenzia_fiscali|agenzia_utenti|manifesti_riservati/.test(u))).toBe(false);
  const colonne = richieste.filter((u) => u.includes('/rest/v1/agenzie')).join(' ');
  for (const vietato of ['partita_iva', 'pec', 'codice_sdi', 'codice_fiscale']) expect(colonne).not.toContain(vietato);
  expect(errori).toEqual([]);
});

test('telefono 375px: cordogli con dati e tre schede dei dati aziendali senza scorrimento orizzontale', async ({ page }) => {
  const errori = raccogliErrori(page);
  await page.setViewportSize({ width: 375, height: 800 });
  await apriAreaAgenzia(page, { manifesti: [{ ...MANIFESTO, agenzia_id: AG_ID }] });
  await page.route('https://test.supabase.co/rest/v1/rpc/agenzia_pensieri', (route) =>
    jsonRoute(route, CORDOGLI.map((c) => ({ ...c, testo: `${c.testo} ${'parolalunghissima'.repeat(6)}`, nome_defunto: 'Un nome molto molto lungo di una persona di prova che deve andare a capo' }))),
  );
  const larghezzaOk = async (dove: string) => {
    const { sw, iw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
    expect(sw, `scorrimento orizzontale: ${dove}`).toBeLessThanOrEqual(iw);
  };
  await page.goto('/dashboard-agenzia/cordogli');
  await expect(page.getByTestId('cordoglio')).toHaveCount(4);
  await larghezzaOk('cordogli');
  await page.goto('/dashboard-agenzia/dati-aziendali');
  for (const t of ['Generale', 'Contatti', 'Servizi & GDPR']) {
    await page.getByRole('tab', { name: t }).click();
    await larghezzaOk(`dati aziendali, ${t}`);
  }
  expect(errori).toEqual([]);
});

// ---------------------------------------------------------------------------
// Blocco 18: dashboard agenzia completata e migliorata
// ---------------------------------------------------------------------------
const ID_B1 = '0b5c3a52-7d1e-4c1a-9a43-5f2d8c6e1b01';
const ID_B2 = '0b5c3a52-7d1e-4c1a-9a43-5f2d8c6e1b02';
const ELENCO_18 = [
  { ...MANIFESTO, agenzia_id: AG_ID, nome_defunto: 'Nicolò Bianchi', comune: 'Carpi', pubblicato: true, archiviato_il: null, funerale_data: isoTraGiorni(0), funerale_ora: '15:00', updated_at: '2026-12-01T09:00:00Z' },
  { ...MANIFESTO, id: ID_B1, agenzia_id: AG_ID, nome_defunto: 'Anna Bozza', pubblicato: false, archiviato_il: null, funerale_data: null, created_at: '2026-11-20T09:00:00Z', updated_at: '2026-11-20T09:00:00Z' },
  { ...MANIFESTO, id: ID_B2, agenzia_id: AG_ID, nome_defunto: 'Carlo Archivio', pubblicato: false, archiviato_il: '2026-11-25T01:30:00Z', funerale_data: isoTraGiorni(1), funerale_ora: '9:30', updated_at: '2026-11-25T09:00:00Z' },
];

test('manifesti: schede per stato con conteggi, ricerca senza accenti, stato nell\'indirizzo, conferme nella pagina', async ({ page }) => {
  const errori = raccogliErrori(page);
  await apriAreaAgenzia(page, { manifesti: ELENCO_18 });
  let cancellati = 0;
  await page.route('https://test.supabase.co/rest/v1/manifesti*', (route) => {
    if (route.request().method() === 'DELETE') {
      cancellati++;
      return route.fulfill({ status: 204, body: '' });
    }
    return route.fallback();
  });
  await page.goto('/dashboard-agenzia/manifesti');
  await expect(page.getByRole('heading', { name: 'Manifesti', level: 1 })).toBeVisible();
  await expect(page.getByRole('tab', { name: /Tutti/ })).toContainText('3');
  await expect(page.getByRole('tab', { name: /Bozze/ })).toContainText('1');
  await expect(page.getByTestId('riga-manifesto')).toHaveCount(3);

  // Ricerca senza accenti
  await page.getByPlaceholder('Cerca nome o comune').fill('nicolo');
  await expect(page.getByTestId('riga-manifesto')).toHaveCount(1);
  await expect(page.getByTestId('riga-manifesto')).toContainText('Nicolò Bianchi');
  // Pubblicato: si ritira, non si elimina
  // Ritira ed Elimina stanno nel menu «⋯» della card
  await page.getByRole('button', { name: 'Altre azioni per Nicolò Bianchi' }).click();
  await expect(page.getByRole('button', { name: 'Elimina Nicolò Bianchi' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Ritira' }).click();
  const conferma = page.getByRole('alertdialog');
  await expect(conferma).toContainText('Ritirare il manifesto?');
  await conferma.getByRole('button', { name: 'Annulla' }).click();
  await expect(conferma).toHaveCount(0);

  // Filtri senza risultati: stato vuoto con azzeramento
  await page.getByPlaceholder('Cerca nome o comune').fill('nessuno così');
  await expect(page.getByTestId('nessun-risultato')).toBeVisible();
  await page.getByRole('button', { name: 'Azzera i filtri' }).click();
  await expect(page.getByTestId('riga-manifesto')).toHaveCount(3);

  // Scheda Bozze: resta nell'indirizzo; eliminazione con conferma
  await page.getByRole('tab', { name: /Bozze/ }).click();
  await expect(page).toHaveURL(/\/dashboard-agenzia\/manifesti\?stato=bozza$/);
  await expect(page.getByTestId('riga-manifesto')).toHaveCount(1);
  await page.getByRole('button', { name: 'Altre azioni per Anna Bozza' }).click();
  await page.getByRole('button', { name: 'Elimina Anna Bozza' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Elimina' }).click();
  await expect.poll(() => cancellati).toBe(1);
  await expect(page.getByTestId('nessun-risultato')).toBeVisible();

  // Link diretto a una scheda
  await page.goto('/dashboard-agenzia/manifesti?stato=archiviato');
  await expect(page.getByTestId('riga-manifesto')).toHaveCount(1);
  await page.getByRole('button', { name: /^Altre azioni per / }).click();
  await expect(page.getByRole('button', { name: 'Togli dal link' })).toBeVisible();
  expect(errori).toEqual([]);
});

test('home agenzia: agenda «Da fare», confronto col periodo precedente e guida per partire', async ({ page }) => {
  const errori = raccogliErrori(page);
  await apriAreaAgenzia(page, { manifesti: ELENCO_18 });
  // Ultimi 7 giorni: 10 cordogli; ultimi 14: 15 → periodo precedente 5, +100%.
  await page.route('https://test.supabase.co/rest/v1/rpc/agenzia_andamento', (route) => {
    const g = JSON.parse(route.request().postData() || '{}').p_giorni;
    return jsonRoute(route, [{ pensieri_periodo: g === 14 ? 15 : 10, omaggi_periodo: g === 14 ? 4 : 4, aperture_periodo: g === 14 ? 30 : 10 }]);
  });
  await page.goto('/dashboard-agenzia');
  await expect(page.getByTestId('kpi-cordogli')).toContainText('10');
  await expect(page.getByTestId('kpi-cordogli-confronto')).toContainText('+100% sul periodo precedente');
  await expect(page.getByTestId('kpi-visite-confronto')).toContainText('−50% sul periodo precedente');
  await expect(page.getByTestId('kpi-omaggi-confronto')).toHaveCount(0); // precedente a zero: nessun confronto inventato

  const cerimonie = page.getByTestId('agenda-cerimonie');
  await expect(cerimonie).toContainText('Nicolò Bianchi');
  await expect(cerimonie).toContainText('Oggi ore 15:00');
  await expect(cerimonie).toContainText('Carlo Archivio');
  await expect(cerimonie).toContainText('Domani ore 9:30');
  await expect(page.getByTestId('agenda-bozze')).toContainText('Anna Bozza');
  await expect(page.getByTestId('agenda-cordogli')).toContainText('Nessun cordoglio in attesa.');

  // Guida: logo mancante e scheda non pubblica (AGENZIA_PROPRIA), si nasconde e resta nascosta
  const guida = page.getByTestId('guida-avvio');
  await expect(guida).toContainText('Carica il logo');
  // come nel mockup la guida è chiusa: il chevron apre i passi e il comando per nasconderla
  await guida.getByRole('button', { name: /Per partire bene/ }).click();
  await guida.getByRole('button', { name: 'Nascondi la guida' }).click();
  await expect(guida).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('agenda')).toBeVisible();
  await expect(page.getByTestId('guida-avvio')).toHaveCount(0);
  expect(errori).toEqual([]);
});

test('scorciatoie da tastiera: ? elenco, g m Manifesti, n nuovo manifesto, mai mentre si scrive', async ({ page }) => {
  const errori = raccogliErrori(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await apriAreaAgenzia(page, { manifesti: ELENCO_18 });
  await page.goto('/dashboard-agenzia');
  await expect(page.getByTestId('kpi-visite')).toBeVisible();
  await page.keyboard.press('?');
  const aiuto = page.getByRole('dialog', { name: 'Scorciatoie da tastiera' });
  await expect(aiuto).toContainText('Nuovo manifesto');
  await page.keyboard.press('Escape');
  await expect(aiuto).toHaveCount(0);

  await page.keyboard.press('g');
  await page.keyboard.press('m');
  await expect(page).toHaveURL(/\/dashboard-agenzia\/manifesti$/);

  // Scrivendo nella ricerca la «n» resta una lettera
  await page.getByPlaceholder('Cerca nome o comune').fill('');
  await page.getByPlaceholder('Cerca nome o comune').press('n');
  await expect(page.getByPlaceholder('Cerca nome o comune')).toHaveValue('n');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.getByRole('heading', { name: 'Manifesti', level: 1 }).click();
  await page.keyboard.press('n');
  await expect(page.getByRole('dialog').first()).toBeVisible();
  expect(errori).toEqual([]);
});

test('menu: Anniversari senza «presto», «da attivare» solo sui servizi spenti', async ({ page }) => {
  const errori = raccogliErrori(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await apriAreaAgenzia(page, { moduli: { whatsapp: true } });
  await page.goto('/dashboard-agenzia');
  const nav = page.getByRole('navigation', { name: 'Sezioni' });
  await expect(nav.getByRole('button', { name: 'Anniversari', exact: true })).toBeVisible();
  await expect(nav.getByRole('button', { name: 'WhatsApp', exact: true })).toBeVisible();
  await expect(nav.getByRole('button', { name: /Fiori.*da attivare/ })).toBeVisible();
  await expect(nav.getByText('presto')).toHaveCount(0);
  expect(errori).toEqual([]);
});

test('DPA: pagina da leggere e stampare, segnata come bozza, non indicizzabile; collegata dai dati aziendali', async ({ page }) => {
  const errori = raccogliErrori(page);
  await supabaseFinto(page);
  await page.goto('/dpa');
  await expect(page.getByRole('heading', { name: /Accordo sul trattamento dei dati/ })).toBeVisible();
  await expect(page.getByTestId('dpa-bozza')).toContainText('Bozza in revisione');
  await expect(page.getByRole('button', { name: 'Stampa o salva in PDF' })).toBeVisible();
  await expect(page.getByText('Sub-responsabili', { exact: false })).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
  expect(errori).toEqual([]);
});

// ---------------------------------------------------------------------------
// Ricerca per nome in bacheca
// ---------------------------------------------------------------------------
test('ricerca per nome: senza accenti, parole in qualsiasi ordine, archiviati a parte, indirizzo condivisibile', async ({ page }) => {
  const errori = raccogliErrori(page);
  const SECONDO = { ...MANIFESTO, id: '0b5c3a52-7d1e-4c1a-9a43-5f2d8c6e1a09', nome_defunto: 'Nicolò Bianchi', comune: 'Carpi' };
  const ARCH = { ...ARCHIVIATO, nome_defunto: 'Giulia Bianchi', comune: 'Modena' };
  const ALTRO_ARCH = { ...ARCHIVIATO, id: '0b5c3a52-7d1e-4c1a-9a43-5f2d8c6e1a0a', nome_defunto: 'Anna Verdi' };
  await supabaseCompleto(page, { manifesti: [MANIFESTO, SECONDO], archiviati: [ARCH, ALTRO_ARCH] });
  await page.goto('/bacheca');
  const campo = page.getByRole('searchbox', { name: 'Cerca per nome' });
  await expect(campo).toBeVisible();

  await campo.fill('bianchi nicolo');
  const risultati = page.getByTestId('risultati-ricerca');
  await expect(risultati.getByText('Nicolò Bianchi').first()).toBeVisible();
  await expect(risultati.getByText('Persona di Prova')).toHaveCount(0);
  await expect(page).toHaveURL(/\?q=bianchi\+nicolo$/);

  // Solo il cognome: anche il manifesto archiviato, in un elenco a parte con il link
  await campo.fill('bianchi');
  await expect(risultati.getByText('Funerali dei mesi scorsi')).toBeVisible();
  await expect(risultati.getByRole('link', { name: /Giulia Bianchi/ })).toHaveAttribute('href', `/manifesto/${ID_ARCH}`);
  await expect(risultati.getByText('Anna Verdi')).toHaveCount(0);
  await expect(risultati.getByRole('status')).toHaveText('2 manifesti trovati per «bianchi»');

  // Il filtro per comune resta insieme alla ricerca
  await page.getByRole('link', { name: /^Carpi/ }).click();
  await expect(page).toHaveURL(/\/bacheca\/carpi\?q=bianchi$/);
  await expect(page.getByRole('status')).toHaveText('1 manifesto trovato per «bianchi» a Carpi');

  // Nessun risultato: messaggio e ritorno all'elenco
  await page.goto('/bacheca?q=zzzz');
  await expect(page.getByRole('status')).toHaveText('Nessun manifesto trovato per «zzzz».');
  await page.getByRole('button', { name: 'Vedi tutti i manifesti' }).click();
  await expect(page).toHaveURL(/\/bacheca$/);
  await expect(page.getByText('Persona di Prova').first()).toBeVisible();
  expect(errori).toEqual([]);
});

test('telefono: menu del sito a tendina con voci grandi, chiude cambiando pagina, apre l\'assistente', async ({ page }) => {
  const errori = raccogliErrori(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await supabaseFinto(page);
  await page.goto('/bacheca');
  await page.getByRole('button', { name: 'Menu del sito' }).click();
  const menu = page.getByRole('dialog', { name: 'Menu del sito' });
  await expect(menu).toBeVisible();
  const voce = menu.getByRole('button', { name: 'Imprese funebri' });
  expect((await voce.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await voce.click();
  await expect(page).toHaveURL(/\/imprese$/);
  await expect(menu).toHaveCount(0);
  await page.getByRole('button', { name: 'Menu del sito' }).click();
  await menu.getByRole('button', { name: 'Hai una domanda?' }).click();
  await expect(page.getByRole('dialog', { name: 'Assistente di Vicini' })).toBeVisible();
  expect(errori).toEqual([]);
});

test('manifesto: Indicazioni per ogni luogo, azioni prima dei cordogli, QR dietro «Mostra QR», niente indirizzo grezzo', async ({ page }) => {
  const errori = raccogliErrori(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await supabaseFinto(page);
  await page.goto(`/manifesto/${ID}`);
  await expect(page.getByRole('heading', { name: /Persona di Prova/ })).toBeVisible();
  // metadati sobri, data di pubblicazione in fondo
  await expect(page.getByText('Modena · Rito civile')).toBeVisible();
  await expect(page.getByText(/^Pubblicato /)).toBeVisible();
  // Indicazioni anche senza link incollato dall'agenzia: ricerca su Maps con luogo e indirizzo
  const camera = page.getByRole('link', { name: /Indicazioni per Camera Ardente/ });
  await expect(camera).toHaveAttribute('href', /google\.com\/maps\/search\/\?api=1&query=Sala%20del%20commiato%20di%20prova/);
  // su telefono «Lascia un Pensiero» viene prima della lista dei cordogli
  const pensiero = page.getByRole('button', { name: 'Lascia un Pensiero' });
  const lista = page.getByRole('heading', { name: /Pensieri e cordogli/ });
  expect((await pensiero.boundingBox())!.y).toBeLessThan((await lista.boundingBox())!.y);
  // nessun UUID stampato sulla pagina
  await expect(page.getByText(new RegExp(`/manifesto/${ID}`))).toHaveCount(0);
  await page.getByRole('button', { name: 'Mostra QR' }).click();
  await expect(page.getByRole('dialog', { name: 'QR Code Manifesto' })).toBeVisible();
  await page.keyboard.press('Escape');
  // «Lascia tu il primo pensiero» apre direttamente il modulo
  await page.getByRole('button', { name: 'Lascia tu il primo pensiero' }).click();
  await expect(page.getByRole('dialog', { name: /Lascia un pensiero/ })).toBeVisible();
  expect(errori).toEqual([]);
});

test('bacheca: la card non ha più il menu dei dettagli e un clic apre il manifesto', async ({ page }) => {
  const errori = raccogliErrori(page);
  await supabaseFinto(page);
  await page.goto('/bacheca');
  await expect(page.getByText('Persona di Prova').first()).toBeVisible();
  await expect(page.getByRole('button', { name: /Tutti i dettagli/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Apri l.assistente/ })).toHaveCount(0);
  await page.getByText('Sala del commiato di prova').first().click();
  await expect(page).toHaveURL(new RegExp(`/manifesto/${ID}$`));
  expect(errori).toEqual([]);
});

// ---------------------------------------------------------------------------
// Blocco 19: privacy, minimizzazione, mappe su richiesta
// ---------------------------------------------------------------------------
test('mappa: nessuna richiesta a OpenFreeMap prima del clic, poi la mappa si carica', async ({ page }) => {
  const errori = raccogliErrori(page);
  const esterne: string[] = [];
  page.on('request', (r) => { if (/openfreemap|openstreetmap/.test(r.url())) esterne.push(r.url()); });
  await page.route(/openfreemap\.org|openstreetmap\.org/, (route) => route.abort());
  await supabaseFinto(page);
  await page.goto('/mappa');
  const bottone = page.getByRole('button', { name: 'Mostra la mappa' });
  await expect(bottone).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(esterne, 'richieste esterne prima del consenso').toEqual([]);
  await bottone.click();
  await expect(page.getByTestId('mappa-segnaposto')).toHaveCount(0);
  await expect.poll(() => esterne.length).toBeGreaterThan(0);
  // la scelta vale per la sessione
  expect(await page.evaluate(() => sessionStorage.getItem('vicini_mappa_ok'))).toBe('1');
  expect(errori.filter((e) => !/fetch|network|Failed/i.test(e))).toEqual([]);
});

test('mappa: filtri, ricerca e link diretto funzionano anche a mappa chiusa', async ({ page }) => {
  const errori = raccogliErrori(page);
  const esterne: string[] = [];
  page.on('request', (r) => { if (/openfreemap|openstreetmap/.test(r.url())) esterne.push(r.url()); });
  await supabaseFinto(page);
  await page.goto('/mappa');
  const elenco = page.locator('#mappa-luoghi ~ div ul > li');
  await expect(elenco).toHaveCount(19);
  await page.getByRole('button', { name: /^Cimiteri/ }).click();
  await expect(page).toHaveURL(/cat=cimiteri/);
  await expect(elenco).toHaveCount(1);
  await expect(elenco.first()).toContainText('Cimitero di San Cataldo');
  await page.getByRole('button', { name: /^Tutti/ }).click();
  await page.getByPlaceholder('Cerca per nome o via').fill('giardini');
  await expect(elenco).toHaveCount(2);
  await page.getByPlaceholder('Cerca per nome o via').fill('zzz');
  await expect(page.getByText('Nessun luogo trovato')).toBeVisible();
  // link condivisibile: con la mappa chiusa apre la scheda completa
  await page.goto('/mappa?luogo=duomo');
  await expect(page.getByRole('dialog')).toContainText('Duomo di Modena');
  expect(esterne).toEqual([]);
  expect(errori).toEqual([]);
});

test('mappa aperta: segnaposto con icona e scheda del luogo sulla mappa', async ({ page }) => {
  await page.route(/openfreemap\.org|openstreetmap\.org/, (route) => route.abort());
  await supabaseFinto(page);
  await page.goto('/mappa?cat=ospedali');
  await page.getByRole('button', { name: 'Mostra la mappa' }).click();
  await expect(page.locator('.vicini-pin-wrap')).toHaveCount(2);
  await expect(page.locator('.vicini-pin-wrap svg.vicini-goccia').first()).toBeVisible();
  await page.locator('#mappa-luoghi ~ div ul > li').filter({ hasText: 'Policlinico' }).click();
  const scheda = page.getByTestId('scheda-luogo');
  await expect(scheda).toContainText('Ospedale Policlinico di Modena');
  await expect(scheda.getByRole('link', { name: 'Indicazioni' })).toHaveAttribute('href', /destination=44\.63535,10\.94215/);
  await expect(page).toHaveURL(/luogo=policlinico/);
  await expect(page.locator('.vicini-pin-wrap.is-active')).toHaveCount(1);
  await scheda.getByRole('button', { name: 'Dettagli' }).click();
  await expect(page.getByRole('dialog')).toContainText('Via del Pozzo, 71');
  await page.keyboard.press('Escape');
  await page.getByTestId('scheda-luogo').getByRole('button', { name: 'Chiudi la scheda' }).click();
  await expect(page.getByTestId('scheda-luogo')).toHaveCount(0);
  await expect(page).not.toHaveURL(/luogo=/);
  // mappa già consentita in questa scheda: il link mostra la scheda breve, non la finestra
  await page.goto('/mappa?luogo=duomo');
  await expect(page.getByTestId('scheda-luogo')).toContainText('Duomo di Modena');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('footer e privacy: titolare senza P.IVA, niente reperibilità nella privacy', async ({ page }) => {
  await supabaseFinto(page);
  await page.goto('/privacy');
  await expect(page.locator('footer').getByText(/Vicini è gestito da Silvio Boahene, Modena \(MO\) · ©/)).toBeVisible();
  await expect(page.locator('footer').getByText(/P\.\s?IVA/)).toHaveCount(0);
  await expect(page.getByTestId('privacy-titolare')).toContainText('Silvio Boahene');
  await expect(page.locator('main').getByText(/Reperibilit/)).toHaveCount(0);
  await expect(page.locator('main').getByText(/2-terdecies/).first()).toBeVisible();
});

test('omaggi senza nome, pensieri con link all\'informativa', async ({ page }) => {
  const errori = raccogliErrori(page);
  await supabaseFinto(page);
  await page.goto(`/manifesto/${ID}`);
  await page.getByRole('button', { name: /Deponi un fiore/ }).first().click();
  await expect(page.getByRole('dialog', { name: /Deponi un omaggio/ })).toBeVisible();
  await expect(page.getByLabel(/nome/i)).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Lascia tu il primo pensiero' }).click();
  await expect(page.getByTestId('pensiero-informativa').getByRole('link', { name: 'informativa privacy' })).toHaveAttribute('href', '/privacy#pensieri');
  expect(errori).toEqual([]);
});

test('volontà e nucleo: niente nome o email richiesti, nessun dato salvato solo aprendo la pagina', async ({ page }) => {
  await supabaseFinto(page);
  await page.goto('/volonta-nucleo');
  await page.waitForLoadState('networkidle');
  await expect(page.getByLabel(/Il tuo nome|Email/i)).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('vicini_nucleo_v2'))).toBeNull();
});

// ---------------------------------------------------------------------------
// Blocco 20: richieste di accreditamento senza account + sezione admin
// ---------------------------------------------------------------------------
test('home: «Richiedi l’accreditamento» apre il modulo, che invia i contatti senza creare account', async ({ page }) => {
  const errori = raccogliErrori(page);
  const chiamate: { fn: string; corpo: any }[] = [];
  await supabaseFinto(page);
  await page.route('https://test.supabase.co/rest/v1/rpc/invia_richiesta_accreditamento', (route) => {
    chiamate.push({ fn: 'invia', corpo: JSON.parse(route.request().postData() || '{}') });
    return route.fulfill({ status: 200, contentType: 'application/json', body: 'true' });
  });
  let signup = false;
  await page.route('https://test.supabase.co/auth/v1/signup*', (route) => {
    signup = true;
    return route.fulfill({ status: 400, body: '{}' });
  });
  await page.goto('/bacheca');
  await page.getByRole('link', { name: /Richiedi l.accreditamento dell.agenzia/ }).click();
  await expect(page).toHaveURL(/\/accreditamento$/);

  // Campi obbligatori e informativa
  await page.getByRole('button', { name: 'Invia la richiesta' }).click();
  await expect(page.getByText('Indica il nome dell’impresa.')).toBeVisible();
  await expect(page.getByText('Conferma di aver letto l’informativa privacy.')).toBeVisible();
  expect(chiamate).toHaveLength(0);

  await page.getByLabel(/Nome dell’impresa/).fill('Onoranze di Prova');
  await page.getByLabel(/Persona da contattare/).fill('Persona di Prova');
  await page.getByLabel(/^Email/).fill('prova@example.invalid');
  await page.getByLabel(/^Telefono/).fill('059 123456');
  await page.getByLabel(/Comune della sede/).fill('Modena');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Invia la richiesta' }).click();
  await expect(page.getByTestId('accreditamento-inviato')).toContainText('prova@example.invalid');
  expect(chiamate[0].corpo).toEqual({
    p_nome_agenzia: 'Onoranze di Prova', p_referente: 'Persona di Prova', p_email: 'prova@example.invalid',
    p_telefono: '059 123456', p_comune: 'Modena', p_messaggio: null, p_informativa: true, p_trappola: null,
  });
  expect(signup).toBe(false);
  expect(errori).toEqual([]);
});

test('/admin accreditamenti: contatore, elenco, contatti, stato, nota ed eliminazione', async ({ page }) => {
  const errori = raccogliErrori(page);
  const chiamate: { fn: string; corpo: any }[] = [];
  await accediComeAgenzia(page);
  await supabaseCompleto(page, { profilo: { ...PROFILO_AG, ruolo: 'admin' } });
  const json = (route: any, d: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(d) });
  const RICHIESTE = [
    { id: 1, creata_il: '2026-12-10T09:00:00Z', nome_agenzia: 'Onoranze Nuove', referente: 'Persona Uno', email: 'uno@example.invalid', telefono: '059 111111', comune: 'Carpi', messaggio: 'Richiamare al mattino', stato: 'nuova', nota_interna: null, aggiornata_il: '2026-12-10T09:00:00Z', account_stato: null },
    { id: 2, creata_il: '2026-12-09T09:00:00Z', nome_agenzia: 'Onoranze Registrate', referente: 'Persona Due', email: 'due@example.invalid', telefono: null, comune: null, messaggio: null, stato: 'contattata', nota_interna: 'Chiamata fatta', aggiornata_il: '2026-12-09T10:00:00Z', account_stato: 'in_attesa' },
    { id: 3, creata_il: '2026-12-01T09:00:00Z', nome_agenzia: 'Onoranze Attive', referente: 'Persona Tre', email: 'tre@example.invalid', telefono: null, comune: null, messaggio: null, stato: 'attivata', nota_interna: null, aggiornata_il: '2026-12-02T09:00:00Z', account_stato: 'attiva' },
  ];
  await page.route('https://test.supabase.co/rest/v1/rpc/**', (route) => {
    const fn = new URL(route.request().url()).pathname.split('/').pop()!;
    chiamate.push({ fn, corpo: JSON.parse(route.request().postData() || '{}') });
    if (fn === 'sono_super_admin') return json(route, true);
    if (fn === 'admin_accreditamenti_nuovi') return json(route, 1);
    if (fn === 'admin_richieste_accreditamento') return json(route, RICHIESTE);
    if (fn === 'admin_aggiorna_accreditamento' || fn === 'admin_elimina_accreditamento') return json(route, true);
    if (fn === 'admin_panoramica') return json(route, { agenzie_attive: 1, agenzie_in_attesa: 1, richieste_aperte: 0 });
    return json(route, []);
  });

  await page.goto('/admin');
  await expect(page.getByTestId('adm-accreditamenti')).toContainText('1');
  await page.getByRole('button', { name: 'Apri le richieste di accreditamento' }).click();
  await expect(page).toHaveURL(/\/admin\/accreditamenti$/);
  await expect(page.getByRole('heading', { name: 'Richieste di accreditamento' })).toBeVisible();

  // «Da gestire» = nuove + contattate
  await expect(page.getByTestId('richiesta-accreditamento')).toHaveCount(2);
  const prima = page.getByTestId('richiesta-accreditamento').first();
  await expect(prima.getByTestId('accreditamento-email')).toHaveAttribute('href', /^mailto:uno@example\.invalid\?subject=/);
  await expect(prima.getByTestId('accreditamento-telefono')).toHaveAttribute('href', 'tel:059111111');
  await expect(prima.getByTestId('account-stato')).toContainText('Nessun account');
  await expect(page.getByTestId('richiesta-accreditamento').nth(1).getByTestId('account-stato')).toContainText('in attesa');

  await prima.getByRole('button', { name: 'Contattata' }).click();
  await expect.poll(() => chiamate.find((c) => c.fn === 'admin_aggiorna_accreditamento')?.corpo).toEqual({ p_id: 1, p_stato: 'contattata', p_nota: null });

  await prima.getByRole('textbox').fill('Richiamo lunedì');
  await prima.getByRole('button', { name: 'Salva nota' }).click();
  await expect.poll(() => chiamate.filter((c) => c.fn === 'admin_aggiorna_accreditamento').at(-1)?.corpo).toEqual({ p_id: 1, p_stato: null, p_nota: 'Richiamo lunedì' });

  await page.getByRole('tab', { name: /Tutte/ }).click();
  await expect(page.getByTestId('richiesta-accreditamento')).toHaveCount(3);
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Elimina la richiesta di Onoranze Attive' }).click();
  await expect.poll(() => chiamate.find((c) => c.fn === 'admin_elimina_accreditamento')?.corpo).toEqual({ p_id: 3 });
  await expect(page.getByTestId('richiesta-accreditamento')).toHaveCount(2);
  expect(errori).toEqual([]);
});

// Valutazione 2026-12-10: la pagina mostra solo le tappe che l'agenzia ha scritto.
test('manifesto senza camera ardente né sepoltura: nessuna tappa vuota, nessuna «Cremazione» inventata', async ({ page }) => {
  const errori = raccogliErrori(page);
  const SENZA = {
    ...MANIFESTO, camera_ardente_luogo: null, camera_ardente_indirizzo: null, camera_ardente_orari: null,
    commiato_tipo: null, commiato_luogo: null, commiato_cimitero: null,
  };
  await supabaseFinto(page, [SENZA]);
  await page.goto(`/manifesto/${ID}`);
  await expect(page.getByRole('heading', { name: /Persona di Prova/ })).toBeVisible();
  await expect(page.getByText('Funerale / Cerimonia')).toBeVisible();
  await expect(page.getByText(/Cremazione/i)).toHaveCount(0);
  await expect(page.getByText(/Camera ardente/i)).toHaveCount(0);
  await page.goto('/bacheca');
  await expect(page.getByText('Persona di Prova').first()).toBeVisible();
  await expect(page.getByText(/Camera ardente/i)).toHaveCount(0);
  expect(errori).toEqual([]);
});

test('manifesto con tumulazione: tappa con tipo e cimitero', async ({ page }) => {
  await supabaseFinto(page, [{ ...MANIFESTO, commiato_tipo: 'Tumulazione', commiato_cimitero: 'Cimitero di Prova' }]);
  await page.goto(`/manifesto/${ID}`);
  await expect(page.getByText('Tumulazione', { exact: true })).toBeVisible();
  await expect(page.getByText('Cimitero di Prova')).toBeVisible();
  await expect(page.getByText(/Cremazione/i)).toHaveCount(0);
});

test('bacheca: errore passeggero della sessione (PGRST303) riprovato, niente bacheca in errore', async ({ page }) => {
  const errori = raccogliErrori(page);
  let chiamate = 0;
  await page.route('https://test.supabase.co/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith('/rest/v1/manifesti')) {
      chiamate++;
      if (chiamate === 1) {
        return route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ code: 'PGRST303', message: 'JWT issued at future' }) });
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([MANIFESTO]) });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });
  await page.goto('/bacheca');
  await expect(page.getByText('1 manifesto in pubblicazione')).toBeVisible({ timeout: 8000 });
  expect(chiamate).toBe(2);
  expect(errori).toEqual([]);
});

test('telefono 375px: intestazione dei dati aziendali leggibile (nome non ridotto a «A…»)', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await apriAreaAgenzia(page);
  await page.goto('/dashboard-agenzia/dati-aziendali');
  const banner = page.getByTestId('banner-azienda');
  await expect(banner).toBeVisible();
  const titolo = banner.getByRole('heading', { level: 2 });
  const larghezza = await titolo.evaluate((el) => el.getBoundingClientRect().width);
  expect(larghezza).toBeGreaterThan(150);
});

test('indirizzo inesistente: pagina «non trovata» con ricerca, non indicizzabile, niente rinvio muto', async ({ page }) => {
  const errori = raccogliErrori(page);
  await supabaseFinto(page);
  await page.goto('/manifesti/persona-di-prova');
  await expect(page).toHaveURL(/\/manifesti\/persona-di-prova$/);
  await expect(page.getByTestId('pagina-non-trovata')).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  await page.getByLabel('Cerca per nome o cognome').fill('Prova');
  await page.getByRole('button', { name: 'Cerca' }).click();
  await expect(page).toHaveURL(/\/bacheca\?q=Prova$/);
  await expect(page.getByText('Persona di Prova').first()).toBeVisible();
  expect(errori).toEqual([]);
});

test('login agenzia: niente «Registrati», rimando all’accreditamento; il link di invito apre la registrazione', async ({ page }) => {
  const errori = raccogliErrori(page);
  await supabaseFinto(page);
  await page.goto('/login');
  await expect(page.getByRole('button', { name: 'Non hai un account? Registrati' })).toBeVisible();
  await page.getByRole('button', { name: 'Agenzia', exact: true }).click();
  await expect(page.getByRole('button', { name: /Registrati/ })).toHaveCount(0);
  await expect(page.getByLabel(/Nome Completo/)).toHaveCount(0);
  await page.getByTestId('login-vai-accreditamento').click();
  await expect(page).toHaveURL(/\/accreditamento$/);

  // Vecchio link senza email: solo accesso
  await page.goto('/login?agenzia=1');
  await expect(page.locator('form button[type="submit"]')).toHaveText('Accedi');
  await expect(page.getByLabel(/Nome Completo/)).toHaveCount(0);
  await expect(page.getByTestId('login-vai-accreditamento')).toBeVisible();

  // Link mandato dalla sezione Accreditamenti: registrazione agenzia con email già scritta
  await page.goto('/login?agenzia=1&email=prova%40example.invalid');
  await expect(page.getByLabel(/Nome Completo/)).toBeVisible();
  await expect(page.getByLabel(/^Email/)).toHaveValue('prova@example.invalid');
  await expect(page.locator('form button[type="submit"]')).toHaveText('Registrati');
  expect(errori).toEqual([]);
});

test('account non accreditato: dall’accesso agenzia finisce su «Richiedi l’accreditamento» con l’email già scritta', async ({ page }) => {
  const errori = raccogliErrori(page);
  await accediComeAgenzia(page);
  await supabaseCompleto(page, { profilo: { ...PROFILO_AG, ruolo: 'privato' }, agenziaPropria: null });
  await page.route('https://test.supabase.co/rest/v1/rpc/mia_configurazione_agenzia', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ stato: 'non_agenzia', moduli: {}, piano: null, ruolo_agenzia: null }) }),
  );
  await page.goto('/area-riservata?agenzia=1');
  await expect(page).toHaveURL(/\/accreditamento\?da=area-agenzia$/);
  await expect(page.getByTestId('avviso-non-accreditato')).toBeVisible();
  await expect(page.getByLabel(/^Email/)).toHaveValue('agenzia@example.invalid');

  // Senza la scheda Agenzia un privato resta nella sua area
  await page.goto('/area-riservata');
  await expect(page).toHaveURL(/\/area-privata$/);
  expect(errori).toEqual([]);
});
