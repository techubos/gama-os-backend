# AUDITORIA FORENSE MÁXIMA - 2026-04-02
**100% Código Real | Zero Memória | Duas Rodadas de Verificação**

---

## RESUMO EXECUTIVO

| Severidade | Quantidade |
|------------|------------|
| CRÍTICO | 3 |
| ALTO | 7 |
| MÉDIO | 10 |
| BAIXO | 12 |

**Nota:** Bugs marcados como "ARCHITECTURAL" são limitações de design, não bugs de código.

---

## BUGS JÁ CORRIGIDOS NESTA SESSÃO

### 1. RBAC Tests - Lógica de Validação de Permissões (BUG DO TESTE)
- **Arquivo:** `src/tests/rbac.forensic.test.ts`, `src/tests/rbac.http.test.ts`
- **Problema:** O algoritmo de validação de permissões nos testes usava `split(':')` que não funcionava para `financial:cash_register:read` (3 partes)
- **Exemplo:** CASHIER tem `financial:cash_register:*` mas o teste esperava 403 para `/api/cash-registers` - o teste estava errado, o código estava certo
- **Status:** ✅ CORRIGIDO

### 2. Period Validation Retornava 500 (BUG REAL)
- **Arquivo:** `src/modules/finances/period.service.ts:58`
- **Problema:** Dynamic import `await import('...')` para AppError criava instância de classe diferente do import estático no error-handler, fazendo `instanceof AppError` falhar
- **Sintoma:** `FINANCIAL_PERIOD_CLOSED` retornava `500 INTERNAL_ERROR` em vez de `403 FINANCIAL_PERIOD_CLOSED`
- **Teste real:** Criei período financeiro FECHADO para 3/2026, OS criada em março, tentei marcar DELIVERED → antes: 500, depois: 403
- **Status:** ✅ CORRIGIDO

---

## BUGS CRÍTICOS (REQUEREM AÇÃO)

### CRÍTICO-1: Race Condition em Stock Deduction
- **Arquivo:** `src/modules/products/product.service.ts:382-436`
- **Método:** `deductStockFromOs`
- **Problema:** Check de idempotência (linhas 382-393) está FORA da transação. duas chamadas simultâneas com mesmo `osId + productId` podem PASSAR no check ANTES que qualquer uma entre na transação
- **Impacto:** Stock pode ser deduzido DUAS VEZES para mesmo item de OS
- **Verificado:** ✅ Confirmado no código

### CRÍTICO-2: Auth Bypass via `req.user` Truthiness
- **Arquivo:** `src/middleware/auth.ts:14-16`
- **Problema:**
```typescript
if ((req as AuthenticatedRequest).user) {
    return next();
}
```
Se `req.user` for qualquer valor truthy (mesmo `{fake: true}`), TODA autenticação é pulada
- **Impacto:** Se qualquer middleware anterior definir `req.user`, autenticação é bypassada
- **Verificado:** ✅ Confirmado no código

### CRÍTICO-3: Logout Decodifica Token Sem Verificação de Assinatura
- **Arquivo:** `src/modules/auth/auth.controller.ts:198-204`
- **Problema:**
```typescript
} catch {
    // Token expirado/inválido — decodifica sem verificar
    const decoded = jwt.default.decode(accessToken) as any;
```
Se token expirado/inválido, cai no catch e decodifica SEM verificar assinatura
- **Impacto:** Atacante pode criar token fake com `{sub: "...", jti: "...", storeId: "..."}` e fazer logout de outros usuários
- **Verificado:** ✅ Confirmado no código

---

## BUGS DE ALTA SEVERIDADE

### ALTO-1: SameSite Cookie Indefinido
- **Arquivo:** `src/modules/auth/auth.controller.ts:10-14`
- **Problema:** `getCookieSameSite()` retorna `undefined`, removendo SameSite completamente
- **Comentário no código:** "Remover SameSite completamente para ver se resolve o problema" - isso é workaround deixado em produção
- **Verificado:** ✅ Confirmado

### ALTO-2: Lookup Cross-Tenant com unsafePrisma
- **Arquivo:** `src/modules/auth/auth.service.ts:116-119`
- **Problema:**
```typescript
const users = await unsafePrisma.user.findMany({
    where: { email: normalizedEmail },
    include: { store: true },
});
```
Busca por email varre TODOS os usuários de TODAS as stores
- **Verificado:** ✅ Confirmado (reconhecido como design trade-off)

### ALTO-3: Grace Window de 500ms Permite Replay de Refresh Token
- **Arquivo:** `src/modules/auth/auth.service.ts:263-286`
- **Problema:** Se refresh token roubado é usado dentro de 500ms do uso legítimo, atacante recebe tokens válidos
- **Verificado:** ✅ Confirmado

### ALTO-4: Pagamento Criado Antes da Verificação de Overpayment
- **Arquivo:** `src/modules/service-orders/service-order.service.ts:689-723`
- **Problema:** Pagamento é criado (linha 689) ANTES de verificar se é overpayment (linha 715). Se overpayment, apenas anota e joga erro, mas registro fica
- **Verificado:** ✅ Confirmado

