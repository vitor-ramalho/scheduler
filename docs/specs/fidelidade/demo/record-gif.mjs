// Records docs/specs/fidelidade/demo/fidelidade.gif on the seeded local stack (npm run seed:demo).
// Needs: api on :3020 (OS_DELIVERY_INTERVAL_MS=1500), client on APP_URL, fake-caixa.mjs on :3099.
//   cd client && DEMO_EMAIL=… DEMO_PASSWORD=… FAKE_CAIXA_KEY=… node ../docs/specs/fidelidade/demo/record-gif.mjs
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

// Deps come from client/node_modules (run from client/).
const require = createRequire(`${process.cwd()}/`);
const { chromium } = require('@playwright/test');
const sharp = require('sharp');

const APP = process.env.APP_URL ?? 'http://localhost:3031';
const CAIXA = 'http://127.0.0.1:3099';
const CLIENT = process.env.DEMO_CLIENT ?? 'Felipe Dias';
const PRO = process.env.DEMO_PRO ?? 'Carla Souza';
const OUT = fileURLToPath(new URL('./fidelidade.gif', import.meta.url));
const { DEMO_EMAIL, DEMO_PASSWORD, FAKE_CAIXA_KEY } = process.env;
if (!DEMO_EMAIL || !DEMO_PASSWORD || !FAKE_CAIXA_KEY) throw new Error('DEMO_EMAIL, DEMO_PASSWORD, FAKE_CAIXA_KEY required');

const frames = [];
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 760 }, locale: 'pt-BR' });
const snap = async (ms = 900) => frames.push({ buf: await page.screenshot(), ms });

await page.goto(`${APP}/sign-in`);
await page.getByLabel('E-mail').fill(DEMO_EMAIL);
await page.getByLabel('Senha').fill(DEMO_PASSWORD);
await page.getByRole('button', { name: 'Entrar' }).click();
await page.waitForURL(/\/dashboard/);

// 1. The Caixa before: nothing received.
await page.goto(CAIXA);
await snap(1500);

// 2. Settings: same URL + key as the Caixa integration, OS off, loyalty on (off by default).
await page.goto(`${APP}/dashboard/integracoes`);
const loyalty = page.getByRole('switch', { name: 'Enviar pontos de fidelidade' });
await loyalty.waitFor();
await snap(1800);
await page.getByLabel('Endereço do softV Caixa').fill(`${CAIXA}/api`);
await page.getByLabel('Chave de integração').fill(FAKE_CAIXA_KEY);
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

// 4. The fake Caixa got the signed credit event (the outbox job runs every 1.5 s).
await page.goto(CAIXA);
await page.getByText('1 evento(s) recebido(s)').waitFor({ timeout: 20_000 });
await page.waitForTimeout(400);
await snap(3500);

await browser.close();
const width = 960;
const bufs = await Promise.all(frames.map((f) => sharp(f.buf).resize({ width }).png().toBuffer()));
await sharp(bufs, { join: { animated: true } })
  .gif({ delay: frames.map((f) => f.ms), loop: 0, effort: 7 })
  .toFile(OUT);
console.log(`wrote ${OUT} (${frames.length} frames)`);
