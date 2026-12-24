# PRD — Pendências da auditoria de lançamento

Origem: `docs/auditoria-lancamento.md` (pendências 1–5, 7 e 8). Aprovado pelo orquestrador em 2026-12-23.

## Problema
Primeiro contato de donos e clientes finais tem becos sem saída: link de agendamento inválido responde 200 sem ação,
"Cadastro recebido" sem contato, CPF/CNPJ "123" aceito, foco perdido no erro, alvos de toque < 48 px e nenhum link
para privacidade/termos.

## Critérios de aceite
1. `GET /agendar/<slug-inexistente>` responde **HTTP 404**, título não indexável, com texto "peça o link novo à empresa"
   e um botão para o início. API fora do ar continua mostrando "Não foi possível carregar" + "Tentar de novo" (não 404).
2. Cadastro: CNPJ/CPF com dígito verificador inválido é recusado no front (mensagem por campo) e na API (400).
   Aceita com ou sem máscara. Só no cadastro (`POST /api/auth/register`); a edição de organização não muda.
3. Envio com erro (cadastro, login, agendamento público) põe o foco no primeiro campo com erro.
4. Nas páginas públicas (landing, sign-in, sign-up, 404, `/agendar`), todo alvo de toque tem ≥ 48 px de altura em 390 px.
5. Rodapé da landing e tela "Cadastro recebido" mostram o WhatsApp de vendas (`https://wa.me/5531973104849`,
   +55 31 97310-4849). "Cadastro recebido" diz "assim que conferirmos seus dados", sem prazo.
6. Links para `https://softv.cloud/privacidade/` e `https://softv.cloud/termos/` no rodapé da landing, no cadastro e
   no `/agendar` (passo de dados). Sem texto legal novo.

## Fora de escopo (adiado)
Aviso de novo cadastro por e-mail; analytics; painel logado (alvos 32–40 px); validação de CPF/CNPJ na edição da organização.
