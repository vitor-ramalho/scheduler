// Records docs/specs/fidelidade/demo/fidelidade.gif against a real local softV Caixa.
// Needs: api on :3020 (OS_DELIVERY_INTERVAL_MS=1500), client on APP_URL, the Caixa API + web running, and
// a DEMO_CLIENT appointment today whose phone has a card in the Caixa tenant (e.g. João Lima, (31) 99999-0002).
//   cd client && DEMO_EMAIL=… DEMO_PASSWORD=… CAIXA_API_URL=… CAIXA_KEY=… CAIXA_WEB_URL=… \
//     CAIXA_EMAIL=… CAIXA_PASSWORD=… CAIXA_SLUG=… node ../docs/specs/fidelidade/demo/record-gif.mjs
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

// Deps come from client/node_modules (run from client/).
const require = createRequire(`${process.cwd()}/`);
const { chromium } = require('@playwright/test');
const sharp = require('sharp');

const APP = process.env.APP_URL ?? 'http://localhost:3031';
const CLIENT = process.env.DEMO_CLIENT ?? 'João Lima';
const PRO = process.env.DEMO_PRO ?? 'Carla Souza';
const OUT = fileURLToPath(new URL('./fidelidade.gif', import.meta.url));
const NEEDED = ['DEMO_EMAIL', 'DEMO_PASSWORD', 'CAIXA_API_URL', 'CAIXA_KEY', 'CAIXA_WEB_URL', 'CAIXA_EMAIL', 'CAIXA_PASSWORD', 'CAIXA_SLUG'];
const missing = NEEDED.filter((k) => !process.env[k]);
if (missing.length) throw new Error(`missing env: ${missing.join(', ')}`);
const { DEMO_EMAIL, DEMO_PASSWORD, CAIXA_API_URL, CAIXA_KEY, CAIXA_WEB_URL, CAIXA_EMAIL, CAIXA_PASSWORD, CAIXA_SLUG } = process.env;

const frames = [];
const browser = await chromium.launch();
const opts = { viewport: { width: 1200, height: 760 }, locale: 'pt-BR' };
const page = await browser.newPage(opts);
const caixa = await browser.newPage(opts); // own context: the Caixa backoffice session
const snap = async (ms = 900, p = page) => frames.push({ buf: await p.screenshot(), ms });
const caixaHistory = async () => {
  await caixa.goto(`${CAIXA_WEB_URL}/fidelidade?tab=historico`);
  await caixa.getByText(/^saldo |Sem movimentações/).first().waitFor();
};

await caixa.goto(`${CAIXA_WEB_URL}/login`);
await caixa.getByLabel('E-mail').fill(CAIXA_EMAIL);
await caixa.getByLabel('Senha').fill(CAIXA_PASSWORD);
await caixa.getByLabel('Identificador da Empresa (opcional)').fill(CAIXA_SLUG);
await caixa.getByRole('button', { name: 'Entrar' }).click();
await caixa.waitForURL((u) => !u.pathname.startsWith('/login'));

await page.goto(`${APP}/sign-in`);
await page.getByLabel('E-mail').fill(DEMO_EMAIL);
await page.getByLabel('Senha').fill(DEMO_PASSWORD);
await page.getByRole('button', { name: 'Entrar' }).click();
await page.waitForURL(/\/dashboard/);

// 1. The Caixa loyalty history before.
await caixaHistory();
await snap(1800, caixa);

// 2. Settings: same URL + key as the Caixa integration, OS off, loyalty on (off by default).
await page.goto(`${APP}/dashboard/integracoes`);
const loyalty = page.getByRole('switch', { name: 'Enviar pontos de fidelidade' });
await loyalty.waitFor();
await snap(1800);
await page.getByLabel('Endereço do softV Caixa').fill(CAIXA_API_URL);
await page.getByLabel('Chave de integração').fill(CAIXA_KEY);
const os = page.getByRole('switch', { name: 'Enviar ordens de serviço' });
if ((await os.getAttribute('aria-checked')) === 'true') await os.click();
await snap(900);
if ((await loyalty.getAttribute('aria-checked')) !== 'true') await loyalty.click();
await loyalty.scrollIntoViewIfNeeded();
await snap(1500);
await page.getByRole('button', { name: 'Salvar' }).click();
await page.getByText('Integração salva').waitFor();
await snap(1500);

// 3. Mark today's appointment as Realizado.
await page.goto(`${APP}/dashboard/calendar`);
await page.getByRole('group', { name: 'Visualização' }).getByRole('button', { name: 'Dia' }).click();
await page.getByRole('button', { name: 'Profissional' }).click(); // the day view shows one professional
await page.getByRole('menuitemradio', { name: PRO }).click();
const ev = page.getByRole('button', { name: new RegExp(CLIENT) });
await ev.first().waitFor();
await snap(1200);
await ev.first().click();
const panel = page.getByRole('dialog', { name: CLIENT });
await panel.waitFor();
await snap(1200);
await panel.getByRole('radio', { name: 'Realizado' }).click();
await page.getByText('Status alterado para Realizado').waitFor();
await snap(1800);

// 4. The real Caixa credited the card: a new "Agendador" credit for the client (the outbox runs every 1.5 s).
await page.waitForTimeout(4000);
await caixaHistory();
await caixa.getByText('Agendador', { exact: true }).first().waitFor({ timeout: 20_000 });
await caixa.waitForTimeout(400);
await snap(3500, caixa);

await browser.close();
const width = 960;
const bufs = await Promise.all(frames.map((f) => sharp(f.buf).resize({ width }).png().toBuffer()));
await sharp(bufs, { join: { animated: true } })
  .gif({ delay: frames.map((f) => f.ms), loop: 0, effort: 7 })
  .toFile(OUT);
console.log(`wrote ${OUT} (${frames.length} frames)`);
