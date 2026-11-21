import { expect, test } from '@playwright/test';
import { env } from './helpers';
import { totp } from './totp';

// PENDING: requires a FRESH LAB backend with bootstrap password in FWC_E2E_PASS.
test('first login: forced password change, then mandatory MFA enrollment', async ({ page }) => {
  test.skip(!env.pass || !env.newPass, 'requires FWC_E2E_PASS/FWC_E2E_NEWPASS on a fresh LAB instance');
  await page.goto('/login');
  await page.getByLabel('Usuário').fill(env.user);
  await page.getByLabel('Senha').fill(env.pass);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByText('Troca obrigatória de senha')).toBeVisible();
  await page.getByLabel('Senha atual').fill(env.pass);
  await page.getByLabel('Nova senha', { exact: true }).fill(env.newPass);
  await page.getByLabel('Repita a nova senha').fill(env.newPass);
  await page.getByRole('button', { name: 'Salvar nova senha' }).click();
  await page.getByRole('button', { name: 'Iniciar cadastro' }).click();
  const secret = (await page.locator('#otp-secret').textContent())?.trim() ?? '';
  await page.getByLabel('Código de 6 dígitos').fill(totp(secret));
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(page.getByText(/códigos de recuperação AGORA/)).toBeVisible();
});
