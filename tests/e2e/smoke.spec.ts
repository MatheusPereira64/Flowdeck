import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('flowdeck:onboarding-done', '1'));
});

test('cria quadro e card, abre o card e encontra pela busca', async ({ page, isMobile }, info) => {
  const name = `Quadro ${info.project.name} ${Date.now()}`;
  await page.goto('/boards');
  await page.getByRole('button', { name: /novo quadro/i }).first().click();
  await page.getByRole('dialog').getByLabel('Nome').fill(name);
  await page.getByRole('button', { name: 'Criar quadro' }).click();
  await expect(page.getByText(name).first()).toBeVisible();
  if (!/\/boards\/[0-9a-f-]{36}/.test(page.url())) await page.getByText(name).first().click();
  await expect(page).toHaveURL(/\/boards\/[0-9a-f-]{36}/);

  // Primeiro card na primeira coluna
  await page.getByRole('button', { name: /adicionar card/i }).first().click();
  await page.getByPlaceholder('Título do card').fill('Comprar café');
  await page.getByPlaceholder('Título do card').press('Enter');
  await expect(page.getByText('Comprar café').first()).toBeVisible();

  await page.getByText('Comprar café').first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Comprar café')).toBeVisible();
  await page.keyboard.press('Escape');

  if (!isMobile) {
    await page.keyboard.press('Control+k');
    await page.getByPlaceholder(/Buscar cards, documentos/).fill('café');
    await expect(page.getByRole('option', { name: /Comprar café/ })).toBeVisible();
    await page.keyboard.press('Escape');
  }
});

test('troca de visualização: lista, calendário e linha do tempo', async ({ page }) => {
  await page.goto('/boards');
  const first = page.locator('a[href^="/boards/"]').first();
  await first.click();
  for (const tab of ['Lista', 'Calendário', 'Linha do tempo']) {
    await page.getByRole('tab', { name: tab }).click();
    await expect(page.getByRole('tab', { name: tab })).toHaveAttribute('aria-selected', 'true');
  }
});

test('páginas principais abrem sem erro', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  for (const path of ['/today', '/dashboard', '/agenda', '/documents', '/plans', '/drawings', '/chat', '/agents', '/data', '/settings']) {
    await page.goto(path);
    await expect(page.locator('#root')).not.toBeEmpty();
  }
  expect(errors).toEqual([]);
});
