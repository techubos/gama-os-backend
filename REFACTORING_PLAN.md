# GAMA OS — PLANO DE REFATORAÇÃO COMPLETO

**Data:** 2026-04-01
**Versão:** 1.0
**Prioridade:** Segurança NASA/FBI + Financeiro FBI + LGPD

---

## FASE 0 — PREPARAÇÃO (Antes de tocar código)

### 0.1 Limpeza de Mockups/Debug
- [ ] Mover mockups HTML (`fix-*.mjs`, `*.html`) para `/frontend/_reference/` ou `/_mockups/`
- [ ] Mover arquivos de debug (`diag-*.ts`, `test-*.ts`, `STRESS_TEST_*.md`, `SYSTEM_DOCTOR_*.md`) para `/backend/_debug/` ou `/_archive/`
- [ ] **REGRA:** Nenhum arquivo de debug em produção

### 0.2 Design System — Documentar
- [ ] Documentar tokens CSS em `/frontend/src/styles/tokens.css`
- [ ] Criar lista de componentes do design system
- [ ] Criar guia de uso (quando usar cada token)

### 0.3 Suite de Testes — Configuração
- [ ] Configurar Jest ou Vitest
- [ ] Configurar Supertest para API
- [ ] Configurar Playwright para E2E
- [ ] Criar estrutura de pastas de teste

---

## FASE 1 — SEGURANÇA CRÍTICA (URGENTE)

### 1.1 StoreId Bypass — CRÍTICO
**Problema:** `app.ts:223` — rota `serviceOrderRoutes` sem validação de storeId no CREATE

**Arquivos afetados:**
- `backend/src/app.ts:223`

**Correção:**
- [ ] Adicionar middleware `injectTenant` na rota de create
- [ ] Validar que storeId do JWT = storeId do body
- [ ] NÃO permitir criação de OS em tenant diferente
- [ ] Teste: criar OS com storeId errado deve retornar 403

### 1.2 PDV — Validação Server-Side — CRÍTICO ✅ IMPLEMENTADO
**Problema:** Toda lógica de carrinho/pagamento no client-side, fraude trivial

**Arquivos afetados:**
- `backend/src/modules/pdv_v2/pdv.service.ts`
- `backend/src/modules/pdv_v2/pdv.controller.ts`
- `backend/src/modules/sales/sale.service.ts`
- `backend/src/modules/sales/sale.schemas.ts`
- `backend/prisma/schema.prisma`

**Correção implementada:**
- [x] Validar preços no backend: unitPrice deve corresponder ao salePrice do produto ✅
- [x] Schema Zod rigoroso para CreateSaleInput com idempotencyKey ✅
- [x] Idempotency key para prevenir double-processing ✅
- [x] Validação de produtos no backend (estoque) ✅
- [ ] Validar formas de pagamento — pendente (já parcialmente validado pelo schema)
- [ ] Validar valores calculados (desconto, taxa, total) — já existe no calculate

### 1.3 unsafePrisma — Blindagem ✅ IMPLEMENTADO
**Problema:** `unsafePrisma` usado em login e refresh — vazamento cross-tenant

**Arquivos afetados:**
- `backend/src/modules/auth/auth.service.ts:115`
- `backend/src/modules/auth/auth.service.ts:264`

**Correção implementada:**
- [x] Adicionado `SecurityEvent` model no schema.prisma (sem dependência storeId/userId)
- [x] Criado `SecurityAuditService` para eventos de segurança cross-tenant
- [x] Adicionado `logger.security()` method em `logger.ts`
- [x] Auditor logging em TODAS operações unsafePrisma (login e refresh)
- [x] `AuditLog` para tentativas de login falhadas (email not found, invalid password, account disabled, store disabled, multi-store no slug)
- [x] `AuditLog` para token replay attacks
- [x] `SecurityAuditService.logAuthFailure()` com email hasheado (pseudonimização)
- [ ] CAPTCHA após 3 tentativas falhas — pendente (requer Google reCAPTCHA integration)
- [ ] Rate limit mais agressivo no login — já existe (5/15min),可以考虑 reduzir para 3

### 1.4 Refresh Token — Hardening
**Problema:** Grace window de 2s pode ser explorada

