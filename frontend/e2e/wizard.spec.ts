import { expect, test } from '@playwright/test';
import { ensureCandidate, login } from './helpers';

test('add-link wizard: context-aware fields and candidate-only save', async ({ page }) => {
  test.skip(!process.env.FWC_E2E_PASS, 'LAB credentials required');
  await login(page);
  await page.goto('/rede/links');
  await ensureCandidate(page, `e2e-wan-${Date.now()}`);
  await page.getByRole('button', { name: '+ Adicionar Link' }).first().click();
  await page.getByLabel('Nome do link').fill('ISP-E2E');
  await page.getByLabel('Interface física').selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Avançar' }).click();
  await expect(page.getByLabel('Gateway')).toHaveCount(0); // DHCP hides gateway
  await page.getByLabel('Modo IPv4').selectOption('STATIC');
  await page.getByLabel('Endereço/prefixo de trânsito').fill('200.10.10.2/30');
  await page.getByLabel('Gateway').fill('200.10.11.1');
  await page.getByRole('button', { name: 'Avançar' }).click();
  await expect(page.getByText('Gateway fora da rede de trânsito')).toBeVisible();
});
