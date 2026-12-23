# Auditoria de lançamento — softV Agendador

Re-auditoria: 2026-12-23 · Branch: `audit/lancamento` (sai de `da50279`, que é a `main` hoje em produção).
Auditoria anterior: mesmo dia, commit `fcb6215` (as correções dela estão nesta branch, **não publicadas**).

## Como foi feito

- **Produção** (https://agendador.softv.cloud e https://api.agendador.softv.cloud): só leitura, sem login e sem enviar nada. Usei `curl` (status, `<title>`, meta e `<link>` de `/`, `/sign-in`, `/sign-up`, `/robots.txt`, `/sitemap.xml`, `/favicon.ico`, `/apple-touch-icon.png`, `/privacidade`, `/termos`, uma rota inexistente e `/agendar/<slug-inexistente>`) e o navegador embutido em 390 px (alvos de toque, largura de rolagem, requisições para outros domínios).
- **Local**: o client (`next dev`) rodou em :4201, apontando para a API em :4200. **O Docker do Mac está travado** (`docker ps` não responde; o Postgres em :55432 aceita a conexão TCP e derruba com `ECONNRESET`). Por isso a API e o banco não subiram, e **as duas jornadas não foram refeitas de ponta a ponta nesta rodada.** Dá para testar o que não depende do banco: landing, cadastro e login (validação e erro com a API fora do ar), o 404, o `/agendar` com a API fora do ar, robots, sitemap, ícones e OG. Desktop (1024 px) e 390 px. O tamanho da janela foi restaurado no final.
- Para a jornada (b) completa (serviço → profissional → horário → dados → Pix → confirmação) e a (a) dono → painel, vale a evidência da auditoria anterior (seção no fim). O código do fluxo não mudou desde então (`git diff da50279 HEAD -- client/src/components/booking` vazio).

**Ação do dono:** reinicie o Docker Desktop. Com ele de pé, a jornada completa se refaz em ~15 min (`npm run seed:demo` em `api/`).

## Resumo

| # | Item | Produção hoje (`da50279`) | Branch (`audit/lancamento`) | Evidência |
|---|------|---------------------------|-----------------------------|-----------|
| 1 | Página 404 útil | ❌ | ⚠️ | Prod: `/rota-inexistente-xyz` → 404 com `<title>404: This page could not be found.</title>`, em inglês e sem nenhum link. Branch: 404 próprio em pt-BR, "Página não encontrada · Agendador", com "Voltar para o início" e "Entrar na minha conta" e sem vazar em 390 px (`client/src/app/not-found.tsx`). ⚠️ `/agendar/<slug-inexistente>` responde **HTTP 200** (prod e branch) com "Este link de agendamento não existe ou foi desligado pela empresa.", sem nenhum link nem botão (prod, navegador: `links: []`). |
| 2 | CTA claro na primeira tela | ✅ | ✅ | 390 px: H1 "A agenda da sua clínica, simples de usar." e "Criar conta" em largura total, visíveis sem rolar (print). Desktop 1024 px: "Criar conta" acima da dobra. No `/agendar`, a lista de serviços já é a ação ("Passo 1 de 4", auditoria anterior). |
| 3 | Títulos e descrições | ⚠️ | ✅ | Prod: `/sign-in`, `/sign-up` e `/agendar/*` repetem a descrição da landing. Branch: `/sign-up` "Cadastre sua clínica no Agendador…", `/sign-in` "Acesse a agenda da sua clínica…", 404 com título próprio e `/agendar/<slug>` com "Agende na {empresa}". |
| 4 | Open Graph e favicon | ❌ | ✅ | Prod: nenhuma tag `og:*`; `/favicon.ico` e `/apple-touch-icon.png` dão 404 (só `icon.svg`). Branch: `og:*` + `twitter:card`, imagem 1200×630 (`/opengraph-image` 200 `image/png`) e preview por empresa em `/agendar/[slug]/og`. **Corrigido agora:** `favicon.ico` (16/32/48) e `apple-icon.png` 180 px, gerados do `icon.svg`. O HTML local já tem `<link rel="icon" href="/favicon.ico">` e `<link rel="apple-touch-icon" … sizes="180x180">`. Em dev o `og:image` sai com `localhost`; no build, com `https://agendador.softv.cloud` (conferido na auditoria anterior). |
| 5 | robots.txt e sitemap.xml | ❌ | ✅ | Prod: os dois dão 404. Branch: `robots.txt` com `Disallow: /dashboard`, `/backoffice`, `/organization-disabled` e `/agendar/*/r/`, mais `Sitemap:`; `sitemap.xml` com `/`, `/sign-up` e `/sign-in`, sem rota interna. |
| 6 | Alt + acessibilidade (toque ≥ 48 px) | ⚠️ | ⚠️ | Alt: a única imagem da landing tem "Agenda semanal do Agendador com dados de exemplo"; logo e QR Pix têm alt (auditoria anterior). Contraste e foco visível ok (idem). **Toque < 48 px em 390 px** (prod = branch): header "Começar" 84×36, "Entrar" 66×36, logo 132×36; rodapé "Entrar" e "Criar conta" 67×20; todos os inputs e o botão de `/sign-in` e `/sign-up` com 44 px de altura; link "Criar conta" no login 75×17; "Entrar" no cadastro 41×17. No `/agendar`, o botão de voltar tem 44 px (o resto, 48 px; auditoria anterior). |
| 7 | Navegação e CTA mobile | ✅ | ✅ | `scrollWidth` = 390 em `/`, `/sign-in`, `/sign-up`, 404 e `/agendar` (prod e local). Não precisa de menu: o header tem só 2 ações. O CTA principal tem largura total, na zona do polegar. |
| 8 | Loading, erro e obrigado | ⚠️ | ⚠️ | Cadastro vazio: erro em pt-BR por campo ("Informe seu sobrenome.", "Informe o CNPJ ou CPF."…; print). Cadastro e login com a API fora do ar: "Não foi possível conectar. Verifique sua conexão e tente novamente. Seus dados foram mantidos." `/agendar` com a API fora do ar: "Não foi possível carregar." + "Tentar de novo". Loading, sucesso e Pix: ✅ na auditoria anterior. ⚠️ **CPF/CNPJ "123" passa** pela validação do client (não houve erro de campo; a API aceitou "123" na auditoria anterior). ⚠️ Depois do envio com erro, o foco fica no botão (`activeElement = BUTTON`; não há `.focus()` em `BookingFlow` nem no cadastro). |
| 9 | Privacidade, termos e cookies | ❌ | ❌ | `/privacidade` e `/termos` dão 404 em prod; não existe página nem link no rodapé (o rodapé tem só "Agendador", "Entrar" e "Criar conta") nem no cadastro (0 links). O sistema coleta nome, e-mail, senha, CPF/CNPJ e telefone do dono, e nome, WhatsApp e e-mail do cliente final. O `/agendar` só tem a frase "Usamos seu nome e WhatsApp só para este agendamento." Banner de cookies: **não é necessário hoje** (nenhuma requisição para outro domínio na landing de prod; só `localStorage` de sessão). |
| 10 | Analytics e contato | ❌ | ❌ | Analytics: nenhum (prod: `performance` sem nenhum host externo; nada de gtag/plausible/umami em `client/src`). Contato da softV: nenhum `wa.me`, `mailto:` ou `tel:` na landing, no cadastro ou no login; `SUPPORT_EMAIL = ""` (`client/src/config/support.ts`). O formulário de cadastro chega ao banco, mas **ninguém da softV é avisado** (`api/src/auth/auth.service.ts` `register` não manda e-mail nem notificação). O agendamento chega ao painel do dono (auditoria anterior). O "Falar no WhatsApp" da empresa no `/agendar` funciona (idem). |

## O que mudou desde a auditoria anterior

- **Produção:** nada mudou nos 10 itens. A `main` (`da50279`) já tinha o link público, o sinal Pix e o Desempenho, e as correções de `fcb6215` continuam só na branch. Em produção hoje: 1, 4, 5, 9 e 10 ❌; 3, 6 e 8 ⚠️.
- **Branch:** foram adicionados `favicon.ico` e `apple-touch-icon` (era a pendência 9), e o item 4 passa a ✅ pleno.
- **Pendências anteriores, estado atual:** cadastro sem prazo/contato e sem aviso à softV, **continua**; sem privacidade/termos, **continua**; slug inexistente com 200 e sem ação, **continua** (prod confirmado no navegador); `SUPPORT_EMAIL` vazio, **continua**; sem analytics, **continua**; toque pequeno, **continua**, e pior pelo critério novo de 48 px (inputs e botões dos formulários com 44 px também ficam abaixo); CPF/CNPJ sem validação, **continua**; foco no erro, **continua**; favicon.ico/apple-touch, **resolvido na branch**.

## Corrigido nesta rodada (trivial e seguro)

- `client/src/app/favicon.ico`: ICO com PNG 16/32/48 gerado do `icon.svg`.
- `client/src/app/apple-icon.png`: 180×180, fundo opaco `#0f766e`.

Validação: `tsc --noEmit` ok; `next lint` "No ESLint warnings or errors"; `/favicon.ico` 200 `image/x-icon` e `/apple-icon.png` 200 `image/png` no dev, com os `<link>` no HTML. A API não foi alterada, então não rodei os testes dela. Não rodei `next build` nesta rodada.

## Pendências para aprovar (ordem pelo impacto na jornada)

| Prioridade | Problema | Correção proposta | Esforço |
|---|---|---|---|
| 0 | **As correções de `fcb6215` + esta rodada não estão em produção** (404 cru, sem OG, sem robots/sitemap, sem favicon.ico). | Revisar e fazer merge da `audit/lancamento` na `main` (o deploy é automático). | P |
| 1 | **Cadastro do dono termina num beco sem saída**: "o acesso será liberado pela nossa equipe", sem prazo, sem contato e sem aviso à softV. | (a) Avisar a softV a cada cadastro usando o `EmailService` existente (`api/src/notification/email.service.ts`). (b) Mostrar o prazo e o WhatsApp de vendas (wa.me/5531973104849) na tela "Cadastro recebido" e no aviso do login. **Pendência do dono:** prazo de liberação e e-mail que recebe o aviso. | P–M |
| 2 | **Privacidade e termos inexistentes** (LGPD: CPF/CNPJ, telefone e dados de clientes finais). | Criar `/privacidade` e `/termos`; linkar no rodapé da landing, no cadastro ("ao criar conta você aceita…") e no `/agendar`. **Pendência do dono:** o texto legal (não inventei; controlador softV, CNPJ 57.411.441/0001-01; cada empresa é controladora dos dados dos próprios clientes). | M (código P; texto com o dono/jurídico) |
| 3 | **Slug inexistente no `/agendar`**: HTTP 200 e tela sem ação, justo no primeiro contato do cliente final. | `notFound()` em `app/agendar/[slug]/page.tsx` quando a API responder 404 (distinguindo de API fora do ar), e na tela "Peça o link novo à empresa" + link para o início. | P |
| 4 | **Nenhum contato da softV visível.** | Pôr o WhatsApp de vendas no rodapé da landing e preencher `SUPPORT_EMAIL`. **Pendência do dono:** e-mail de suporte. | P |
| 5 | **Alvos de toque < 48 px** (header 36 px, links de texto 17–20 px, inputs e botões de formulário 44 px, voltar do `/agendar` 44 px). | `h-12` em inputs e botões dos formulários e no voltar; `min-h-12` nos botões `size="sm"` do header; `inline-flex min-h-12 items-center` nos links de texto. Muda o visual, então precisa do seu OK. | P |
| 6 | **Sem analytics**: não dá para medir landing → cadastro nem link → agendamento. | Analytics sem cookies (Plausible/Umami self-hosted, dispensa banner) com eventos "cadastro enviado" e "agendamento criado". **Pendência do dono:** a ferramenta. Com GA4/Meta Pixel, vai precisar de banner de cookies e de atualizar a política. | M |
| 7 | CPF/CNPJ sem validação ("123" aceito). | Validar o dígito verificador no `RegisterDto` da API e no client, com mensagem em pt-BR. | P |
| 8 | Foco não vai para o primeiro campo com erro (cadastro e agendamento). | `focus()` no primeiro campo inválido depois do submit. | P |
| 9 | Erro de hidratação no painel (só no dev; auditoria anterior). | Fazer o `AuthGuard` renderizar o mesmo no servidor e no cliente. | P |

## Evidência herdada da auditoria anterior (banco local de pé)

- Jornada (b): `/agendar/barbearia-exemplo` → "Corte + barba" → Bruno Alves → 24/12 11:00 → envio vazio (erros por campo) → dados de teste → Pix de R$ 30,00 → "Já paguei" → "Pagamento informado — aguardando conferência"; o dono vê o sinal pendente em `/dashboard/agendamento-online`.
- Jornada (a): landing → `/sign-up` → "Cadastro recebido" (conta fica `pending_activation`) → `/sign-in` ("O acesso da sua clínica ainda não foi liberado.") → login do dono do seed → painel.
- Dados de teste **só no banco local** `scheduler_agendar`: o agendamento "Cliente Teste Auditoria" e a conta pendente `auditoria@exemplo.test`. Nesta rodada nada foi gravado: os envios falharam com a API fora do ar.

## Não testado

- Nesta rodada: as duas jornadas de ponta a ponta, o `/agendar/<slug>` com empresa real e a medição de toque dentro do fluxo (Docker travado); `next build`.
- Em produção: nenhum `/agendar/<slug>` real (não sei os slugs públicos e não consultei o banco de produção), login e envios (fora do escopo, só leitura).
- Sempre: envio real de WhatsApp/e-mail, liberação pelo backoffice de uma conta nova, leitores de tela e o preview real no WhatsApp (só conferi as tags e as imagens).
