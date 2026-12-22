import { test, expect, type Page } from '@playwright/test';
import { AGENZIA, idManifesto, manifestiFinti, supabaseRegolabile, tornaSullaScheda, UTENTE } from './aiuti';

// Fase 2, gruppo 2: caricamento e aggiornamento. Un test per ogni problema riprodotto nell'audit.

const menuBacheca = (page: Page) => page.getByRole('button', { name: 'Vicini, torna ai necrologi' });

test('A5: il link diretto si apre senza aspettare tutto l\'elenco', async ({ page }) => {
  const finto = await supabaseRegolabile(page);
  finto.ritardi.manifesti = 4000;
  await page.goto(`/manifesto/${idManifesto(1)}`);
  await expect(page.getByRole('heading', { name: /Persona Prova 1/ })).toBeVisible({ timeout: 2500 });
  // Quando arriva anche l'elenco la pagina resta com'è.
  await page.waitForTimeout(3000);
  await expect(page.getByRole('heading', { name: /Persona Prova 1/ })).toBeVisible();
  expect(finto.quante('manifesti?id')).toBe(1);
});

test('A5: se il singolo fallisce ma l\'elenco lo contiene, la pagina si apre', async ({ page }) => {
  const finto = await supabaseRegolabile(page);
  finto.guasti.add('manifesti?id');
  finto.ritardi.manifesti = 1000;
  await page.goto(`/manifesto/${idManifesto(1)}`);
  await expect(page.getByRole('heading', { name: /Persona Prova 1/ })).toBeVisible({ timeout: 15_000 });
});

test('A7: dopo un errore la bacheca si riprende da sola cambiando pagina o con «Riprova»', async ({ page }) => {
  const finto = await supabaseRegolabile(page);
  finto.guasti.add('manifesti');
  await page.goto('/bacheca');
  await expect(page.getByRole('alert')).toBeVisible({ timeout: 15_000 });
  await page.goto('/oggi');
  await expect(page.getByRole('alert')).toBeVisible({ timeout: 15_000 });
  finto.guasti.clear();
  await menuBacheca(page).click();
  await expect(page.locator('article')).toHaveCount(3);

  finto.guasti.add('manifesti');
  await page.reload();
  await expect(page.getByRole('alert')).toBeVisible({ timeout: 15_000 });
  finto.guasti.clear();
  await page.getByRole('button', { name: 'Riprova' }).click();
  await expect(page.locator('article')).toHaveCount(3);
});

test('A7: tornando sulla scheda dopo qualche minuto si vedono i manifesti nuovi; subito no', async ({ page }) => {
  await page.clock.install();
  const finto = await supabaseRegolabile(page);
  await page.goto('/bacheca');
  await expect(page.locator('article')).toHaveCount(3);
  finto.risposte.manifesti = manifestiFinti(4);
  await tornaSullaScheda(page);
  await page.waitForTimeout(300);
  expect(finto.quante('manifesti')).toBe(1);
  await page.clock.fastForward('04:00');
  await tornaSullaScheda(page);
  await expect(page.locator('article')).toHaveCount(4);
  // Se la rete cade l'ultimo elenco buono resta a schermo.
  finto.guasti.add('manifesti');
  await page.clock.fastForward('04:00');
  await tornaSullaScheda(page);
  await expect.poll(() => finto.quante('manifesti')).toBeGreaterThan(2);
  await page.waitForTimeout(300);
  await expect(page.locator('article')).toHaveCount(4);
});

