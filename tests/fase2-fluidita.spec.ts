import { test, expect, type Page } from '@playwright/test';
import { AGENZIA, idManifesto, manifestiFinti, supabaseRegolabile } from './aiuti';

// Fase 2, gruppo 3: fluidità e robustezza. Un test per ogni problema dell'audit.

const senzaTessere = (page: Page) => page.route(/openfreemap\.org|openstreetmap\.org/, (route) => route.abort());

test('M1: senza WebGL la mappa lo dice e l\'elenco dei luoghi continua a funzionare', async ({ page }) => {
  await page.addInitScript(() => {
    const originale = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, tipo: string, ...resto: any[]) {
      return /webgl/.test(tipo) ? null : (originale as any).call(this, tipo, ...resto);
    } as any;
  });
  await senzaTessere(page);
  await supabaseRegolabile(page);
  await page.goto('/mappa');
  await page.getByRole('button', { name: 'Mostra la mappa' }).click();
  await expect(page.getByText('Mappa non disponibile in questo browser')).toBeVisible();
  await expect(page.getByText(/errore imprevisto/)).toHaveCount(0);
  await page.getByPlaceholder('Cerca per nome o via').fill('policlinico');
  await page.getByRole('button', { name: /Ospedale Policlinico/ }).click();
  await expect(page.getByRole('dialog')).toContainText('Via del Pozzo, 71');
});

test('M7: cercando sulla mappa i segnaposto rimasti non si ricreano', async ({ page }) => {
  await senzaTessere(page);
  await supabaseRegolabile(page);
  await page.goto('/mappa');
  await page.getByRole('button', { name: 'Mostra la mappa' }).click();
  await expect(page.locator('.vicini-pin-wrap').first()).toBeVisible();
  await page.evaluate(() => {
    (window as any).creati = 0;
    new MutationObserver((m) => m.forEach((x) => x.addedNodes.forEach((n) => {
      if ((n as HTMLElement).classList?.contains('vicini-pin-wrap')) (window as any).creati++;
    }))).observe(document.body, { childList: true, subtree: true });
  });
  const prima = await page.locator('.vicini-pin-wrap').count();
  const campo = page.getByPlaceholder('Cerca per nome o via');
  await campo.pressSequentially('san', { delay: 60 });
  await expect.poll(() => page.locator('.vicini-pin-wrap').count()).toBeLessThan(prima);
  expect(await page.evaluate(() => (window as any).creati)).toBe(0);
  await campo.fill('');
  await expect(page.locator('.vicini-pin-wrap')).toHaveCount(prima);
});

test('B4: il file di lavoro della mappa ha un nome legato alla versione', async ({ page }) => {
  await senzaTessere(page);
  await supabaseRegolabile(page);
  const risposta = page.waitForResponse((r) => /maplibre-gl-worker/.test(r.url()));
  await page.goto('/mappa');
  await page.getByRole('button', { name: 'Mostra la mappa' }).click();
  const r = await risposta;
  expect(new URL(r.url()).pathname).toMatch(/^\/assets\/maplibre-gl-worker-[\w-]{6,}\.mjs$/);
  expect(r.headers()['content-type']).toContain('javascript');
});

test('M2: scrivendo nella ricerca l\'indirizzo cambia una volta sola, alla fine', async ({ page }) => {
  await page.addInitScript(() => {
    (window as any).cambi = 0;
    const originale = history.replaceState;
    history.replaceState = function (...a) {
      if (/[?&]q=/.test(String(a[2] ?? ''))) (window as any).cambi++;
      return originale.apply(this, a);
    };
  });
  await supabaseRegolabile(page, { manifesti: manifestiFinti(30) });
  await page.goto('/bacheca');
  await expect(page.locator('article')).toHaveCount(30);
  const campo = page.getByRole('searchbox', { name: 'Cerca per nome' });
  await campo.pressSequentially('persona', { delay: 40 });
  await expect(page).toHaveURL(/\?q=persona$/);
  expect(await page.evaluate(() => (window as any).cambi)).toBe(1);
  await expect(page.getByRole('status')).toContainText('30 manifesti trovati');
  // Il campo segue l'indirizzo quando cambia da fuori.
  await page.getByRole('button', { name: 'Vicini, torna ai necrologi' }).click();
  await expect(campo).toHaveValue('');
  await expect(page.getByTestId('risultati-ricerca')).toHaveCount(0);
});

test('M2: il QR si crea solo quando serve; il cordoglio scritto resta se si chiude la finestra', async ({ page }) => {
  await supabaseRegolabile(page);
  await page.goto('/bacheca');
  const card = page.locator('article').first();
  await expect(card).toBeVisible();
  await expect(page.getByRole('img', { name: 'QR code del manifesto' })).toHaveCount(0);
  await card.getByRole('button', { name: 'Mostra QR code del manifesto' }).click();
  await expect(card.getByRole('img', { name: 'QR code del manifesto' })).toBeVisible();

  await card.getByRole('button', { name: 'Lascia un Pensiero' }).click();
  const testo = page.getByRole('dialog').locator('textarea');
  await testo.fill('Un pensiero lasciato a metà');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await card.getByRole('button', { name: 'Lascia un Pensiero' }).click();
  await expect(testo).toHaveValue('Un pensiero lasciato a metà');
});

test('B2: senza età la card non lascia «di anni» vuoto', async ({ page }) => {
  await supabaseRegolabile(page, { manifesti: [{ ...manifestiFinti(1)[0], anni: null }] });
  await page.goto('/bacheca');
  await expect(page.locator('article')).toContainText('† 1 dicembre 2026');
  await expect(page.locator('article')).not.toContainText('di anni');
});

test('B3: se una pagina va in errore il menu resta e si continua a navigare', async ({ page }) => {
  // Risposta malformata: le aree coperte non sono un elenco.
  await supabaseRegolabile(page, {
    risposte: { agenzie: [{ id: AGENZIA, nome: 'Agenzia di Prova', aree_coperte: 5, servizi_offerti: 5, scheda_pubblica: true }] },
  });
  await page.goto(`/agenzia/${AGENZIA}`);
  await expect(page.getByRole('heading', { name: 'Questa pagina non si è aperta' })).toBeVisible();
  await page.getByRole('button', { name: 'Vicini, torna ai necrologi' }).click();
  await expect(page.locator('article')).toHaveCount(3);
  await expect(page.getByText('Questa pagina non si è aperta')).toHaveCount(0);
});

test('B6: privacy e termini si scaricano solo quando si aprono', async ({ page }) => {
  const file: string[] = [];
  page.on('request', (r) => file.push(new URL(r.url()).pathname));
  await supabaseRegolabile(page);
  await page.goto(`/manifesto/${idManifesto(0)}`);
  await page.waitForLoadState('networkidle');
  expect(file.filter((f) => /\/(Privacy|Termini|Famiglia)-/.test(f))).toEqual([]);
  await page.getByRole('contentinfo').getByRole('button', { name: 'Informativa privacy' }).click();
  await expect(page.locator('#cookie')).toBeAttached();
  expect(file.some((f) => /\/assets\/Privacy-/.test(f))).toBe(true);
});
