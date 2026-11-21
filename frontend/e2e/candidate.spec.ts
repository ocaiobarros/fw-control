import { expect, test } from '@playwright/test';
import { ensureCandidate, login } from './helpers';

test('drag reorder creates a CANDIDATE order change visible in the diff (no host mutation)', async ({ page }) => {
  test.skip(!process.env.FWC_E2E_PASS, 'LAB credentials required');
  await login(page);
  await page.goto('/firewall');
  await ensureCandidate(page, `e2e-${Date.now()}`);
  const handles = page.getByRole('button', { name: 'Arrastar para reordenar' });
  await handles.nth(3).dragTo(handles.nth(0));
  await expect(page.getByText('Alteração de ordem (CANDIDATO)')).toBeVisible();
  await page.getByRole('button', { name: 'Gravar no candidato' }).click();
  await page.getByRole('button', { name: 'Revisar' }).click();
  await expect(page.getByText(/Ordem de regra de firewalls alterada|Ordem de regras/)).toBeVisible();
});

test('production apply is always disabled; LAB apply reports LAB_UNAVAILABLE on the production host', async ({ page }) => {
  test.skip(!process.env.FWC_E2E_PASS, 'LAB credentials required');
  await login(page);
  await page.goto('/firewall');
  await ensureCandidate(page, `e2e-apply-${Date.now()}`);
  await page.getByRole('button', { name: '+ Regra' }).click();
  await page.getByLabel('Nome da regra').fill('e2e-rule');
  await page.getByRole('button', { name: 'Salvar no candidato' }).click();
  await page.getByRole('button', { name: 'Aplicar', exact: true }).click();
  await expect(page.getByRole('button', { name: /firewall de produção/ })).toBeDisabled();
  await page.getByLabel(/Motivo da alteração/).fill('teste e2e de apply');
  await page.getByRole('button', { name: /Aplicar com proteção/ }).click();
  await expect(page.getByText('CONFIGURAÇÃO NÃO APLICADA')).toBeVisible();
});
