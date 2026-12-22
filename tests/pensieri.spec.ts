import { expect, test, type Page } from '@playwright/test';
import { idManifesto, manifestiFinti, supabaseRegolabile } from './aiuti';

// Pensieri chiesti solo per i manifesti a schermo (funzione pensieri_dei_manifesti nel database).
const pensiero = (n: number, testo: string, totale?: number) => ({
  manifesto_id: idManifesto(n), nome: 'Anna', relazione: null, testo, creato_il: '2026-12-20T10:00:00Z', ...(totale ? { totale } : {}),
});
const DEL_PRIMO = [pensiero(0, 'Testo recente', 3), pensiero(0, 'Testo di mezzo', 3), pensiero(0, 'Testo vecchio', 3)];
const risposta = (corpo: any) => (corpo.p_manifesti.includes(idManifesto(0)) ? DEL_PRIMO.slice(0, corpo.p_massimo) : []);
const chiamate = (finto: Awaited<ReturnType<typeof supabaseRegolabile>>) => finto.chiamate.filter((c) => c.nome === 'pensieri_dei_manifesti').map((c) => c.corpo);

test('bacheca: una sola richiesta per tutte le card, con ultimo pensiero e totale', async ({ page }) => {
  const finto = await supabaseRegolabile(page, { risposte: { pensieri_dei_manifesti: risposta } });
  await page.goto('/bacheca');
  const card = page.locator('article').filter({ hasText: 'Testo recente' });
  await expect(card).toContainText('3 pensieri');
  await expect(card).not.toContainText('Testo vecchio');
  await page.waitForTimeout(300);
  const c = chiamate(finto);
  expect(c).toHaveLength(1);
  expect(c[0].p_massimo).toBe(1);
  expect([...c[0].p_manifesti].sort()).toEqual([0, 1, 2].map(idManifesto));
  expect(finto.quante('pensieri_pubblici')).toBe(0);
});

test('bacheca con più di 100 manifesti: nessuno resta senza pensieri', async ({ page }) => {
  const finto = await supabaseRegolabile(page, { manifesti: manifestiFinti(120), risposte: { pensieri_dei_manifesti: risposta } });
  await page.goto('/bacheca');
  await expect(page.getByText('Testo recente')).toBeVisible();
  const c = chiamate(finto).filter((x) => x.p_massimo === 1);
  expect(Math.max(...c.map((x) => x.p_manifesti.length))).toBeLessThanOrEqual(100);
  expect(new Set(c.flatMap((x) => x.p_manifesti)).size).toBe(await page.locator('article').count());
});

test('pagina del manifesto: chiede tutti i pensieri, solo del suo manifesto', async ({ page }) => {
  const finto = await supabaseRegolabile(page, { risposte: { pensieri_dei_manifesti: risposta } });
  await page.goto(`/manifesto/${idManifesto(0)}`);
  await expect(page.getByRole('heading', { name: 'Pensieri e cordogli (3)' })).toBeVisible();
  await expect(page.getByText('Testo vecchio')).toBeVisible();
  expect(chiamate(finto)).toEqual([{ p_manifesti: [idManifesto(0)], p_massimo: 500 }]);
});

async function senzaFunzioneNuova(page: Page) {
  await page.route('https://test.supabase.co/rest/v1/rpc/pensieri_dei_manifesti', (r) =>
    r.fulfill({ status: 404, json: { code: 'PGRST202', message: 'Could not find the function', details: null, hint: null } }));
}

test('prima dell\'SQL: si usa la funzione di prima e i pensieri si vedono lo stesso', async ({ page }) => {
  const finto = await supabaseRegolabile(page, { risposte: { pensieri_pubblici: DEL_PRIMO.map(({ totale: _t, ...r }) => r) } });
  await senzaFunzioneNuova(page);
  await page.goto('/bacheca');
  await expect(page.locator('article').filter({ hasText: 'Testo recente' })).toContainText('3 pensieri');
  await page.locator('article').filter({ hasText: 'Testo recente' }).getByText('Persona Prova 0').first().click();
  await expect(page.getByRole('heading', { name: 'Pensieri e cordogli (3)' })).toBeVisible();
  expect(finto.quante('pensieri_pubblici')).toBe(1);
});
