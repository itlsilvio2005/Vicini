import { test, expect } from '@playwright/test';
import { idManifesto, manifestiFinti, supabaseRegolabile, tornaSullaScheda } from './aiuti';

// Fase 2, gruppo 1: accesso e dati persi. Un test per ogni problema riprodotto nell'audit.

for (const [tipo, ruolo, arrivo] of [['Agenzia', 'agenzia', /\/dashboard-agenzia$/], ['Privato', 'privato', /\/area-privata$/]] as const) {
  test(`A1: l'accesso ${tipo} arriva nella propria area anche se il profilo è lento`, async ({ page }) => {
    const finto = await supabaseRegolabile(page, { ruolo });
    finto.ritardi.profilo_utenti = 500;
    await page.goto('/login');
    await page.getByRole('button', { name: tipo, exact: true }).click();
    await page.locator('#login-email').fill('prova@example.invalid');
    await page.locator('#login-password').fill('Prova12345');
    await page.locator('form button[type=submit]').click();
    await expect(page).toHaveURL(arrivo);
    await page.waitForTimeout(500);
    await expect(page).toHaveURL(arrivo);
    expect(finto.quante('profilo_utenti')).toBe(1);
  });
}

test('A1: se il profilo non si carica il login lo dice e si può riprovare', async ({ page }) => {
  const finto = await supabaseRegolabile(page, { ruolo: 'agenzia' });
  finto.guasti.add('profilo_utenti');
  await page.goto('/login');
  await page.getByRole('button', { name: 'Agenzia', exact: true }).click();
  await page.locator('#login-email').fill('prova@example.invalid');
  await page.locator('#login-password').fill('Prova12345');
  await page.locator('form button[type=submit]').click();
  await expect(page.getByText(/non riusciamo a caricare il tuo profilo/)).toBeVisible({ timeout: 15_000 });
  finto.guasti.clear();
  await page.locator('form button[type=submit]').click();
  await expect(page).toHaveURL(/\/dashboard-agenzia$/);
});

test('A2: un errore di rete non fa ricompilare il profilo dell\'agenzia', async ({ page }) => {
  const finto = await supabaseRegolabile(page, { ruolo: 'agenzia', accesso: true });
  finto.guasti.add('mia_agenzia');
  await page.goto('/dashboard-agenzia/dati-aziendali');
  await expect(page.getByRole('heading', { name: 'Area agenzia non raggiungibile' })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/Completa il profilo/)).toHaveCount(0);
  finto.guasti.clear();
  await page.getByRole('button', { name: 'Riprova' }).click();
  await expect(page.getByTestId('banner-azienda')).toContainText('Agenzia di Prova');
});

test('A3: tornando sulla scheda il testo non salvato resta e i dati non si ricaricano', async ({ page }) => {
  const finto = await supabaseRegolabile(page, {
    accesso: true,
    risposte: { volonta: [{ agenzia_id: null, rito: 'Civile', destinazione: 'Cremazione', dettagli_rito: [], note: 'vecchia nota', updated_at: '2026-12-01T00:00:00Z' }] },
  });
  await page.goto('/volonta-nucleo');
  const note = page.getByPlaceholder(/letture, destinazioni benefiche/);
  await expect(note).toHaveValue('vecchia nota');
  expect(finto.quante('profilo_utenti')).toBe(1);
  await note.fill('Nota nuova non ancora salvata');
  await tornaSullaScheda(page);
  await expect.poll(() => finto.quante('profilo_utenti')).toBe(2);
  await page.waitForTimeout(500);
  await expect(note).toHaveValue('Nota nuova non ancora salvata');
  expect(finto.quante('volonta')).toBe(1);
});