### ALTO-5: Store Lookup Bypass por ID
- **Arquivo:** `src/database/guards/tenant.guard.ts:43-45`
- **Problema:**
```typescript
const isStoreLookupById = model === 'Store' && (
    operation === 'findUnique' || operation === 'findFirst'
) && args?.where?.id;
```
Qualquer lookup de Store por ID não requer storeId
- **Verificado:** ✅ Confirmado

### ALTO-6: PortalToken Bypass em Client
- **Arquivo:** `src/database/guards/tenant.guard.ts:37-39`
- **Problema:** Qualquer query de Client com `portalToken` não requer storeId
- **Verificado:** ✅ Confirmado

### ALTO-7: Missing StoreId em `calculatePayment`
- **Arquivo:** `src/modules/service-orders/service-order.controller.ts:143-149`
- **Problema:** `storeId` não é extraído nem passado ao service
- **Verificado:** ✅ Confirmado

---

## BUGS DE MÉDIA SEVERIDADE

### MÉDIO-1: Prisma.fields.minStock É Descriptor, Não Valor
- **Arquivo:** `src/modules/products/product.service.ts:35`
- **Problema:**
```typescript
conditions.push({ stock: { lte: prisma.product.fields.minStock } });
```
`prisma.product.fields.minStock` é um descriptor de campo, NÃO o valor. Filtro `low_stock` não funciona
- **Verificado:** ✅ Confirmado

### MÉDIO-2: IsolationLevel no Prisma.$transaction Ignorado
- **Arquivo:** `src/modules/cash-registers/cash-register.service.ts:286,393`
- **Problema:** Prisma `$transaction` não aceita `isolationLevel` como parâmetro - é ignorado silenciosamente
- **Verificado:** ✅ Confirmado

### MÉDIO-3: Stock Deduction Após Transaction Commit
- **Arquivo:** `src/modules/service-orders/service-order.service.ts:553-572`
- **Problema:** `deductStockFromOs` é chamado DEPOIS que a transação de updateStatus commitou. Se falhar, status já mudou
- **Verificado:** ✅ Confirmado

### MÉDIO-4: Cache Invalidation Key Mismatch
- **Arquivo:** `src/modules/clients/client.service.ts:274-275`
- **Problema:** Chave de invalidation não corresponde à chave real do cache
- **Verificado:** ✅ Confirmado

### MÉDIO-5: Validação de Período Falha Silenciosamente
- **Arquivo:** `src/modules/finances/period.service.ts:45-64`
- **Problema:** Se não existe FinancialPeriod para o mês, `validatePeriodOpen` retorna SEM erro - operações podem proceder sem período
- **Verificado:** ✅ Confirmado

### MÉDIO-6: Status Transition Sem State Machine
- **Arquivo:** `src/modules/quotes/quote.service.ts:300-301`
- **Problema:** Não valida transições válidas de status - permite qualquer transição arbitrária
- **Verificado:** ✅ Confirmado

### MÉDIO-7: Audit Log de Cash Register OPEN Comentado
- **Arquivo:** `src/modules/cash-registers/cash-register.service.ts:221-229`
- **Problema:** Opening de caixa não é auditado
- **Verificado:** ✅ Confirmado

### MÉDIO-8: Non-null Assertion Sem Guard
- **Arquivo:** `src/modules/cash-registers/cash-register.controller.ts:10,21,32,49,66,84,102`
- **Problema:** `authReq.storeId!` sem verificação
- **Verificado:** ✅ Confirmado

### MÉDIO-9: Idempotency Check em Pagamento Fora da Transação
- **Arquivo:** `src/modules/service-orders/service-order.service.ts:599-618`
- **Problema:** Mesmo race condition que stock - duas chamadas simultâneas com mesma idempotency key
- **Verificado:** ✅ Confirmado

### MÉDIO-10: Nonce/Token Expiry Hardcoded
- **Arquivo:** `src/modules/auth/auth.service.ts:480-481`
- **Problema:** Refresh token expiry hardcoded em 7 dias, não usa `env.JWT_REFRESH_EXPIRY`
- **Verificado:** ✅ Confirmado

---

## BUGS DE BAIXA SEVERIDADE

### BAIXO-1: DEV Role Tem Acesso Total (`*`)
- **Arquivo:** `src/config/permissions.ts`
- **Problema:** Role DEV tem `['*']` - não é necessariamente bug mas é permissivo
- **Verificado:** ✅ Confirmado

### BAIXO-2: CUID Regex Case-Insensitive
- **Arquivo:** `src/middleware/tenant-guard.ts:78`
- **Problema:** `/i` flag permite uppercase, mas CUIDs reais são lowercase
- **Verificado:** ✅ Confirmado

### BAIXO-3: lostReason Não É Limpo em Status Não-REJECTED
- **Arquivo:** `src/modules/quotes/quote.service.ts:308`
- **Problema:** Se quote era REJECTED e muda para APPROVED, lostReason anterior persiste
- **Verificado:** ✅ Confirmado

