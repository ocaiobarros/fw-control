import { expect, type Page } from '@playwright/test';
import { totp } from './totp';

// LAB/build machine only. Credentials come from the environment (never hardcoded).
export const env = {
  user: process.env.FWC_E2E_USER ?? 'admin',
  pass: process.env.FWC_E2E_PASS ?? '',
  newPass: process.env.FWC_E2E_NEWPASS ?? '',
  secret: process.env.FWC_E2E_TOTP_SECRET ?? '',
};

export async function login(page: Page, password = env.newPass || env.pass) {
  await page.goto('/login');
  await page.getByLabel('Usuário').fill(env.user);
  await page.getByLabel('Senha').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  if (env.secret && (await page.getByLabel(/Código do autenticador/).isVisible().catch(() => false))) {
    await page.getByLabel(/Código do autenticador/).fill(totp(env.secret));
    await page.getByRole('button', { name: 'Entrar' }).click();
  }
  await expect(page.getByRole('navigation', { name: 'Navegação principal' })).toBeVisible();
}

export async function ensureCandidate(page: Page, name: string) {
  await page.getByRole('button', { name: '+ Novo candidato' }).click();
  await page.getByLabel('Nome').fill(name);
  await page.getByLabel('Base').selectOption('sample');
  await page.getByRole('button', { name: 'Criar' }).click();
}