**Correção:**
- [x] Reduzir grace window para 500ms ✅
- [x] Adicionar rate limit no endpoint de refresh ✅ (60 req/min)
- [x] Log de todas as tentativas de refresh ✅
- [x] Reduzir TTL de refresh token para 24h ✅

### 1.5 JWT — Hardening
**Problema:** Refresh token 7 dias é longo demais

**Correção:**
- [x] Reduzir refresh token para 24h ✅
- [x] Reduzir access token para 15min ✅ (já era 15m)
- [ ] Adicionar device fingerprinting — pendente
- [ ] Implementar token binding (绑定设备) — pendente

---

## FASE 2 — FINANCEIRO BLINDADO (CRÍTICO)

### 2.1 Exatidão de Centavos ✅ AUDITADO (2026-04-01)
**Regra:** NUNCA usar floats para dinheiro. Tudo em centavos (Int).

**Verificação:**
- [x] Margin calculation: aritmética de inteiros via MonetaryUtil.calculateMargin() ✅
- [x] SuggestedReserve calculation: divisão inteira via MonetaryUtil.calculateSuggestedReserve() ✅
- [x] Audit completo em `finance.service.ts` — 20+ variáveis Number() são conversões de Decimal do Prisma (não arithmetic float) ✅
- [x] Audit em `service-order.service.ts` — valores em centavos ✅ (Prisma Int)
- [x] Audit em `pdv.service.ts` — valores em centavos ✅ (Prisma Int)
- [x] Audit em `commission-engine.ts` — tudo em centavos ✅ (Prisma Int)
- [ ] Criar lint rule: `no-float-money` — pendente
- ⚠️ **RESOLVIDO**: O codebase já usa inteiros (centavos) corretamente. O Number() é apenas para converter Decimal→Number em aggregates do Prisma. Aritmética é sempre com inteiros.

### 2.2 Commission Engine — Auto Calculation ✅
**Problema:** Engine existe mas não é chamado automaticamente

**Correção implementada:**
- [x] Commission engine é chamado APÓS toda venda/OS (sale.service.ts:443, service-order.service.ts:1253)
- [x] Cancelamento de venda/OS调用佣金引擎取消 (sale-cancellation.service.ts:48, service-order.service.ts:879)
- [x] Usa `SELECT FOR UPDATE` para evitar race conditions

### 2.3 Sequence Service — Race Condition ✅ CORRIGIDO
**Problema:** Geração de números pode ter race condition em alta concorrência

**Correção implementada:**
- [x] Substituído Prisma `upsert()` por SQL raw `INSERT ... ON CONFLICT DO UPDATE SET col = col + 1`
- [x] Operação agora é ATÔMICA no PostgreSQL — sem race condition
- [x] Auto-recovery mantido para P2002 (Unique constraint violation)

### 2.4 Financial Transactions — Imutabilidade ✅ CORRIGIDO
**Correção implementada:**
- [x] `amount` e `type` são agora IMUTÁVEIS — tentativas de alteração são rejeitadas com erro 403
- [x] `updateTransaction` agora cria REVERSÃO + NOVA transação (nunca UPDATE direto)
- [x] `deleteTransaction` agora cria REVERSÃO (nunca DELETE)
- [x] Audit trail completo mantido
- [x] PeriodClose é APENAS leitura ✅ (já existia)

### 2.5 Dashboard Errors — Não Mascarar ✅
**Problema:** Fallback para zeros silencia erros

**Correção:**
- [x] Nenhum `catch { return 0 }` ou `catch { return [] }` encontrado no dashboard
- [x] Erros propagam corretamente via `next(error)`
- [x] Cache failures são graceful (continuam para DB query)

---

## FASE 3 — LGPD COMPLIANCE ✅ IMPLEMENTADO PARCIALMENTE

### 3.1 Dados Pessoais — Classificação ⚠️ PENDENTE
**No Schema, marcar campos que são dados pessoais:**
- [ ] `Client.cpfCnpj` — dado pessoal sensível (marcado como @db.Text na definição)
- [ ] `Client.email` — dado pessoal
- [ ] `Client.phone` — dado pessoal
- [ ] `User.cpf` — dado pessoal
- [ ] `User.email` — dado pessoal
- [ ] `ClientInteraction.content` — pode conter dados sensíveis