### BAIXO-4: Permission Matching com Edge Cases
- **Arquivo:** `src/middleware/permissions.ts:52-64`
- **Problema:** `*:read` também matches `anything:read` e `clients` também match por `clients:*`
- **Verificado:** ✅ Confirmado (comportamento por design)

### BAIXO-5: StoreId Duplicado em Queries
- **Arquivo:** `src/modules/service-orders/service-order-list.service.ts:53,63`
- **Problema:** `storeId` aparece duas vezes no where clause
- **Verificado:** ✅ Confirmado

### BAIXO-6: Input.type Cast com `as any`
- **Arquivo:** `src/modules/cash-registers/cash-register.service.ts:272`
- **Problema:** Tipo não validado
- **Verificado:** ✅ Confirmado

### BAIXO-7: Permission Merging Pode Amplificar Privilégios
- **Arquivo:** `src/middleware/permissions.ts:50`
- **Problema:** Se JWT tem explicit permissions, são mescladas com role defaults
- **Verificado:** ✅ Confirmado

### BAIXO-8: Refresh Token Expiry Hardcoded
- **Arquivo:** `src/modules/auth/auth.service.ts:480-481`
- **Problema:** 7 dias hardcoded em vez de usar env
- **Verificado:** ✅ Confirmado

### BAIXO-9: RequestId vs CorrelationId Naming
- **Arquivo:** `src/middleware/error-handler.ts:22`
- **Problema:** Comentário diz `requestId` mas response usa `correlationId`
- **Verificado:** ✅ Confirmado

### BAIXO-10: ValidationError.details É `unknown`
- **Arquivo:** `src/utils/errors.ts:52`
- **Problema:**Pode causar JSON.stringify crash se contém BigInt ou referência circular
- **Verificado:** ✅ Confirmado

### BAIXO-11: Missing Role Type Validation
- **Arquivo:** `src/middleware/permissions.ts:28-32`
- **Problema:** Não valida se role é string do enum esperado
- **Verificado:** ✅ Confirmado

### BAIXO-12: SellerId Não Re-validado em Quote Update
- **Arquivo:** `src/modules/quotes/quote.service.ts:226-236`
- **Problema:** Depende de omissão, não de enforcement
- **Verificado:** ✅ Confirmado

---

## LIMITANTES ARQUITETURAIS (NÃO SÃO BUGS)

### LIMIT-1: Tenant Boundary Tests
- **Arquivo:** `src/tests/tenant-boundary.test.ts`
- **Problema:** Vitest mocks não interceptam imports do app corretamente
- **Motivo:** Escopo de mock do Vitest vs module caching
- **Recomendação:** Testes de integração real ou mock de nível mais baixo

### LIMIT-2: E2E Finance Flow Tests
- **Arquivo:** `src/tests/e2e/service-order-finance-flow.test.ts`
- **Problema:** Prisma valida relações internamente, não aceita `storeId` sem `store: { connect }`
- **Motivo:** Requisito do Prisma para integridade referencial
- **Recomendação:** Testar via API HTTP em vez de Prisma direto

---

## ORDEM DE PRIORIDADE DE CORREÇÃO

1. **IMEDIATO (Críticos):**
   - CRÍTICO-1: Race condition stock deduction
   - CRÍTICO-2: Auth bypass via req.user
   - CRÍTICO-3: Logout sem verify signature

2. **URGENTE (Altos):**
   - ALTO-1: SameSite workaround
   - ALTO-4: Overpayment orphaned record
   - ALTO-5, ALTO-6: Tenant bypasses
   - ALTO-7: calculatePayment sem storeId

3. **EM BREVE (Médios):**
   - MÉDIO-1: low_stock filter quebrado
   - MÉDIO-2: Isolation level ignorado
   - MÉDIO-3: Stock deduction fora de transação

4. **QUANDO POSSÍVEL (Baixos):**
   - Limpezas de código, type safety, comments

---

## VERIFICAÇÕES JÁ FEITAS ANTERIORMENTE (NESTA SESSÃO)

### Teste Real de Login
```
POST /api/auth/login com storeSlug correto → 200 + tokens
POST /api/auth/login sem storeSlug (multi-store) → 403 MULTIPLE_STORES
```

### Teste Real de Period Validation
```
1. Criar FinancialPeriod CLOSED para 3/2026
2. Criar OS com createdAt = 15/03/2026
3. Tentar marcar DELIVERED
4. ANTES do fix: 500 INTERNAL_ERROR
5. DEPOIS do fix: 403 FINANCIAL_PERIOD_CLOSED ✅
```

### Teste Real de OS + Status
```
1. Criar OS → status: OPEN ✅
2. Marcar DELIVERED → status: DELIVERED ✅
3. Transação financeira NÃO é criada automaticamente (criada via addPayment)
```

---

*Auditoria realizada em 2026-04-02 | 2 rodadas de verificação | 100% código real*
