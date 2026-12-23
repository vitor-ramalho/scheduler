# Deploy na VPS (Hostinger KVM 2): Scheduler + Stock control

Uma VPS (2 vCPU, 8 GB RAM, 100 GB NVMe) roda as duas aplicações. Um único **Caddy** (o do stock-control)
atende as portas 80/443 e emite os certificados HTTPS sozinho. Os dois stacks se falam pela rede Docker
externa `edge`.

```
Internet ──80/443──► Caddy (stock-control/deploy)
                      ├─ APP_DOMAIN            → arquivos estáticos do erp-frontend (out/)
                      ├─ API_DOMAIN            → api (stock-control)          ─┐ rede default do stock
                      ├─ SCHEDULER_DOMAIN      → scheduler-client-prod:3001   ─┤ rede "edge"
                      └─ SCHEDULER_API_DOMAIN  → scheduler-api-prod:3000      ─┘
Postgres dos dois: sem porta publicada. Scheduler api/client: só 127.0.0.1 (checagens locais).
```

Uso esperado de RAM: ~1–1,5 GB no total. O pico é o **build** do front Next (~1,5–2 GB): faça um deploy por vez.

## 1. DNS (antes de tudo)

Quatro registros **A** apontando para o IP da VPS:

| Registro | Variável | Arquivo |
|---|---|---|
| ex. `estoque.seudominio.com.br` | `APP_DOMAIN` | stock-control/deploy/.env |
| ex. `api.estoque.seudominio.com.br` | `API_DOMAIN` | stock-control/deploy/.env |
| ex. `agenda.seudominio.com.br` | `SCHEDULER_DOMAIN` | stock-control/deploy/.env |
| ex. `api.agenda.seudominio.com.br` | `SCHEDULER_API_DOMAIN` | stock-control/deploy/.env |

O Caddy só consegue o certificado depois que o DNS propagar (`dig +short agenda.seudominio.com.br`).

## 2. Preparar a VPS (uma vez, Ubuntu 24.04)

```bash
ssh root@IP
adduser deploy && usermod -aG sudo deploy
curl -fsSL https://get.docker.com | sh && usermod -aG docker deploy
timedatectl set-timezone America/Sao_Paulo

# swap de 2 GB: margem para os builds
fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab

# firewall: só SSH e web
ufw allow OpenSSH && ufw allow 80 && ufw allow 443 && ufw enable

apt install -y git rclone
mkdir -p /opt && chown deploy:deploy /opt
```

Atenção: portas publicadas pelo Docker passam por cima do ufw. Por isso nenhum compose publica Postgres e o
scheduler publica só em 127.0.0.1. Não mude isso.

Entre de novo como `deploy` (`ssh deploy@IP`) e crie a rede compartilhada:

```bash
docker network create edge
```

## 3. Scheduler

```bash
cd /opt && git clone <repo-scheduler> scheduler && cd scheduler
cp .env.production.example .env && nano .env
#   POSTGRES_PASSWORD, JWT_SECRET (openssl rand -base64 64)
#   API_URL=https://api.agenda.seudominio.com.br   (entra no build do front)
#   CLIENT_URL=https://agenda.seudominio.com.br     (links dos e-mails)
#   PUBLIC_APP_URL=https://agenda.seudominio.com.br (base do link público /agendar/{slug} e dos links de agendamento)
#   MAIL_*, BACKUP_REMOTE
./scripts/deploy.sh
```

O `deploy.sh` faz um backup, gera as imagens, sobe tudo e espera API e front ficarem saudáveis. As
migrations rodam quando a API sobe. **O `deploy.sh` faz `git pull origin main`:** o branch `fix/deploy`
precisa estar no `main` antes.

Agendamento online (link público + sinal Pix): a API roda com `trust proxy = 1` (um Caddy na frente) para o
rate limit ler o IP real do cliente. Se houver mais de um proxy na frente, ajuste em `api/src/main.ts`.
O rate limit é em memória (uma instância da API); com várias réplicas, ele precisa ir para o Redis/DB.

## 4. Stock control (sobe o Caddy)

O front é estático (`erp-frontend/out`), gerado com a URL da API embutida:

```bash
cd /opt && git clone <repo-stock-control> stock-control && cd stock-control
cp deploy/.env.example deploy/.env && nano deploy/.env   # inclui SCHEDULER_DOMAIN / SCHEDULER_API_DOMAIN
```