test('A7: un manifesto ritirato sparisce dalla bacheca senza ricaricare la pagina', async ({ page }) => {
  const riga = { ...manifestiFinti(1)[0], archiviato_il: null };
  const finto = await supabaseRegolabile(page, { ruolo: 'agenzia', accesso: true, manifesti: [riga] });
  await page.goto('/bacheca');
  await expect(page.locator('article')).toHaveCount(1);
  await page.getByRole('banner').getByRole('button', { name: 'La mia area' }).click();
  await expect(page).toHaveURL(/\/dashboard-agenzia$/);
  await page.evaluate(() => {
    (window as any).nonRicaricata = true;
    history.pushState({}, '', '/dashboard-agenzia/manifesti');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  await page.getByRole('button', { name: /Altre azioni per/ }).click();
  await page.getByRole('button', { name: 'Ritira' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Ritira' }).click();
  await expect(page.getByText(/ora è una bozza/)).toBeVisible();
  finto.risposte.manifesti = [];
  await page.evaluate(() => {
    history.pushState({}, '', '/bacheca');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  await expect(page.getByText('Nessun manifesto in pubblicazione al momento.')).toBeVisible();
  expect(await page.evaluate(() => (window as any).nonRicaricata)).toBe(true);
});

test('M4: cambiando periodo in fretta restano i numeri del periodo scelto', async ({ page }) => {
  await supabaseRegolabile(page, { ruolo: 'agenzia', accesso: true });
  await page.route('https://test.supabase.co/rest/v1/rpc/agenzia_andamento', async (route) => {
    const giorni = route.request().postDataJSON().p_giorni as number;
    if (giorni >= 30) await new Promise((r) => setTimeout(r, 1200));
    await route.fulfill({ json: [{ aperture_periodo: giorni, pensieri_periodo: 0, omaggi_periodo: 0 }] }).catch(() => {});
  });
  await page.goto('/dashboard-agenzia');
  await expect(page.getByTestId('kpi-visite')).toContainText('7');
  await page.getByRole('tab', { name: /30/ }).click();
  await page.getByRole('tab', { name: 'Oggi' }).click();
  await page.waitForTimeout(2000);
  await expect(page.getByTestId('kpi-visite').locator('p, div').getByText(/^1$/)).toBeVisible();
  await expect(page.getByTestId('kpi-visite').getByText(/^30$/)).toHaveCount(0);
});

// Canale in tempo reale finto: accetta l'iscrizione e permette al test di mandare un avviso.
async function tempoRealeFinto(page: Page) {
  const stato = { iscrizioni: [] as any[], avvisa: () => {} };
  await page.routeWebSocket(/test\.supabase\.co\/realtime/, (ws) => {
    ws.onMessage((testo) => {
      // Protocollo Phoenix: [join_ref, ref, topic, evento, dati]
      const [join, ref, topic, evento, dati] = JSON.parse(String(testo));
      const invia = (ev: string, payload: unknown, r: string | null = null) => ws.send(JSON.stringify([join, r, topic, ev, payload]));
      if (evento !== 'phx_join') return invia('phx_reply', { status: 'ok', response: {} }, ref);
      const cambi = (dati.config.postgres_changes as any[]).map((c, i) => ({ ...c, id: i + 1 }));
      stato.iscrizioni.push(...cambi);
      stato.avvisa = () =>
        invia('postgres_changes', {
          ids: [1],
          data: { type: 'INSERT', schema: 'public', table: 'notifiche_nucleo', commit_timestamp: '2026-12-22T10:00:00Z', columns: [], record: {}, errors: null },
        });
      invia('phx_reply', { status: 'ok', response: { postgres_changes: cambi } }, ref);
    });
  });
  return stato;
}
const AVVISO = { id: 'n1', titolo: 'Avviso', messaggio: 'Prova', manifesto_id: idManifesto(0), defunto_nome: 'Persona', comune: 'Modena', data_pubblicazione: '2026-12-22', letta: false, data_creazione: '2026-12-22T10:00:00Z' };

test('campanella: un avviso nuovo compare subito, senza cambiare scheda né ricaricare', async ({ page }) => {
  const canale = await tempoRealeFinto(page);
  const finto = await supabaseRegolabile(page, { accesso: true });
  await page.goto('/bacheca');
  await expect.poll(() => canale.iscrizioni.length).toBe(1);
  expect(canale.iscrizioni[0]).toMatchObject({ event: 'INSERT', table: 'notifiche_nucleo', filter: `user_id=eq.${UTENTE}` });
  await expect.poll(() => finto.quante('notifiche_nucleo')).toBeGreaterThan(0);
  await page.waitForTimeout(300);
  finto.risposte.notifiche_nucleo = [AVVISO];
  canale.avvisa();
  await expect(page.getByRole('banner').getByText('1', { exact: true })).toBeVisible();
});

test('campanella: chi non ha fatto l\'accesso non apre connessioni in tempo reale', async ({ page }) => {
  const prese: string[] = [];
  page.on('websocket', (w) => prese.push(w.url()));
  await supabaseRegolabile(page);
  await page.goto('/bacheca');
  await expect(page.locator('article')).toHaveCount(3);
  await page.waitForTimeout(500);
  expect(prese).toEqual([]);
});

test('M6: la campanella si aggiorna tornando sulla scheda anche se il tempo reale non funziona', async ({ page }) => {
  await page.clock.install();
  await page.routeWebSocket(/test\.supabase\.co\/realtime/, (ws) => ws.close());
  const finto = await supabaseRegolabile(page, { accesso: true });
  await page.goto('/bacheca');
  await expect.poll(() => finto.quante('notifiche_nucleo')).toBeGreaterThan(0);
  const prima = finto.quante('notifiche_nucleo');
  finto.risposte.notifiche_nucleo = [AVVISO];
  await page.clock.fastForward('02:00');
  await tornaSullaScheda(page);
  await expect.poll(() => finto.quante('notifiche_nucleo')).toBeGreaterThan(prima);
  await expect(page.getByRole('banner').getByText('1', { exact: true })).toBeVisible();
});

test('B5: «Pubblica» e poi chiudi: l\'elenco mostra la bozza aggiornata', async ({ page }) => {
  const riga: Record<string, any> = {
    ...manifestiFinti(1)[0], agenzia_id: AGENZIA, pubblicato: false, pubblicato_il: null, archiviato_il: null,
    data_morte: '2026-12-20', nome_visualizzato: 'Persona Prova 0', commiato_tipo: 'Cremazione',
  };
  const finto = await supabaseRegolabile(page, { ruolo: 'agenzia', accesso: true, manifesti: [riga] });
  finto.risposte['manifesti?id'] = (corpo: any) => {
    if (corpo) Object.assign(riga, corpo);
    return [riga];
  };
  await page.goto('/dashboard-agenzia/manifesti');
  await page.getByRole('button', { name: 'Modifica Persona Prova 0' }).click();
  const editor = page.getByRole('dialog').first();
  await editor.getByLabel(/Nome visualizzato/).fill('Persona Rinominata');
  await editor.getByRole('button', { name: 'Pubblica', exact: true }).click();
  await page.getByRole('dialog', { name: 'Pubblica manifesto' }).getByRole('button', { name: 'Annulla' }).click();
  await editor.getByRole('button', { name: 'Chiudi', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByTestId('riga-manifesto')).toContainText('Persona Rinominata');
});
