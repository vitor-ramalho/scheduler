# 🚀 Guia Rápido de Deploy - Scheduler

## ⚡ Deploy em 15 Minutos (Local/Testing)

### 1. Preparar Ambiente Local

```bash
# 1. Copiar variáveis de ambiente
cp .env.production.example .env

# 2. Editar .env com suas credenciais
nano .env

# 3. Gerar JWT_SECRET
openssl rand -base64 64

# 4. Build e start
./scripts/deploy.sh production
```

---

## 🌐 Deploy em VPS

Ver **[docs/deploy/VPS.md](docs/deploy/VPS.md)**: VPS Hostinger com o stock-control; HTTPS pelo Caddy do stock-control (rede `edge`), sem nginx.

---

## ✅ Verificação

```bash
# 1. Verificar containers
docker ps

# Deve mostrar 3 containers rodando:
# - scheduler-db-prod
# - scheduler-api-prod  
# - scheduler-client-prod

# 2. Verificar logs
docker compose -f docker-compose.prod.yml logs -f api
docker compose -f docker-compose.prod.yml logs -f client

# 3. Testar endpoints
curl http://localhost:3000/api/health
# Resposta: {"status":"ok"}

curl http://localhost:3001
# Resposta: HTML da aplicação

# 4. Testar via domínio
curl https://api.seudominio.com/api/health
curl https://seudominio.com

# 5. Verificar SSL
curl -I https://seudominio.com | grep "HTTP"
# Deve retornar: HTTP/2 200
```

---

## 🔄 Comandos Úteis

### Ver Logs
```bash
# Todos os serviços
docker compose -f docker-compose.prod.yml logs -f

# Apenas API
docker compose -f docker-compose.prod.yml logs -f api

# Apenas Client
docker compose -f docker-compose.prod.yml logs -f client

# Últimas 100 linhas
docker compose -f docker-compose.prod.yml logs --tail=100
```

### Restart Serviços
```bash
# Restart tudo
docker compose -f docker-compose.prod.yml restart

# Restart apenas API
docker compose -f docker-compose.prod.yml restart api

# Restart apenas Client
docker compose -f docker-compose.prod.yml restart client
```

### Backup
```bash
# Backup agora (gzip, guarda 14 dias em ./backups)
./scripts/backup.sh

# Backup diário automático às 03:15 (crontab -e do usuário de deploy)
15 3 * * * cd /caminho/do/scheduler && ./scripts/backup.sh >> backups/backup.log 2>&1

# Restaurar
gunzip -c backups/backup_AAAAMMDD_HHMMSS.sql.gz | docker compose -f docker-compose.prod.yml exec -T postgres psql -U "$POSTGRES_USER" "$POSTGRES_DB"
```
Os backups ficam no mesmo disco do banco: copie também para fora da VPS (ex.: rclone para um storage).

### HTTPS / domínios
Feitos pelo Caddy do stock-control (`SCHEDULER_DOMAIN` / `SCHEDULER_API_DOMAIN` em `stock-control/deploy/.env`). API e front escutam só em 127.0.0.1 (3000/3001); o Postgres não publica porta.

### Atualizar Aplicação
```bash
# Pull latest code
git pull origin main

# Redeploy
./scripts/deploy.sh production
```

### Parar Aplicação
```bash
docker compose -f docker-compose.prod.yml down
```

### Limpar Tudo (⚠️ Cuidado!)
```bash
# Para e remove containers + volumes (deleta banco!)
docker compose -f docker-compose.prod.yml down -v

# Remove imagens antigas
docker image prune -a
```

---

## 🐛 Troubleshooting

### Problema: API não inicia
```bash
# Ver logs detalhados
docker compose -f docker-compose.prod.yml logs api

# Verificar variáveis de ambiente
docker compose -f docker-compose.prod.yml exec api env | grep DB

# Restart
docker compose -f docker-compose.prod.yml restart api
```

### Problema: Migrations falham
```bash
# Ver status das migrations
docker compose -f docker-compose.prod.yml exec api npm run migration:show

# Rodar migrations manualmente
docker compose -f docker-compose.prod.yml exec api npm run migration:run

# Reverter última migration
docker compose -f docker-compose.prod.yml exec api npm run migration:revert
```

### Problema: Email não envia
```bash
# Verificar variáveis
docker compose -f docker-compose.prod.yml exec api env | grep MAIL

# Testar conexão SMTP
docker compose -f docker-compose.prod.yml exec api npm run test:email

# Ver logs de email
docker compose -f docker-compose.prod.yml logs api | grep Email
```

### Problema: Porta já em uso
```bash
# Ver o que está usando a porta
sudo lsof -i :3000
sudo lsof -i :3001

# Matar processo
sudo kill -9 <PID>
```

### Problema: Sem espaço em disco
```bash
# Ver uso de disco
df -h

# Limpar logs antigos do Docker
docker system prune -a

```

---

## 📊 Monitoramento

### Verificar Recursos
```bash
# CPU e Memória dos containers
docker stats

# Espaço em disco
df -h

# Logs do proxy (Caddy, no stock-control)
docker compose -f /opt/stock-control/deploy/docker-compose.prod.yml logs -f caddy
```

### Health Checks
```bash
# API Health
curl http://localhost:3000/api/health

# Client Health  
curl http://localhost:3001

# Database Health
docker compose -f docker-compose.prod.yml exec postgres pg_isready -U scheduler_prod
```

---

## 🔐 Segurança

### Checklist Pós-Deploy:
- [ ] SSL configurado e funcionando
- [ ] Firewall habilitado (apenas portas 22, 80, 443)
- [ ] Senha forte do PostgreSQL
- [ ] JWT_SECRET gerado aleatoriamente
- [ ] Usuário não-root nos containers
- [ ] Backups automáticos configurados
- [ ] Rate limiting no Nginx ativo
- [ ] Headers de segurança configurados

---

## 📞 Suporte

Se encontrar problemas:
1. Verificar logs: `docker compose -f docker-compose.prod.yml logs`
2. Consultar DEPLOYMENT_PLAN.md para detalhes
3. Ver issues no GitHub

---

**Última atualização**: 19 de Novembro de 2025