Para gerar o `out/`, há duas opções:
- **Localmente** (recomendado, poupa a VPS): `cd erp-frontend && NEXT_PUBLIC_API_URL=https://api.estoque... npm ci && npm run build`, depois `rsync -a out/ deploy@IP:/opt/stock-control/erp-frontend/out/`.
- **Na VPS**: instale o Node 22 e rode o mesmo comando lá.

```bash
docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env up -d --build
```

O superadmin é criado pelo CLI, conforme o `deploy/.env.example` do stock-control.

## 5. Conferir

```bash
curl -s https://api.agenda.seudominio.com.br/api/health    # {"status":"online","database":true}
curl -sI https://agenda.seudominio.com.br | head -1         # HTTP/2 200
curl -sI https://estoque.seudominio.com.br | head -1        # HTTP/2 200
docker ps --format '{{.Names}}\t{{.Status}}'                # tudo "healthy" / "Up"
docker stats --no-stream                                    # memória
```

## 5b. WhatsApp (Meta)

Opcional: sem as variáveis o WhatsApp fica inativo e o resto da API sobe normalmente.

Variáveis no `.env` do compose (o `docker-compose.prod.yml` já repassa):

- `META_APP_ID`, `META_APP_SECRET`: do app Meta da plataforma.
- `META_WEBHOOK_VERIFY_TOKEN`: texto aleatório qualquer, o mesmo que você cadastra na Meta.
- `WHATSAPP_TOKEN_KEY`: chave que criptografa o token de cada clínica (AES-256-GCM).
  Gerar uma vez com `openssl rand -base64 32` e **guardar**: perdê-la invalida os tokens salvos.
- `META_GRAPH_VERSION` (padrão `v21.0`).

No painel do app Meta (WhatsApp > Configuração > Webhook):

1. URL de callback: `https://<domínio>/api/whatsapp/webhook`, com o verify token acima.
2. Assinar o campo **`messages`**.

Conexão manual de uma clínica (até existir o Embedded Signup), como superadmin:

```bash
curl -X POST https://<domínio>/api/backoffice/organizations/<orgId>/whatsapp \
  -H "Authorization: Bearer <jwt-admin>" -H "Content-Type: application/json" \
  -d '{"phoneNumberId":"...","wabaId":"...","displayPhone":"+55 11 90000-0000","accessToken":"..."}'
```

Isso cria os templates `lembrete_consulta` e `confirmacao_agendamento` na conta da clínica; a
aprovação da Meta é assíncrona (`GET /api/whatsapp/connection` mostra o status). `DELETE` no mesmo
caminho desconecta.

O agendamento pelo WhatsApp (`settings.whatsappBooking`) vem **desligado por padrão** em cada clínica: a
clínica liga na configuração do WhatsApp, e sem isso o menu não oferece "Agendar consulta". Conectar o número não
liga o agendamento.

## 6. Backups (cron do usuário `deploy`, horários diferentes)

```cron
CRON_TZ=America/Sao_Paulo
0 3 * * *  /opt/stock-control/deploy/backup.sh >> /var/log/erp-backup.log 2>&1
30 3 * * * cd /opt/scheduler && ./scripts/backup.sh >> backups/backup.log 2>&1
```

Os dois mandam para fora da VPS via `rclone` quando `BACKUP_REMOTE` está preenchido. Configure o remote uma
vez com `rclone config` (Backblaze B2 ou Cloudflare R2). Sem isso, se o disco da VPS falhar, os backups se
perdem junto.

Restaurar o scheduler:
`gunzip -c backups/backup_X.sql.gz | docker compose -f docker-compose.prod.yml exec -T postgres psql -U "$POSTGRES_USER" "$POSTGRES_DB"`.
Para o stock-control, use `deploy/restore.sh`.

## 7. Atualizar

Automático: merge na `main` (scheduler) ou na `master` (stock-control) dispara `.github/workflows/ci-cd.yml`.
O GitHub Actions roda os testes, builda as imagens (e o `out/` do stock-control), publica no GHCR e a VPS só
faz `pull` + `up -d` (os dois deploys se serializam com `flock /tmp/vps-deploy.lock`). Precisa do secret
`VPS_SSH_KEY` em cada repo (chave cuja parte pública está em `~deploy/.ssh/authorized_keys`).
Rollback: re-rode o workflow de um commit antigo (as imagens têm tag por SHA).

Manual (fallback, builda na VPS):

- Scheduler: `cd /opt/scheduler && ./scripts/deploy.sh`.
- Stock control: gere o `out/` de novo se o front mudou, depois rode
  `docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env up -d --build`.
- Caddyfile mudou: `docker compose -f deploy/docker-compose.prod.yml exec caddy caddy reload --config /etc/caddy/Caddyfile`.
