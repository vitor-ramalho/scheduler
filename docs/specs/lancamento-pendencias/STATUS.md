# STATUS — lancamento-pendencias

2026-12-23: itens 1–6 do PRD implementados e validados localmente (API :4200 + `next start` :4201, banco
`scheduler_agendar`): `/agendar/slug-inexistente` → 404 com "Peça o link novo à empresa" + "Ir para o início"
(API fora do ar → 200 + "Tentar de novo"); CPF/CNPJ inválido → erro no campo e 400 na API; foco no primeiro campo
com erro (cadastro, login, agendamento); nenhum alvo < 48 px em `/`, `/sign-in`, `/sign-up`, 404 e `/agendar`
(390 px); WhatsApp de vendas e links de privacidade/termos.
Extra (achado do teste em produção): headers de segurança na API (o `SecurityMiddleware` existia sem uso) e no
client (`nosniff`, `Referrer-Policy`, HSTS, `X-Frame-Options: DENY` fora de `/agendar`), sem `X-Powered-By`.
Testes: api jest 51 suítes / 384 ok; client `tsc`, `next lint`, `next build`, Playwright `public` + `no-hardcoded-text` 40 ok.

Reteste em produção (achados novos, corrigidos): `X-Frame-Options` passou a `SAMEORIGIN`; `/api/auth/login`
(10 tentativas/15 min por e-mail, 30 por IP) e `/api/auth/register` (10/h por IP) com 429 `RATE_LIMITED` e mensagem
no client; título do 404 do `/agendar` não é mais trocado pelo da página no streaming.
