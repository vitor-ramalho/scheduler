// Local stand-in for the softV Caixa loyalty route (CONTRACT fidelidade §2 v1.1), for the demo GIF only.
//   FAKE_CAIXA_KEY=<the key pasted in the Agendador> node fake-caixa.mjs   → http://127.0.0.1:3099
// POST /api/integrations/inbound/loyalty-events checks Bearer + HMAC and answers like the Caixa; GET / lists what arrived.
import { createHmac } from 'node:crypto';
import { createServer } from 'node:http';

const KEY = process.env.FAKE_CAIXA_KEY;
const PORT = Number(process.env.FAKE_CAIXA_PORT ?? 3099);
if (!KEY) throw new Error('FAKE_CAIXA_KEY is required');
const events = [];
const ledger = new Set();
const points = new Map();
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

function answer(raw, h) {
  const ts = Number(h['x-softv-timestamp']);
  const sig = createHmac('sha256', KEY).update(`${ts}.${raw}`).digest('hex');
  if (h.authorization !== `Bearer ${KEY}` || h['x-softv-signature'] !== sig || Math.abs(Date.now() / 1000 - ts) > 300)
    return [401, { code: 'UNAUTHORIZED' }, false];
  const e = JSON.parse(raw);
  const k = `${e.externalRef}|${e.type}`;
  if (ledger.has(k)) return [200, { status: 'duplicate' }, true];
  if (e.type === 'reversal' && !ledger.has(`${e.externalRef}|credit`)) return [200, { status: 'ignored', reason: 'NOT_CREDITED' }, true];
  ledger.add(k);
  const p = (points.get(e.customer.phone) ?? 0) + (e.type === 'credit' ? 1 : -1);
  points.set(e.customer.phone, p);
  return [200, { status: e.type === 'credit' ? 'credited' : 'reversed', cardId: 'demo-card', points: p }, true];
}

createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    if (req.method === 'POST' && req.url === '/api/integrations/inbound/loyalty-events') {
      const [status, body, signed] = answer(raw, req.headers);
      events.unshift({ at: new Date().toLocaleTimeString('pt-BR'), signed, event: JSON.parse(raw), status, body });
      console.log(status, raw);
      res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
      return;
    }
    const rows = events.map((x) => `<tr><td>${x.at}</td><td><b>${esc(x.event.type)}</b></td><td><code>${esc(x.event.externalRef)}</code></td>
      <td>${esc(x.event.customer.name)} ${esc(x.event.customer.phone)}</td><td>${esc(x.event.amountCents ?? '')}</td>
      <td>${x.signed ? '✅ HMAC ok' : '❌'}</td><td>${x.status} <b>${esc(x.body.status ?? x.body.code)}</b>${x.body.points != null ? ` · ${x.body.points} ponto(s)` : ''}</td></tr>`).join('');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(`<!doctype html><meta http-equiv="refresh" content="1">
      <title>Caixa falso</title><body style="font:15px system-ui;margin:24px"><h2>softV Caixa (falso) — POST /integrations/inbound/loyalty-events</h2>
      <p>${events.length} evento(s) recebido(s)</p><table border="1" cellpadding="6" style="border-collapse:collapse">
      <tr><th>Hora</th><th>type</th><th>externalRef</th><th>customer</th><th>amountCents</th><th>Assinatura</th><th>Resposta</th></tr>${rows}</table>`);
  });
}).listen(PORT, '127.0.0.1', () => console.log(`fake caixa on http://127.0.0.1:${PORT}`));