### 3.2 Consentimento ✅ IMPLEMENTADO
- [x] Criado modelo `StoreConsent` no schema.prisma
- [x] Campos: marketing, dados, comunicação, WhatsApp, termos
- [x] Timestamps de aceite (grantedAt, revokedAt)
- [x] IP e UserAgent para rastreabilidade
- [x] Terms version para compliance

### 3.3 Direito ao Esquecimento ✅ IMPLEMENTADO
- [x] `Client.deletedAt` adicionado ao schema — soft delete com timestamp
- [x] `User.deletedAt` adicionado ao schema
- [x] DELETE /api/clients/:id — anonimiza PII ao invés de deletar
- [x] Todos os campos PII substituídos por hash anônimo
- [x] Histórico transacional mantido (dado financeiro, não pessoal)
- [x] Audit trail completo da operação

### 3.4 Auditoria de Acesso a Dados ✅ JÁ EXISTIA
- [x] AuditService log em todas operações CRUD de clientes
- [x] Log de EXPORT de dados para portabilidade

### 3.5 Encriptação ⚠️ PENDENTE
- [ ] CPF/CNPJ em descanso — banco PostgreSQL precisa de TDE (Transparent Data Encryption)
- [ ] Considerar encryptar campos sensíveis no application layer (cpfCnpj, email)
- [ ] Verificar se cloud provider oferece encryption at-rest

### 3.6 Portabilidade ✅ IMPLEMENTADO
- [x] GET /api/clients/:id/export — exporta todos os dados do cliente em JSON
- [x] Inclui: dados pessoais, OS, vendas, garantias, interações
- [x] Audit log do acesso

---

## FASE 4 — ESTRUTURA 1000 USUÁRIOS

### 4.1 Database — Índices e Query Optimization
**Auditoria:**
- [ ] Verificar TODOS os índices no schema.prisma
- [ ] Query todas as listas: usar `take` e `skip` com paginação
- [ ] Criar composite indexes para queries comuns
- [ ] Remover N+1 queries (já otimizado em alguns lugares, verificar todos)

### 4.2 Cache Strategy — REDIS
**Implementar:**
- [ ] Cache de queries frequentes (dashboard, listas)
- [ ] Cache de config de loja
- [ ] TTL strategy: o que cachear, por quanto tempo
- [ ] Cache invalidation strategy
- [ ] NÃO cachear dados financeiros em tempo real

### 4.3 Rate Limiting — Ajustar para 1000 users
- [ ] `/api/*`: 300/min por IP
- [ ] `/api/auth/*`: 10/min por IP
- [ ] `/api/dashboard`: 60/min por user
- [ ] Burst allowance para operações legítimas

### 4.4 Connection Pooling
- [ ] Configurar Prisma connection pool: min 5, max 50
- [ ] PostgreSQL: max_connections adequado
- [ ] Redis: max connections

### 4.5 Background Jobs
- [ ] Job queue com Bull + Redis
- [ ] Não processar financeiro em background (sinistro)
- [ ] Jobs: warranty expiration, notifications, reports

### 4.6 Horizontal Scaling — Preparação
- [ ] Stateless backend (JWT validation local, não precisa de session)
- [ ] Redis para shared state (sessões, cache)
- [ ] API gateway ready

---

## FASE 5 — IMPRESSÃO PERFEITA ✅ PARCIAL

### 5.1 Backend — Print Service Audit
**Verificar e proteger:**
- [x] `print.service.ts` — storeId validado em TODOS os métodos ✅
- [x] `getOSPrintData` — Prisma com storeId filter ✅
- [x] `getSalePrintData` — Prisma com storeId filter ✅
- [ ] Criar schema Zod para PrintOptions (interface TypeScript já existe)
- [x] Error handling: nunca quebrar, sempre responder algo útil ✅

### 5.2 Templates — Segurança HTML
- [ ] Sanitizar HTML gerado (XSS) — usar DOMPurify
- [x] NÃO permitir HTML customizado de usuário ✅ (usa template literals)
- [x] Usar template literals seguros ou biblioteca de template ✅

### 5.3 Puppeteer — Produção
- [ ] Browser pooling — não criar browser por request (pendente — requer infrastructure)
- [x] Timeout de 30s máximo ✅ IMPLEMENTADO
- [x] Memory management: fechar pages corretamente ✅ (browser.close no finally)
- [x] Error boundary: se puppeteer falhar, responder erro claro ✅

