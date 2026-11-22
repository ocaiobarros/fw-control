import { expect, test, type ConsoleMessage, type Page } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { totp } from './totp';

/*
 * Qualificação visual/funcional contra o PACOTE INSTALADO (não dev server).
 * Credenciais só por ambiente. Evidências em FWC_EVIDENCE_DIR (fora do runtime do produto).
 * Uso: FWC_E2E_URL=http://127.0.0.1:8744 FWC_E2E_USER=... FWC_E2E_PASS=... FWC_E2E_TOTP_SECRET=... FWC_EVIDENCE_DIR=... \
 *      playwright test e2e/visual-qualification.spec.ts
 */
const USER = process.env.FWC_E2E_USER ?? '';
const PASS = process.env.FWC_E2E_PASS ?? '';
const SECRET = process.env.FWC_E2E_TOTP_SECRET ?? '';
const OUT = process.env.FWC_EVIDENCE_DIR ?? 'qualification';
// Iteração visual: FWC_DIST_OVERRIDE serve os assets de um build local via interceptação (API continua a instalada).
// A qualificação FINAL roda SEM esta variável (pacote instalado de ponta a ponta).
const DIST = process.env.FWC_DIST_OVERRIDE ?? '';
const MIME: Record<string, string> = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png' };
async function overrideDist(page: Page) {
  if (!DIST) return;
  await page.route('**/*', async (route) => {
    const u = new URL(route.request().url());
    if (u.pathname.startsWith('/api/')) return route.continue();
    const f = join(DIST, u.pathname === '/' ? 'index.html' : u.pathname);
    const file = existsSync(f) && extname(f) ? f : join(DIST, 'index.html');
    return route.fulfill({ status: 200, body: readFileSync(file), contentType: MIME[extname(file)] ?? 'application/octet-stream' });
  });
}

const ROUTES = [
  '/', '/rede', '/rede/interfaces', '/rede/links', '/rede/internas', '/rede/vlans', '/rede/zonas', '/rede/routing', '/rede/policy-routing',
  '/rede/avancado', '/firewall', '/objetos', '/nat', '/protecao', '/qos', '/vpn', '/sessoes', '/inteligencia', '/geo', '/asn',
  '/incidentes', '/forense', '/conformidade', '/logs', '/historico', '/aprovacoes', '/usuarios', '/auditoria', '/sistema',
  '/firewall/nat', '/firewall/mangle', '/firewall/raw', '/firewall/services', '/firewall/address-lists', '/firewall/connections', '/firewall/explicar',
  '/vpn/clients', '/vpn/sessions', '/vpn/certificates', '/vpn/ca', '/vpn/revocation', '/vpn/server',
];

test.skip(!USER || !PASS || !SECRET, 'credenciais de qualificação ausentes');
test.describe.configure({ mode: 'serial' });

async function login(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Usuário').fill(USER);
  await page.getByLabel('Senha').fill(PASS);
  await page.getByRole('button', { name: 'Entrar' }).click();
  const code = page.getByLabel(/Código do autenticador/);
  await code.waitFor({ state: 'visible', timeout: 10_000 });
  await code.fill(totp(SECRET));
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('navigation', { name: 'Navegação principal' })).toBeVisible({ timeout: 15_000 });
}

test('todas as telas do pacote instalado', async ({ page }) => {
  test.setTimeout(10 * 60_000);
  mkdirSync(`${OUT}/desktop`, { recursive: true });
  mkdirSync(`${OUT}/mobile`, { recursive: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  const results: Record<string, unknown>[] = [];
  let consoleErrors: string[] = [];
  let httpErrors: string[] = [];
  let apiCalls: string[] = [];
  page.on('console', (m: ConsoleMessage) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 300)); });
  page.on('pageerror', (e) => consoleErrors.push(`pageerror: ${e.message.slice(0, 300)}`));
  page.on('response', (r) => {
    const u = new URL(r.url());
    if (u.pathname.startsWith('/api/')) apiCalls.push(`${r.status()} ${u.pathname}`);
    if (r.status() >= 400) httpErrors.push(`${r.status()} ${u.pathname}${u.search}`);
  });
  await overrideDist(page);
  await login(page);
  const only = process.env.FWC_ROUTES ? process.env.FWC_ROUTES.split(',') : ROUTES;
  for (const route of only) {
    consoleErrors = [];
    httpErrors = [];
    apiCalls = [];
    const t0 = Date.now();
    const resp = await page.goto(route, { waitUntil: 'domcontentloaded' });
    await page.locator('main').waitFor({ state: 'visible' });
    await page.waitForTimeout(3500); // dados ao vivo/queries (SSE impede networkidle)
    const name = route === '/' ? 'dashboard' : route.slice(1).replace(/\//g, '_');
    await page.screenshot({ path: `${OUT}/desktop/${name}.png`, fullPage: true });
    const text = (await page.locator('main').innerText()).slice(0, 4000);
    results.push({
      route, http: resp?.status() ?? null, ms: Date.now() - t0, console_errors: consoleErrors, http_errors: httpErrors,
      api_calls: [...new Set(apiCalls)], shows_zero_bytes: /(^|\s)0 B(\s|$)/.test(text), generic_empty: /Nenhum registro\.|sem dados/.test(text),
      excerpt: text.slice(0, 400),
    });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  for (const route of ['/', '/rede/interfaces', '/sessoes']) {
    await page.goto(route, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${OUT}/mobile/${route === '/' ? 'dashboard' : route.slice(1).replace(/\//g, '_')}.png`, fullPage: false });
  }
  writeFileSync(`${OUT}/results.json`, JSON.stringify(results, null, 1));
});
