# Auditoria de lançamento — softV Agendador

Data: 2026-12-23 · Branch: `audit/lancamento` (base `feat/agendador-paridade`, ainda não publicada)

## Como foi feito

- **Produção** (https://agendador.softv.cloud, roda a `master` antiga): só leitura sem login — `curl` do HTML/headers de `/`, `/sign-in`, `/sign-up`, `/robots.txt`, `/sitemap.xml`, `/favicon.ico`, uma rota inexistente e `/agendar/<slug-inexistente>`. Nada enviado.
- **Local** (API :4200 com banco `scheduler_agendar`, client :4201, `npm run seed:demo`): navegação real no Chrome (janela de ~500 px) e medição em iframe de 390 px (largura de rolagem, alvos de toque < 44 px, imagens e alt, botões visíveis na primeira tela).
- Jornada **(b) cliente final** feita de ponta a ponta: `/agendar/barbearia-exemplo` → "Corte + barba" → Bruno Alves → 24/12 11:00 → envio vazio (erros) → dados de teste → tela do agendamento com Pix de R$ 30,00 → "Já paguei" → "Pagamento informado — aguardando conferência". O dono vê o sinal pendente em `/dashboard/agendamento-online`.
- Jornada **(a) dono**: landing → `/sign-up` (validação vazia testada no navegador; cadastro testado pela API local) → `/sign-in` com a conta nova → login do dono do seed → painel.

## Resumo

| # | Item | Produção hoje | Branch, depois das correções | Evidência |
|---|------|---------------|------------------------------|-----------|
| 1 | Página 404 útil | ❌ | ⚠️ | Prod: `/rota-inexistente` mostra o 404 cru do Next em inglês ("This page could not be found."). Corrigido: `client/src/app/not-found.tsx` (pt-BR, "Voltar para o início" + "Entrar"), HTTP 404 e noindex. Ainda falta: `/agendar/<slug-inexistente>` responde **HTTP 200** e mostra "Página não encontrada" sem nenhum link ou ação (`BookingFlow.tsx` `NotFound`). |
| 2 | CTA claro na primeira tela | ✅ | ✅ | Landing em 390 px: H1 "A agenda da sua clínica, simples de usar." e o botão "Criar conta" (largura total, 48 px) aparecem sem rolar. No `/agendar/<slug>` a lista de serviços já é a ação, com "Passo 1 de 4" e "Escolha o serviço". |
| 3 | Títulos e descrições | ⚠️ | ✅ | Prod: `/sign-in`, `/sign-up` e o 404 repetem a descrição da landing. Corrigido: descrições próprias em pt-BR (`Meta.signIn/signUp.description`, `PublicBooking.meta.bookingDescription`) e o 404 com título próprio. O `/agendar/<slug>` já tinha "Agende na {empresa}" e a descrição da empresa. As páginas do painel herdam o título padrão (são privadas, impacto baixo). |
| 4 | Open Graph e favicon | ❌ | ✅ | Prod: nenhuma tag `og:*` em lugar nenhum; `/favicon.ico` dá 404 (o `icon.svg` existe e está linkado). Corrigido: `metadataBase` + `og:title/description/locale/site_name` no layout; imagem 1200×630 da landing (`app/opengraph-image.tsx`); no `/agendar/<slug>` sem logo, uma imagem com o nome e a cor da empresa (`app/agendar/[slug]/og/route.tsx`), e o logo continua sendo usado quando existe. Conferido em `next build && next start`: `og:image` absoluto `https://agendador.softv.cloud/...`. Sem `favicon.ico`/`apple-touch-icon` (só SVG): fica ⚠️ leve, porque alguns crawlers antigos pedem `.ico`. |
| 5 | robots.txt e sitemap.xml | ❌ | ✅ | Prod: os dois dão 404. Corrigido: `app/robots.ts` bloqueia `/dashboard`, `/backoffice`, `/organization-disabled` e `/agendar/*/r/` (links de agendamento, que funcionam como senha); `app/sitemap.ts` lista `/`, `/sign-up` e `/sign-in`. Os `/agendar/<slug>` das empresas não estão no sitemap (não existe uma lista pública deles). |
| 6 | Alt e acessibilidade básica | ⚠️ | ⚠️ | A única imagem da landing tem alt descritivo; o logo da empresa usa "Logo da {nome}"; o QR do Pix tem "QR Code Pix do sinal"; ícones têm `aria-hidden`. Contraste: muted `#4b5563` sobre `#f6f8f8` ≈ 7:1; a cor da empresa escolhe texto preto ou branco automaticamente (`brandColors`). Foco visível em botões, inputs e escolhas. **Alvos de toque < 44 px em 390 px**: header da landing "Começar" 84×36 e "Entrar" 66×36; links do rodapé "Entrar" e "Criar conta" 67×20; "Criar conta" no `/sign-in` 75×17; "Entrar" no `/sign-up` 41×17. O fluxo `/agendar` não tem nenhum alvo pequeno. |
| 7 | Navegação e CTA mobile | ✅ | ✅ | Em 390 px, `scrollWidth` = 390 em `/`, `/sign-in`, `/sign-up`, `/agendar/<slug>` e no 404: nada vaza para o lado. A landing não tem menu hambúrguer (só 2 botões no header, que bastam). No `/agendar`, os horários ficam em grade 4×N com botões de 48 px, o botão "Confirmar" ocupa a largura toda e há botão de voltar de 44 px. |
| 8 | Estados de carregamento, erro e obrigado | ⚠️ | ⚠️ | ✅ Agendamento: skeleton ao carregar, "Agendando…" com spinner, erros por campo em pt-BR ("Informe seu nome.", "Informe um celular com DDD…"), códigos da API traduzidos (horário tomado, duplicado, muitas tentativas, sem conexão), tela de sucesso com Pix, prazo e "Pagamento informado — aguardando conferência". ✅ Login: "Entrando…" e "O acesso da sua clínica ainda não foi liberado." ✅ Cadastro: validação de todos os campos, "Criando conta…" e a tela "Cadastro recebido". ⚠️ CPF/CNPJ não é validado (a API aceitou "123"). ⚠️ Depois de enviar com erro, o foco não vai para o primeiro campo errado. ⚠️ O dev mostra um erro de hidratação no painel (`AuthGuard`/Toaster); o usuário não percebe. |
| 9 | Privacidade, termos e cookies | ❌ | ❌ | Não existe página de privacidade nem de termos (`grep` em `client/src`: nada) e o rodapé não linka nenhuma. O sistema coleta nome, WhatsApp e e-mail do cliente final, e nome, e-mail, CPF/CNPJ e telefone do dono, sem link para uma política. O `/agendar` tem a frase "Usamos seu nome e WhatsApp só para este agendamento." e um consentimento de WhatsApp opcional (desmarcado por padrão: bom). Banner de cookies **não é necessário** hoje: não há analytics nem rastreamento, só `localStorage` de sessão. |
| 10 | Analytics e contato | ❌ | ❌ | Nenhum analytics instalado (nada no HTML de prod nem em `client/src`). Contato da softV: `SUPPORT_EMAIL = ""` em `client/src/config/support.ts`, então o rodapé não mostra nenhum contato, e o WhatsApp de vendas (wa.me/5531973104849) não aparece em lugar nenhum. O "Falar no WhatsApp" da empresa no `/agendar` funciona (`https://wa.me/5511987650000` a partir do telefone do seed). O formulário de agendamento chega de verdade: aparece no painel do dono como sinal pendente. O formulário de cadastro também chega (organização `pending_activation`), mas **ninguém é avisado**: não sai e-mail nem notificação para a softV (`auth.service.ts` `register`), e o dono fica sem prazo e sem contato. |

## O que foi corrigido nesta branch (triviais e seguros)

- `client/src/config/site.ts`: origem pública (`https://agendador.softv.cloud`) usada em OG, robots e sitemap.
- `client/src/app/layout.tsx`: `metadataBase`, Open Graph e `twitter:card`.
- `client/src/app/opengraph-image.tsx`: imagem de preview da landing e das páginas sem imagem própria.
- `client/src/app/agendar/[slug]/og/route.tsx` + `client/src/app/agendar/[slug]/page.tsx`: preview com o nome e a cor da empresa quando ela não tem logo; `og:url` absoluto.
- `client/src/app/robots.ts` e `client/src/app/sitemap.ts`.
- `client/src/app/not-found.tsx`: 404 em pt-BR com caminho de volta.
- `client/src/app/sign-in/layout.tsx`, `client/src/app/sign-up/layout.tsx`, `client/src/app/agendar/[slug]/r/[token]/page.tsx`: descrições próprias.
- `client/locales/pt-BR.json` e `client/locales/en-US.json`: textos novos (`Meta.*.description`, `NotFound`, `PublicBooking.meta.bookingDescription`).

Validação: `tsc --noEmit` ok, `next lint` sem avisos, `next build` ok; HTML conferido no `next start` (tags acima) e as imagens OG abertas e revisadas. Não rodei os testes Playwright. A API não foi alterada.

## Pendências para aprovar (ordem de prioridade pelo impacto na jornada)

| Prioridade | Problema | Correção proposta | Esforço |
|---|---|---|---|
| 1 | **Cadastro do dono termina num beco sem saída**: "o acesso será liberado pela nossa equipe", sem prazo, sem contato e sem aviso para a softV. | (a) Avisar a softV a cada cadastro (e-mail para o endereço da softV ou WhatsApp interno), usando o `EmailService` que já existe (`api/src/notification/email.service.ts`). (b) Na tela "Cadastro recebido" e no aviso do login, mostrar prazo e o WhatsApp de vendas (wa.me/5531973104849). **Pendência do dono:** prazo de liberação e e-mail de suporte. | P–M |
| 2 | **Privacidade e termos inexistentes** (LGPD: o sistema coleta CPF/CNPJ, telefone e dados de clientes finais). | Criar `/privacidade` e `/termos`, linkar no rodapé da landing, no cadastro ("ao criar conta você aceita…") e no rodapé do `/agendar`. **Pendência do dono:** o texto legal (não inventei; controlador = softV, CNPJ 57.411.441/0001-01; cada empresa é controladora dos dados dos próprios clientes). | M (código P, texto com o dono/jurídico) |
| 3 | **Slug inexistente no `/agendar` responde HTTP 200** e a tela não tem ação. | No `page.tsx`, chamar `notFound()` quando a API responder 404 (distinguindo de API fora do ar) e pôr na tela um texto do tipo "peça o link novo para a empresa". | P |
| 4 | **Nenhum contato da softV visível** (`SUPPORT_EMAIL` vazio). | Preencher `SUPPORT_EMAIL` e/ou pôr o WhatsApp de vendas no rodapé da landing. **Pendência do dono:** e-mail de suporte. | P |
| 5 | **Sem analytics**: não dá para medir a conversão da landing para o cadastro, nem do link `/agendar` para o agendamento. | Instalar um analytics sem cookies (ex.: Plausible/Umami self-hosted; dispensa banner) com eventos "cadastro enviado" e "agendamento criado". **Pendência do dono:** qual ferramenta. Se for GA4 ou Meta Pixel, vai precisar de banner de cookies e de atualizar a política. | M |
| 6 | Alvos de toque < 44 px (header da landing com 36 px; links de texto "Entrar"/"Criar conta" com 17–20 px). | `min-h-11` nos botões `size="sm"` do header e `py-3`/`inline-flex min-h-11` nos links do rodapé, do login e do cadastro. Muda o visual (não é trivial), então precisa do seu OK. | P |
| 7 | CPF/CNPJ sem validação. | Validar dígito verificador no DTO da API e no client, com mensagem em pt-BR. | P |
| 8 | Foco não vai para o primeiro campo com erro (agendamento e cadastro). | `focus()` no primeiro campo inválido depois do submit. | P |
| 9 | `favicon.ico` / `apple-touch-icon` ausentes. | Adicionar `app/apple-icon.png` (180 px) e `favicon.ico` gerados a partir do `icon.svg`. | P |
| 10 | Erro de hidratação no painel (só no dev). | Fazer o `AuthGuard` renderizar o mesmo no servidor e no cliente. | P |

## Observações

- Tudo o que está marcado como "Branch" só vale em produção depois do deploy desta branch. Em produção, hoje, os itens 1, 4 e 5 estão ❌.
- Dados de teste criados **só no banco local** `scheduler_agendar`: o agendamento "Cliente Teste Auditoria" (24/12 11:00, com sinal informado) e a conta pendente `auditoria@exemplo.test` / "Clinica Auditoria Teste". Um novo `npm run seed:demo` recria a Barbearia Exemplo; a conta pendente continua lá até ser apagada à mão.
- Não testei: envio real de WhatsApp/e-mail (lembretes desligados localmente), a jornada completa do dono a partir de uma conta nova liberada (a liberação depende do backoffice), leitores de tela, e o preview real no WhatsApp (só conferi as tags e as imagens).
