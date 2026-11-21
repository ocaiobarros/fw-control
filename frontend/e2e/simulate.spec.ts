import { expect, test } from '@playwright/test';
import { ensureCandidate, login } from './helpers';

test('simulate traffic against the candidate shows the packet path', async ({ page }) => {
  test.skip(!process.env.FWC_E2E_PASS, 'LAB credentials required');
  await login(page);
  await page.goto('/firewall?aba=simular');
  await ensureCandidate(page, `e2e-sim-${Date.now()}`);
  await page.getByLabel('Origem').fill('10.10.0.5');
  await page.getByLabel('Destino').fill('8.8.8.8');
  await page.getByLabel('Protocolo').selectOption('TCP');
  await page.getByLabel('Porta destino').fill('443');
  await page.getByLabel('Interface de entrada').selectOption('lan0');
  await page.getByRole('button', { name: 'Simular' }).click();
  await expect(page.getByLabel('Caminho do pacote')).toBeVisible();
  await expect(page.getByText(/kernel não tocado/)).toBeVisible();
});
