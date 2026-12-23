import { test, expect, devices } from '@playwright/test';
import { idManifesto, manifestiFinti, supabaseRegolabile, traGiorni } from './aiuti';

test('Android: la cerimonia si aggiunge a Google Calendar', async ({ page }) => {
  await supabaseRegolabile(page);
  await page.goto(`/manifesto/${idManifesto(0)}`);
  const link = page.getByRole('link', { name: 'Aggiungi al calendario' });
  await expect(link).toHaveCount(1);
  await expect(link).toHaveAttribute('href', /^https:\/\/calendar\.google\.com\/.*Persona\+Prova\+0/);
});

test('cerimonia passata: niente calendario', async ({ page }) => {
  const m = { ...manifestiFinti(1)[0], funerale_data: traGiorni(-3) };
  await supabaseRegolabile(page, { manifesti: [m] });
  await page.goto(`/manifesto/${idManifesto(0)}`);
  await expect(page.getByText('Funerale / Cerimonia')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Aggiungi al calendario' })).toHaveCount(0);
});

test.describe('iPhone', () => {
  test.use({ userAgent: devices['iPhone 15'].userAgent });
  test('la cerimonia si scarica come evento .ics', async ({ page }) => {
    await supabaseRegolabile(page);
    await page.goto(`/manifesto/${idManifesto(0)}`);
    await expect(page.getByRole('link', { name: 'Aggiungi al calendario' })).toHaveAttribute('href', `/api/calendario?id=${idManifesto(0)}`);
  });
});