test('A4: abbigliamento, musica, allestimenti e sala si salvano e si ritrovano', async ({ page }) => {
  const finto = await supabaseRegolabile(page, { accesso: true });
  await page.goto('/volonta-nucleo');
  const modulo = page.locator('form').first();
  const scegli = (opzione: string) => modulo.locator('select').filter({ has: page.locator('option', { hasText: opzione }) });
  await scegli('Seleziona l\'impresa').selectOption({ index: 1 });
  await scegli('Cattolico').selectOption('Civile');
  await scegli('Sala «Ulivi»').selectOption({ index: 2 });
  await scegli('Tumulazione').selectOption('Tumulazione');
  await scegli('Abito formale scuro').selectOption('Abito formale scuro');
  await scegli('Organista').selectOption('Organista');
  await scegli('Fiori bianchi').selectOption('Fiori bianchi');
  await modulo.getByRole('checkbox').last().check();
  await modulo.getByRole('button', { name: /Registra le mie volontà/ }).click();
  await expect(page.getByRole('heading', { name: 'Volontà registrate' })).toBeVisible();

  const inviata = finto.chiamate.find((c) => c.nome === 'volonta' && c.metodo === 'POST')!.corpo;
  const riga = Array.isArray(inviata) ? inviata[0] : inviata;
  expect(riga.dettagli_rito).toEqual(expect.arrayContaining(['Abbigliamento: Abito formale scuro', 'Musica: Organista', 'Allestimenti: Fiori bianchi']));

  finto.risposte.volonta = [{ ...riga, updated_at: '2026-12-22T10:00:00Z' }];
  await page.reload();
  await expect(scegli('Organista')).toHaveValue('Organista');
  await expect(scegli('Abito formale scuro')).toHaveValue('Abito formale scuro');
  await expect(scegli('Fiori bianchi')).toHaveValue('Fiori bianchi');
  await expect(scegli('Sala «Ulivi»')).toHaveValue(/Ulivi/);
});

test('A6: quando arriva il profilo la pagina non salta in alto, il titolo resta e la visita è una', async ({ page }) => {
  const finto = await supabaseRegolabile(page, { accesso: true, manifesti: manifestiFinti(30) });
  finto.ritardi.profilo_utenti = 1500;
  await page.goto(`/manifesto/${idManifesto(0)}`);
  await expect(page).toHaveTitle(/Persona Prova 0/);
  await page.evaluate(() => window.scrollTo({ top: 400, behavior: 'instant' }));
  await expect(page.getByRole('banner').getByRole('button', { name: 'La mia area' })).toBeVisible();
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(300);
  await expect(page).toHaveTitle(/Persona Prova 0/);
  expect(finto.quante('registra_interazione')).toBe(1);
});

test('A6: le visite dell\'admin non si contano, nemmeno prima che arrivi il profilo', async ({ page }) => {
  const finto = await supabaseRegolabile(page, { accesso: true, ruolo: 'admin' });
  finto.ritardi.profilo_utenti = 500;
  await page.goto('/bacheca');
  await expect(page.getByRole('banner').getByRole('button', { name: 'La mia area' })).toBeVisible();
  await page.waitForTimeout(300);
  expect(finto.quante('registra_interazione')).toBe(0);
});

test('M3: il link «Cookie» porta alla sezione, non in cima alla pagina', async ({ page }) => {
  await supabaseRegolabile(page);
  await page.goto('/bacheca');
  await page.getByRole('contentinfo').getByRole('button', { name: 'Cookie' }).click();
  await expect(page).toHaveURL(/\/privacy#cookie$/);
  // Si aspetta la fine dello scorrimento: prima della correzione la pagina finiva in cima dopo qualche istante.
  await page.waitForTimeout(1500);
  await expect(page.locator('#cookie')).toBeInViewport();
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(300);
});

test('B1: il cambio pagina parte subito dall\'alto', async ({ page }) => {
  await supabaseRegolabile(page, { manifesti: manifestiFinti(30) });
  await page.goto('/bacheca');
  await expect(page.locator('article').first()).toBeVisible();
  await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }));
  // Si misura nel fotogramma successivo: con lo scorrimento animato la pagina sarebbe ancora in basso.
  const y = await page.evaluate(async () => {
    [...document.querySelectorAll<HTMLButtonElement>('footer button')].find((b) => /Termini/.test(b.innerText))!.click();
    while (location.pathname !== '/termini') await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    return window.scrollY;
  });
  expect(y).toBe(0);
});

test('M5: approvare un pensiero non cancella il ringraziamento che si sta scrivendo', async ({ page }) => {
  const pensiero = { id: 'p1', pensiero_id: 'p1', nome_defunto: 'Persona di Prova', nome: 'Amica', testo: 'Un pensiero', approvato: false, creato_il: '2026-12-20T10:00:00Z', created_at: '2026-12-20T10:00:00Z' };
  const finto = await supabaseRegolabile(page, {
    risposte: { famiglia_pensieri: [pensiero], famiglia_manifesto: [{ nome_defunto: 'Persona di Prova', ringraziamento: null }] },
  });
  await page.goto('/famiglia/gettone-di-prova');
  const testo = page.locator('#testo-ringraziamento');
  await testo.fill('Grazie a tutti');
  await page.getByRole('button', { name: 'Approva', exact: true }).click();
  await expect.poll(() => finto.quante('famiglia_pensieri')).toBe(2);
  await page.waitForTimeout(300);
  await expect(testo).toHaveValue('Grazie a tutti');
});
