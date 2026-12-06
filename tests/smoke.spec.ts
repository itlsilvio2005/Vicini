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

test('la pagina di accesso mostra il modulo', async ({ page }) => {
  const errori = raccogliErrori(page);
  await supabaseFinto(page);
  await page.goto('/login');
  await expect(page.locator('input[type="email"]')).toBeVisible();
  await expect(page.locator('input[type="password"]')).toBeVisible();
  expect(errori).toEqual([]);
});

for (const percorso of ['/bacheca', '/volonta-nucleo', '/privacy', '/termini', '/mappa', '/imprese']) {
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