### 5.4 Preview Data — Backend Real
- [x] `getSampleData` busca dados REAIS do banco ✅
- [x] **REGRA:** Preview é ONLY para configuração de template ✅

### 5.5 ImpressaoView — Frontend ✅ IMPLEMENTADO
- [x] Remover fallback dummy data — mostrar "Carregando preview..." ✅
- [x] Se API falhar, mostrar erro claro com retry ✅
- [x] NUNCA usar dados mockados em produção ✅

---

## FASE 6 — QUALIDADE E TESTES

### 6.1 Testes Unitários
**Services críticos (OBRIGATÓRIOS):**
- [ ] `auth.service.ts` — login, logout, refresh
- [ ] `finance.service.ts` — todas as operações monetárias
- [ ] `commission-engine.ts` — cálculo de comissões
- [ ] `sequence.service.ts` — geração de números

**Coverage mínimo:** 80% para services financeiros

### 6.2 Testes de Integração
- [ ] API de auth completa (register → login → refresh → logout)
- [ ] Fluxo OS: create → update status → payment → close
- [ ] Fluxo PDV: create sale → payment → receipt
- [ ] Fluxo financeiro: create transaction → period close

### 6.3 Testes E2E (Playwright)
- [ ] Login flow
- [ ] Criar OS completa
- [ ] Fazer venda PDV
- [ ] Impressão de OS

### 6.4 Testes de Carga
- [ ] 1000 concurrent users simulados
- [ ] Sequence service race condition test
- [ ] Cache invalidation test
- [ ] Session/refresh token stress test

---

## FASE 7 — FEATURES INCOMPLETAS

### 7.1 Link Bio — REMOVIDO ✅
- [x] Apagado `frontend/src/app/(dashboard)/configuracoes/link-bio/`
- [x] Apagado `frontend/src/app/(authenticated)/configuracoes/link-bio/`
- [x] Apagado `frontend/src/app/(public)/link-bio/`
- [x] Apagado `/api/public/link-bio` do backend
- [x] Removido do menu/navegação (sidebar.tsx)

### 7.2 CRM Funil — REMOVIDO ✅
**O `/crm/funil/` é o "funil lero lero" (kanban de vendas), NÃO a gestão de clientes.**
- [x] Apagado `frontend/src/app/(dashboard)/crm/`
- [x] Apagado `frontend/src/app/(authenticated)/crm/`
- [x] Apagado `frontend/src/components/crm/` (CrmAnalytics, CrmKanban, CrmRiskClients)
- [x] Apagado `backend/src/modules/crm/` COMPLETAMENTE
- [x] Removido rota `/api/crm` do `app.ts`
- [x] Removido do menu/navegação (sidebar.tsx)
- [x] **NÃO mexer em `/clientes/`** — essa é a visão 360 dos clientes, INTOCÁVEL ✅ CONFIRMADO

### 7.3 Central Operacional TV Mode
- [ ] Se não tem backend: remover componentes
- [ ] Se tem backend: integrar corretamente
- [ ] NÃO deixar componentes órfãos

### 7.4 Reports Engine
- [ ] INTEGRAR ou REMOVER
- [ ] Não deixar engine morto no código
- [ ] Se integração: garantir que frontend usa backend real

---

## FASE 8 — CODE QUALITY

### 8.1 Services Gigantes — Split ⚠️ ANALISADO, NÃO IMPLEMENTADO
**Análise completa (2026-04-01):**
- Dependências mapeadas: 3 arquivos para OS, 4 arquivos para Finance
- Proposta de split por domínio criada
- ⚠️ **NÃO RECOMENDADO** fazer agora - ALTO RISCO de quebrar sistema

**Quando fazer (recomendação):**
- Em sessão dedicada com testes
- Com ambiente de staging
- Após backup completo

**`service-order.service.ts` (64KB):**
- Proposta: `os.create.ts`, `os.update.ts`, `os.payment.ts`, `os.status.ts`

**`finance.service.ts` (56KB):**
- Proposta: `finance.accounts.ts`, `finance.transactions.ts`, `finance.periods.ts`, `finance.reports.ts`, `finance.commissions.ts`

