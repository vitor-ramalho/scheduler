# STATES — ui-publico (matriz de estados)

Fonte visual: `index.html` (mesma pasta). Copy em pt-BR; vira chaves i18n no build. Dados de exemplo no protótipo são fictícios.

## Fluxo real encontrado
- `/` landing: hoje usa seção de números inventados (30%, 1000+, 25+) e links `#pricing`/`#` — removidos no contrato. CTA vai a `/sign-up`/`/sign-in` (hoje apontava a `/dashboard`).
- `/sign-in`: e-mail + senha. `POST /auth/login`. Validação: e-mail válido, senha obrigatória. Sucesso → `setLogin()`.
- `/sign-up`: nome, sobrenome, e-mail, senha (mín. 8), nome da org, CNPJ/CPF, telefone da org, e-mail da org. `POST /auth/register`. Sucesso → `/dashboard`.
- Onboarding (`OnboardingPage`, não está ligada a nenhuma rota): passo 1 empresa (CNPJ com máscara/validação, nome, telefone, e-mail) → `PUT /organizations/:id`; passo 2 plano (vazio no código; `GET /plans`; a API não tem módulo de planos); passo 3 concluir. `CheckoutPage` (Stripe PaymentElement; cartão/boleto/pix; `POST /api/create-payment-intent`; return `/payment-success`) existe mas não é usado.
- `/organization-disabled`: mensagem + mailto `suporte@agendador.com` + sair.
- `/backoffice` (admin): `GET /backoffice/stats` (5 totais), `GET /backoffice/organizations`, `PATCH /backoffice/organizations/:id/enable|disable`. Hoje sem busca, sem confirmação, console.log, layout próprio.

## Matriz
| Página | Estado | Gatilho | Copy / comportamento |
|---|---|---|---|
| Landing | padrão | acesso | Hero "A agenda da sua clínica, simples de usar."; CTAs "Criar conta" / "Entrar"; 4 blocos; 3 passos; CTA final; rodapé |
| Landing | mobile 375 | largura | coluna única; CTAs largura total; menu: Começar + Entrar |
| Entrar | padrão | acesso | campos vazios, botão "Entrar" |
| Entrar | erro de campo | enviar inválido | "Informe um e-mail válido." / "Informe sua senha." junto ao campo |
| Entrar | senha errada | 401 | aviso topo: "E-mail ou senha incorretos." |
| Entrar | rede | sem resposta | aviso topo: "Não foi possível conectar. Verifique sua conexão e tente novamente." |
| Entrar | enviando | submit | campos desabilitados, botão "Entrando…" com spinner |
| Criar conta | padrão | acesso | grupos "Seus dados" e "Sua clínica" |
| Criar conta | validação | enviar inválido | erro por campo (8); senha: "A senha deve ter no mínimo 8 caracteres." |
| Criar conta | e-mail já usado | 409/erro do backend | aviso topo + erro no campo e-mail: "Este e-mail já está cadastrado. Entre na sua conta ou use outro e-mail." |
| Criar conta | rede | sem resposta | aviso topo, dados mantidos |
| Criar conta | enviando | submit | desabilitado, "Criando conta…" |
| Onboarding | passo 1 padrão/erros/salvando/erro ao salvar | Continuar | "Passo 1 de 3"; "CNPJ inválido.", "Campo obrigatório.", "Informe um e-mail válido."; "Salvando…"; "Não foi possível salvar os dados da empresa. Tente novamente." |
| Onboarding | passo 2 padrão/pagando/recusado/falha ao iniciar | Continuar / Pagar | "Passo 2 de 3"; Voltar mantém os dados; "Processando…"; "Seu cartão foi recusado. Tente outro cartão ou outra forma de pagamento."; "Não foi possível iniciar o pagamento. Tente novamente." |
| Onboarding | passo 3 sucesso | pagamento ok | "Tudo pronto!" + "Ir para a agenda" |
| Org. desativada | padrão | acesso com org desabilitada | "Organização desativada"; "Falar com o suporte" (mailto); "Sair da conta" |
| Backoffice | lista | acesso admin | 5 totais, busca, tabela (desktop) / cartões (mobile) |
| Backoffice | carregando | fetch | skeletons (totais + linhas) |
| Backoffice | busca sem resultado | filtro sem match | "Nenhuma organização encontrada" |
| Backoffice | vazio | lista = [] | "Ainda não há organizações" |
| Backoffice | erro | falha no fetch | "Não foi possível carregar as organizações" + "Tentar novamente" |
| Backoffice | confirmar | clicar Desabilitar | "Desabilitar {nome}?" Cancelar / "Desabilitar organização" (destrutivo). Habilitar não exige confirmação (reversível, sem perda de acesso) |
| Backoffice | erro ao alterar | PATCH falha | aviso topo "Não foi possível desabilitar a organização. Tente novamente." |

Mobile (375): backoffice sem sidebar fixa — botão de menu abre drawer (igual à área logada); tabela vira cartões. Nenhum frame tem rolagem horizontal (medido: scrollWidth ≤ 375 em todos os frames `.m`).

## Questões em aberto (não inventei)
1. **Canal de contato/suporte**: só existe `suporte@agendador.com` no código. Confirmar que é real (landing, rodapé, org. desativada).
2. **Planos/preço**: a API não tem planos e o passo 2 não tem lista. Sem seção de preços na landing. Quais planos mostrar no onboarding (ou pular o passo)?
3. **Onboarding não tem rota** e o cadastro já coleta os dados da org e vai direto a `/dashboard`. Onde entra o onboarding (após cadastro? obrigatório?). O passo 1 repete campos do cadastro.
4. **Pagamento**: `/api/create-payment-intent` e `/payment-success` não existem no client. Contrato assume 3 passos com pagamento no passo 2; confirmar ou separar em 4 passos.
5. **Confirmação por e-mail** na landing: confirmar que o e-mail ao cliente está ativo em produção.
6. **Busca do backoffice**: filtro no cliente (API sem busca); ok para o volume atual?
7. **Mensagem "e-mail já usado"** depende do texto/código que o backend devolve; precisa de código estável (hoje é string traduzida por `translateError`).
8. Print da landing: usei `client/e2e/gallery/desktop/calendar-week.png`; no build, recapturar com dados de exemplo definitivos (mobile usa a mesma imagem; há `mobile/calendar-week.png` se preferir).