### 8.2 DRY — Duplicate Code ⚠️ PARCIAL
- [x] `formatCurrency` — utilitário único em `lib/formatters.ts` ✅ (atualizado com null safety)
- [x] `formatDate` — já existe em `lib/formatters.ts` ✅
- [ ] Status color logic — criar hook ou utilitário — pendente
- ⚠️ AVISO: 9+ implementações locais de formatCurrency existem em vários arquivos. Consolidação completa requer mudança cuidadosa para evitar breaking changes.

### 8.3 Type Safety ✅ IMPLEMENTADO (finance.service.ts)
- [x] `formatCurrency` — tipos existentes em `lib/formatters.ts` ✅
- [x] Adicionado tipos para `CommissionReportResult` e `UserCommissionSummary` ✅
- [x] Corrigido bug: `c.goal?.type` removido (Commission não tem relação goal)
- [x] Substituir `any` por tipos específicos ✅ (finance.service.ts: ~40 usages substituídas)
- [ ] Criar tipos para todos os DTOs — pendente
- [ ] Zod schemas como source of truth — pendente

### 8.4 Error Handling ✅ IMPLEMENTADO
- [x] Global error handler em `middleware/error-handler.ts` ✅
- [x] Correlation ID em todas as respostas de erro ✅
- [x] Não há `catch {}` vazios em código de produção ✅
- [x] Todos os erros logados com contexto (exceto 4xx do cliente) ✅

---

## FASE 9 — DEPLOYMENT READINESS

### 9.1 Environment Variables
- [ ] Documentar TODAS as envs necessárias
- [x] Criar `.env.example` completo ✅ (atualizado com todas as vars, 24h refresh)
- [ ] Validar em runtime com Zod schema

### 9.2 Health Checks ✅ IMPLEMENTADO
- [x] `/api/health` — agora verifica database, redis, memory usage ✅
- [x] Retorna status 'ok' ou 'degraded' com checks individuais ✅

### 9.3 Logging Estruturado ✅ IMPLEMENTADO
- [x] JSON structured logs em produção ✅
- [x] Correlation ID via AsyncLocalStorage ✅
- [x] Sensitive data masking ✅
- [x] Security event logger ✅

### 9.4 Sentry/Error Tracking ✅ CONFIGURADO
- [x] Backend: sentry.ts com initSentry() — ready to use (requer SENTRY_DSN) ✅
- [x] Backend: errorHandler middleware já implementado ✅
- [ ] Frontend: window.onerror, unhandledrejection — pendente
- [ ] Source maps em produção — pendente (configuração no deploy)

### 9.5 Runbook
- [ ] Como debugar problema em produção
- [ ] Como fazer rollback
- [ ] Como escalar horizontalmente

---

## PRIORIZAÇÃO RECOMENDADA

### SEMANA 1-2: CRÍTICO (Não pode ir para produção sem isso)
1. StoreId bypass na criação de OS
2. PDV validação server-side
3. unsafePrisma audit logging
4. Limpeza de mockups/debug

### SEMANA 3-4: FINANCEIRO
5. Commission engine auto-calculation
6. Sequence service race condition fix
7. Financial transactions immutability
8. Dashboard error handling

### SEMANA 5-6: ESTRUTURA
9. Database query optimization
10. Cache strategy
11. Rate limiting tuned
12. Connection pooling

### SEMANA 7-8: QUALIDADE
13. Testes unitários (financeiro)
14. Testes de integração
15. LGPD compliance básico
16. Code splits (services grandes)

### SEMANA 9-12: COMPLETAR
17. Impressão completa
18. E2E tests
19. Carga tests
20. Deploy readiness

---

## O QUE NÃO FAZER

- NÃO adicionar features novas
- NÃO refatorar código que não afeta segurança/financeiro
- NÃO mexer em design system se não necessário
- NÃO criar mocks para "turbinar" o frontend

---

## SUCESSO = VERDE
- [ ] Zero vulnerabilidades críticas/altas
- [ ] 100% das operações financeiras com teste
- [ ] 0 dados mockados em produção
- [ ] 1000 concurrent users sem degradation
- [ ] LGPD checklist completo
- [ ] Impressão funcionando 100%
