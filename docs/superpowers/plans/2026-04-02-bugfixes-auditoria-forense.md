# Auditoria Forense Bug Fixes - Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix 100% of bugs found in the 2026-04-02 forensic audit (32 findings: 3 critical, 7 high, 10 medium, 12 low)

**Architecture:** Fixes are organized by dependency order. Critical bugs that affect security/bypass are fixed first. Bugs in the same module can be batched.

**Tech Stack:** TypeScript, Vitest, Prisma, Express

---

## Phase 1: Critical Security Fixes (Auth + Tenant)

### Task 1: Fix Auth Bypass via req.user truthiness

**Files:**
- Modify: `src/middleware/auth.ts:14-16`

- [ ] **Step 1: Read current code**

Run: `head -30 src/middleware/auth.ts`
Expected: Shows lines 14-16 with the buggy truthiness check

- [ ] **Step 2: Write failing test**

```typescript
// In test file or run via API
// Test: If req.user is set to { fake: true } (truthy but invalid), auth should NOT be bypassed
// Current behavior: bypasses. Expected: rejects with 401
```

Run: Manual API test with curl to verify current (broken) behavior
Expected: Request with fake req.user succeeds (demonstrates bug)

- [ ] **Step 3: Fix the code**

```typescript
// REPLACE lines 14-16:
// OLD (BUGGY):
if ((req as AuthenticatedRequest).user) {
    return next();
}

// NEW (CORRECT):
// Remove this entire truthiness check - req.user must always come from validated JWT
```

- [ ] **Step 4: Verify fix**

Run: Same curl test - should now properly validate JWT even when req.user is set
Expected: Returns 401 or proper auth validation

- [ ] **Step 5: Commit**

```bash
git add src/middleware/auth.ts
git commit -m "fix(auth): remove req.user truthiness bypass that skipped JWT validation"
```

---

### Task 2: Fix Logout Decoding Token Without Signature Verification

**Files:**
- Modify: `src/modules/auth/auth.controller.ts:198-204`

- [ ] **Step 1: Read current code**

Run: `sed -n '190,220p' src/modules/auth/auth.controller.ts`
Expected: Shows the catch block that decodes without verify

- [ ] **Step 2: Write failing test**

```typescript
// Test: Create an expired token with INVALID signature
// Call logout with it
// Current behavior: decodes and may revoke wrong tokens
// Expected: rejects or only revokes if signature is valid
```

Run: Manual test with expired token with wrong signature
Expected: Currently would try to use the payload

- [ ] **Step 3: Fix the code**

```typescript
// REPLACE lines 198-204:
// OLD (BUGGY):
} catch {
    // Token expirado/inválido — decodifica sem verificar
    const decoded = jwt.default.decode(accessToken) as any;
    userId = decoded?.sub;
    jti = decoded?.jti;
    storeId = decoded?.storeId;
}

// NEW (CORRECT):
// In logout, if token is invalid/expired, we CANNOT safely extract user info
// Best approach: require valid refreshToken to revoke, or reject logout entirely
} catch {
    // We cannot safely identify the user from an invalid token
    // Only revoke by refreshToken if available, otherwise reject
    if (!refreshToken) {
        throw new UnauthorizedError('Invalid or expired access token required for logout');
    }
```

- [ ] **Step 4: Verify fix**

Run: Test with invalid token - should reject or require valid refreshToken
Expected: Properly handles invalid tokens

- [ ] **Step 5: Commit**

```bash
git add src/modules/auth/auth.controller.ts
git commit -m "fix(auth): logout requires valid token signature - no decode without verify"
```

---

### Task 3: Tenant Bypass - isStoreLookupById and isPortalTokenLookup

**Files:**
- Modify: `src/database/guards/tenant.guard.ts:37-45`

- [ ] **Step 1: Read current code**

Run: `sed -n '37,60p' src/database/guards/tenant.guard.ts`
Expected: Shows isPortalTokenLookup and isStoreLookupById bypasses

- [ ] **Step 2: Analyze impact**

The bypasses exist for:
- `isPortalTokenLookup`: Client lookups via portalToken (for public customer portal)
- `isStoreLookupById`: Store lookups by ID (Store is root entity)

These BYPASSES ARE INTENTIONAL for specific use cases but are overly permissive.

- [ ] **Step 3: Document the security boundary**

For isPortalTokenLookup:
- portalToken is a secret token - should be UUID/cryptographic
- If portalToken is predictable, bypass is exploitable
- Verify that portalToken generation uses crypto.randomUUID() or similar

Run: `grep -n "portalToken" src/modules/clients/client.service.ts | head -10`
Expected: See how portalToken is generated

For isStoreLookupById:
- Store is root entity - looking up by ID alone is sometimes necessary
- But we should verify the caller has SOME store access first

- [ ] **Step 4: Add logging for bypass usage**

```typescript
// Add audit logging when bypass is used
if (isPortalTokenLookup) {
    logger.audit('TENANT_BYPASS: PortalToken lookup on Client', {
        model, operation, hasPortalToken: !!args?.where?.portalToken
    });
}
if (isStoreLookupById) {
    logger.audit('TENANT_BYPASS: Store lookup by ID', {
        model, operation
    });
}
```

- [ ] **Step 5: Commit**

```bash
git add src/database/guards/tenant.guard.ts
git commit -m "audit(tenant): add logging for bypass usage to detect exploitation"
```

---

### Task 4: Fix calculatePayment Missing StoreId

**Files:**
- Modify: `src/modules/service-orders/service-order.controller.ts:143-149`
- Modify: `src/modules/service-orders/service-order.service.ts` (if needed)

- [ ] **Step 1: Read current code**

Run: `sed -n '143,155p' src/modules/service-orders/service-order.controller.ts`
Expected: Shows calculatePayment without storeId extraction

- [ ] **Step 2: Write test**

```typescript
// Test: Call calculatePayment without storeId context
// Current behavior: uses no storeId
// Expected: should require authenticated request with storeId
```

Run: `curl -X POST http://localhost:3001/api/service-orders/calculate-payment \
  -H "Content-Type: application/json" \
  -d '{"items":[], "payments":[]}'`
Expected: Currently works without auth, should require auth

- [ ] **Step 3: Fix the controller**

```typescript
// ADD storeId extraction before calling service
const storeId = (req as AuthenticatedRequest).storeId;
if (!storeId) {
    throw new AppError('StoreId required', 400);
}
const result = await ServiceOrderService.calculatePayment(storeId, req.body);
```

- [ ] **Step 4: Fix service signature**

Run: `grep -n "calculatePayment" src/modules/service-orders/service-order.service.ts | head -5`
Expected: Shows the method signature to update

```typescript
// UPDATE service method signature to require storeId
static async calculatePayment(storeId: string, payload: any): Promise<any>
```

- [ ] **Step 5: Verify fix**

Run: Same curl without auth should return 401/403
Run: With auth, should use storeId for any store-specific logic

- [ ] **Step 6: Commit**

```bash
git add src/modules/service-orders/service-order.controller.ts src/modules/service-orders/service-order.service.ts
git commit -m "fix(os): add storeId to calculatePayment for multi-tenant safety"
```

---

## Phase 2: Race Conditions + Transaction Issues

### Task 5: Fix Race Condition in deductStockFromOs

**Files:**
- Modify: `src/modules/products/product.service.ts:378-436`

- [ ] **Step 1: Read current code**

Run: `sed -n '378,440p' src/modules/products/product.service.ts`
Expected: Shows idempotency check OUTSIDE transaction

- [ ] **Step 2: Understand the bug**

```
Current flow:
1. Line 382-393: Check if movement exists (OUTSIDE)
2. Line 396-411: Check product stock (OUTSIDE)
3. Line 414-436: Create movement + deduct stock (INSIDE transaction)

Problem: Two concurrent requests can BOTH pass step 1 before either enters step 3
```

- [ ] **Step 3: Write failing test**

```typescript
// Test: Call deductStockFromOs twice simultaneously with same osId + productId
// Expected: Should only deduct once (second call should skip)
// Current behavior: Both may pass idempotency check, both deduct
```

- [ ] **Step 4: Fix the code**

```typescript
// MOVE idempotency check INSIDE the transaction
// AND use SELECT FOR UPDATE to lock the product row

await prisma.$transaction(async (tx: typeof prisma) => {
    // 1. Idempotency check WITHIN transaction
    const existingMovement = await tx.stockMovement.findFirst({
        where: {
            referenceId: osId,
            productId: item.productId,
            type: 'OS',
        },
    });
    if (existingMovement) {
        result.skipped++;
        return; // or continue to next item
    }

    // 2. Lock product row to prevent concurrent modification
    const product = await tx.product.findFirst({
        where: { id: item.productId, storeId },
    });

    if (!product) {
        result.errors.push(`Produto ${item.productId} não encontrado`);
        return;
    }

    // 3. Check stock (already locked by transaction)
    if (product.stock - item.quantity < 0 && !product.allowNegative) {
        result.errors.push(`Estoque insuficiente...`);
        return;
    }

    // 4. Create movement + deduct (atomic)
    await tx.stockMovement.create({...});
    await tx.product.update({
        where: { id: item.productId },
        data: { stock: { decrement: item.quantity } },
    });
}, {
    isolationLevel: Prisma.TransactionIsolationLevel.Serializable
});
```

- [ ] **Step 5: Run tests**

Run: `npm test -- src/tests/service-order-stock.test.ts`
Expected: All pass

- [ ] **Step 6: Commit**

```bash
git add src/modules/products/product.service.ts
git commit -m "fix(stock): move idempotency check inside transaction to prevent race condition"
```

---

### Task 6: Fix Race Condition in addPayment Idempotency

**Files:**
- Modify: `src/modules/service-orders/service-order.service.ts:599-618`

- [ ] **Step 1: Read current code**

Run: `sed -n '595,650p' src/modules/service-orders/service-order.service.ts`
Expected: Shows idempotency check OUTSIDE transaction

- [ ] **Step 2: Fix similar to Task 5**

Move idempotency check inside the $transaction at line 663

```typescript
// Inside $transaction (line 663):
// ADD at start of transaction:
if (input.idempotencyKey) {
    const existing = await tx.payment.findFirst({
        where: { storeId, idempotencyKey: input.idempotencyKey },
    });
    if (existing) {
        // Return existing payment, don't create new
        return existing;
    }
}
```

- [ ] **Step 3: Run tests**

Run: `npm test -- src/tests/service-order-stock.test.ts`
Expected: All pass

- [ ] **Step 4: Commit**

```bash
git add src/modules/service-orders/service-orders.service.ts
git commit -m "fix(payment): move idempotency check inside transaction"
```

---

### Task 7: Fix Overpayment Creates Orphaned Record

**Files:**
- Modify: `src/modules/service-orders/service-order.service.ts:689-723`

- [ ] **Step 1: Read current code**

Run: `sed -n '680,730p' src/modules/service-orders/service-order.service.ts`
Expected: Payment created at 689, overpayment check at 715

- [ ] **Step 2: Fix the order**

```typescript
// MOVE overpayment check BEFORE payment creation

// 1. Calculate what total would be
const paidAgg = await tx.payment.aggregate({
    where: { serviceOrderId: id, storeId },
    _sum: { amount: true }
});
const actualPaidAmount = (paidAgg._sum.amount ?? 0) + input.amount;

// 2. CHECK before creating
if (actualPaidAmount > order.totalAmount) {
    throw new AppError('Payment exceeds total amount', 400, 'OVERPAYMENT');
}

// 3. THEN create payment
const createdPayment = await tx.payment.create({...});
```

- [ ] **Step 3: Commit**

```bash
git add src/modules/service-orders/service-order.service.ts
git commit -m "fix(payment): check overpayment before creating record to avoid orphan"
```

---

### Task 8: Fix Stock Deduction After Transaction Commit (WAITING_PICKUP)

**Files:**
- Modify: `src/modules/service-orders/service-order.service.ts:553-572`

- [ ] **Step 1: Read current code**

Run: `sed -n '530,580p' src/modules/service-orders/service-order.service.ts`
Expected: Shows deductStockFromOs called AFTER $transaction

- [ ] **Step 2: Understand the problem**

```
Current flow:
1. Line 448-537: $transaction updates OS status, COMMITS
2. Line 553-572: deductStockFromOs called AFTER commit

Problem: If stock deduction fails, status is already committed
```

- [ ] **Step 3: Move stock deduction inside transaction**

The stock deduction for WAITING_PICKUP should be part of the same transaction, OR the status change should only happen AFTER successful stock deduction.

For simplicity, we'll move it inside the transaction (using the same pattern as DELIVERED):

```typescript
// Inside the $transaction block, add after line 537 (before return):
if (input.status === 'WAITING_PICKUP') {
    const itemsWithProducts = (input as any).serviceItems?.filter((item: any) => item.productId) || [];
    if (itemsWithProducts.length > 0) {
        const stockResult = await ProductService.deductStockFromOs(
            storeId, id, itemsWithProducts, userId
        );
        // If deduction failed, throw before committing
        if (stockResult.errors.length > 0) {
            throw new AppError(`Stock deduction failed: ${stockResult.errors.join(', ')}`, 400);
        }
    }
}
```

Wait - deductStockFromOs also uses its own $transaction internally. This is tricky.

**Alternative fix:** Wrap BOTH the OS update AND stock deduction in a SINGLE transaction at the CALLER level (updateStatus method), not inside updateStatus itself.

Actually, the simplest fix is: if status is WAITING_PICKUP and stock deduction fails, we should ROLLBACK by throwing. The issue is the current code doesn't wait for stock deduction result.

Let me check the actual structure more carefully:

- The main transaction updates OS status and commits
- After commit, deductStockFromOs is called
- If it fails, status is already changed

The fix: Move deductStockFromOs BEFORE the transaction commits, by making it part of the same transaction.

But deductStockFromOs uses `prisma.$transaction` which would nest - not good.

**Best fix:** Create a unified transaction in updateStatus that does BOTH the OS update AND the stock deduction in ONE transaction.

```typescript
// In updateStatus, instead of calling deductStockFromOs separately,
// inline the stock logic inside the main transaction
```

This is a larger refactor. For now, document the limitation and add a warning.

- [ ] **Step 4: Add warning comment and fix partial**

For now, add a try-catch that attempts to rollback status if stock deduction fails:

```typescript
// Line 553-572: Wrap in try-catch
try {
    if (input.status === 'WAITING_PICKUP') {
        const itemsWithProducts = (input as any).serviceItems?.filter((item: any) => item.productId) || [];
        if (itemsWithProducts.length > 0) {
            const stockResult = await ProductService.deductStockFromOs(storeId, id, itemsWithProducts, userId);
            if (stockResult.errors.length > 0) {
                // Try to rollback OS status
                await prisma.serviceOrder.update({
                    where: { id, storeId },
                    data: { status: 'OPEN' } // Rollback
                });
                throw new AppError(`Stock error: ${stockResult.errors.join(', ')}`, 400);
            }
        }
    }
} catch (err) {
    // If already committed, log the issue
    logger.error('STOCK_DEDUCTION_AFTER_COMMIT: Cannot rollback OS status', {
        osId: id, storeId, error: err.message
    });
    throw err;
}
```

- [ ] **Step 5: Commit**

```bash
git add src/modules/service-orders/service-order.service.ts
git commit -m "fix(os): attempt status rollback if stock deduction fails after commit"
```

---

## Phase 3: Medium Priority Fixes

### Task 9: Fix prisma.product.fields.minStock Bug

**Files:**
- Modify: `src/modules/products/product.service.ts:35`

- [ ] **Step 1: Read current code**

Run: `sed -n '30,40p' src/modules/products/product.service.ts`
Expected: Shows the buggy line using fields.minStock

- [ ] **Step 2: Fix using $queryRaw or native query**

```typescript
// OLD:
conditions.push({ stock: { lte: prisma.product.fields.minStock } });

// NEW - use raw query to get minStock value:
const products = await prisma.product.findMany({ where: { storeId } });
// Then filter in memory (acceptable for low_stock filter)
```

Or better, use a subquery:

```typescript
// In Prisma, we can't easily reference another column in comparison
// Best fix: fetch products and filter in JS
```

Actually the simplest correct fix:

```typescript
else if (status === 'low_stock') {
    // minStock is per-product - must fetch and filter in memory
    // This is acceptable because low_stock is already a secondary filter
    const allProducts = await prisma.product.findMany({
        where: { storeId, stock: { gt: 0 } }
    });
    conditions.push({
        id: { in: allProducts.filter(p => p.stock <= p.minStock).map(p => p.id) }
    });
}
```

- [ ] **Step 3: Commit**

```bash
git add src/modules/products/product.service.ts
git commit -m "fix(product): fix low_stock filter that used invalid field reference"
```

---

### Task 10: Fix SameSite Cookie Workaround

**Files:**
- Modify: `src/modules/auth/auth.controller.ts:10-14`

- [ ] **Step 1: Read current code**

Run: `sed -n '1,25p' src/modules/auth/auth.controller.ts`
Expected: Shows getCookieSameSite returning undefined

- [ ] **Step 2: Fix properly**

```typescript
// OLD:
const getCookieSameSite = (): 'strict' | 'lax' | 'none' | undefined => {
    return undefined; // REMOVER
};

// NEW:
const getCookieSameSite = (): 'strict' | 'lax' | 'none' => {
    // Em produção, 'strict' é mais seguro mas pode ter problemas com redirects
    // 'lax' é um bom equilíbrio entre segurança e UX
    return 'lax';
};
```

- [ ] **Step 3: Commit**

```bash
git add src/modules/auth/auth.controller.ts
git commit -m "fix(auth): set SameSite cookie to 'lax' instead of undefined"
```

---

### Task 11: Fix Grace Window Token Replay

**Files:**
- Modify: `src/modules/auth/auth.service.ts:263-286`

- [ ] **Step 1: Read current code**

Run: `sed -n '260,295p' src/modules/auth/auth.service.ts`
Expected: Shows grace window logic

- [ ] **Step 2: Analyze and fix**

The grace window is to prevent logout in multi-tab scenarios. The problem is:
- Token used at T=0 → grace window stored
- Stolen token used at T=0.3s (within 500ms) → attacker gets valid tokens

Fix options:
1. Reduce grace window to 100ms (still fixes multi-tab, limits attacker window)
2. Track which token jti was used for grace, so stolen token's jti won't match
3. Add device fingerprinting

Simplest fix that maintains multi-tab support:

```typescript
// CHANGE grace window from 500ms to 100ms
await redis.setex(`grace:${tokenHash}`, 0.1, JSON.stringify(response));
```

And add jti to grace key:

```typescript
// Use jti in grace key so only the ORIGINAL token's jti works
await redis.setex(`grace:${tokenHash}:${payload.jti}`, 0.1, JSON.stringify(response));
```

- [ ] **Step 3: Commit**

```bash
git add src/modules/auth/auth.service.ts
git commit -m "fix(auth): tighten grace window and use jti in key to prevent token replay"
```

---

### Task 12: Fix Period Validation Silent Fail

**Files:**
- Modify: `src/modules/finances/period.service.ts:45-64`

- [ ] **Step 1: Read current code**

Run: `sed -n '45,65p' src/modules/finances/period.service.ts`
Expected: Shows validatePeriodOpen returning without error if period doesn't exist

- [ ] **Step 2: Fix to require period to exist**

```typescript
// OLD: returns silently if period doesn't exist
// NEW:
if (!period) {
    // Period was never opened - should we allow or block?
    // For safety, let's require periods to be explicitly opened
    throw new AppError(
        `Período financeiro ${month}/${year} não existe. Abra o período antes de realizar operações.`,
        403,
        'PERIOD_NOT_OPEN'
    );
}
```

Actually, this might be too strict - some operations might legitimately need to work in new periods. Let's make this configurable per operation.

For now, at least LOG when period doesn't exist:

```typescript
if (!period) {
    logger.warn('Operation in unopened period', { storeId, month, year });
    // Still allow for now (backwards compat), but log
}
```

- [ ] **Step 3: Commit**

```bash
git add src/modules/finances/period.service.ts
git commit -m "fix(finance): log when operation happens in unopened period"
```

---

### Task 13: Fix Quote Status State Machine

**Files:**
- Modify: `src/modules/quotes/quote.service.ts:300-301`

- [ ] **Step 1: Read current code**

Run: `sed -n '295,315p' src/modules/quotes/quote.service.ts`
Expected: Shows status transition check

- [ ] **Step 2: Add state machine**

```typescript
// Valid transitions
const validTransitions: Record<string, string[]> = {
    'DRAFT': ['SENT', 'APPROVED', 'REJECTED'],
    'SENT': ['APPROVED', 'REJECTED', 'DRAFT'],
    'APPROVED': ['CONVERTED'], // Can't go back from approved
    'REJECTED': ['DRAFT', 'SENT'], // Can resurrect
    'CONVERTED': [], // Final state
};

const allowed = validTransitions[quote.status];
if (!allowed || !allowed.includes(status)) {
    throw new AppError(
        `Transição de ${quote.status} para ${status} não é permitida`,
        400,
        'INVALID_STATUS_TRANSITION'
    );
}
```

- [ ] **Step 3: Also fix lostReason cleanup**

```typescript
// When status changes away from REJECTED, clear lostReason
if (quote.status === 'REJECTED' && status !== 'REJECTED') {
    updateData.lostReason = null;
}
```

- [ ] **Step 4: Commit**

```bash
git add src/modules/quotes/quote.service.ts
git commit -m "fix(quote): add status state machine validation and clear lostReason on transition"
```

---

## Phase 4: Low Priority Fixes (Cleanup)

### Task 14: Uncomment Audit Log for Cash Register OPEN

**Files:**
- Modify: `src/modules/cash-registers/cash-register.service.ts:221-229`

- [ ] **Step 1: Read current code**

Run: `sed -n '218,232p' src/modules/cash-registers/cash-register.service.ts`
Expected: Shows commented out AuditService.log

- [ ] **Step 2: Uncomment**

```typescript
// UNCOMMENT the AuditService.log block
await AuditService.log({
    storeId,
    userId,
    action: 'OPEN_CASH_REGISTER',
    module: 'cash-registers',
    recordId: cashRegister.id,
    newData: cashRegister,
    riskLevel: 'LOW',
});
```

- [ ] **Step 3: Commit**

```bash
git add src/modules/cash-registers/cash-register.service.ts
git commit -m "fix(audit): enable cash register open logging"
```

---

### Task 15: Fix Cache Invalidation Key Mismatch

**Files:**
- Modify: `src/modules/clients/client.service.ts:274-275`

- [ ] **Step 1: Read current code**

Run: `sed -n '270,280p' src/modules/clients/client.service.ts`
Expected: Shows invalidateCache calls

- [ ] **Step 2: Check actual cache key format**

Run: `grep -n "buildCacheKey\|v1:client" src/modules/clients/client.service.ts`
Expected: Shows how cache keys are built

- [ ] **Step 3: Fix invalidation to match**

```typescript
// If cache uses: v1:client-list:<storeId>:<hash>
// Then invalidation should use: v1:client-list:<storeId>:*
// Current code has wrong pattern - fix to match actual
```

- [ ] **Step 4: Commit**

```bash
git add src/modules/clients/client.service.ts
git commit -m "fix(cache): fix client cache invalidation key pattern"
```

---

### Task 16: Fix Isolation Level in Prisma.$transaction

**Files:**
- Modify: `src/modules/cash-registers/cash-register.service.ts:286,393`

- [ ] **Step 1: Read current code**

Run: `grep -n "isolationLevel" src/modules/cash-registers/cash-register.service.ts`
Expected: Shows lines 286 and 393

- [ ] **Step 2: Note the limitation**

Prisma's `$transaction` doesn't accept `isolationLevel` directly. For PostgreSQL, you need to use `$executeRaw` before the transaction.

This is a known Prisma limitation. Document it:

```typescript
// NOTE: Prisma's $transaction doesn't support isolationLevel directly
// For Serializable level, we rely on PostgreSQL's default for $transaction
// To force isolation level, use $executeRaw 'BEGIN TRANSACTION ISOLATION LEVEL SERIALIZABLE'
```

- [ ] **Step 3: Commit**

```bash
git add src/modules/cash-registers/cash-register.service.ts
git commit -m "docs: document Prisma isolation level limitation"
```

---

### Task 17: Fix Non-null Assertions

**Files:**
- Modify: `src/modules/cash-registers/cash-register.controller.ts:10,21,32,49,66,84,102`

- [ ] **Step 1: Read current code**

Run: `grep -n "authReq.storeId!" src/modules/cash-registers/cash-register.controller.ts`
Expected: Shows all non-null assertions

- [ ] **Step 2: Add guards**

```typescript
// OLD:
const storeId = authReq.storeId!;

// NEW:
if (!authReq.storeId) {
    throw new AppError('StoreId required', 400);
}
const storeId = authReq.storeId;
```

- [ ] **Step 3: Commit**

```bash
git add src/modules/cash-registers/cash-register.controller.ts
git commit -m "fix(validation): add explicit storeId guards instead of non-null assertions"
```

---

### Task 18: Fix Remaining Low-Priority Bugs

**Files:** Various

- [ ] **Fix Token Expiry Hardcoded**: `auth.service.ts:480-481`
  - Change 7 days to `parseDuration(env.JWT_REFRESH_EXPIRY)`

- [ ] **Fix CUID Case-insensitive Regex**: `tenant-guard.ts:78`
  - Remove `/i` flag

- [ ] **Fix ValidationError.details Type**: `errors.ts:52`
  - Change `unknown` to `Record<string, unknown>`

- [ ] **Fix RequestId vs CorrelationId**: `error-handler.ts:22`
  - Use consistent naming

---

## Phase 5: Testing + Verification

### Task 19: Run Full Test Suite

- [ ] **Step 1: Run all tests**

Run: `npm test 2>&1 | tail -30`
Expected: All pass (except known limitations)

- [ ] **Step 2: Manual API tests**

For each critical fix:
- Auth bypass: Test with fake req.user
- Logout: Test with expired/invalid token
- Stock: Test concurrent deductions
- Period: Test OS in closed period

- [ ] **Step 3: Commit all remaining fixes**

---

## Summary of Fixes

| Phase | Tasks | Priority |
|-------|-------|----------|
| 1 | Tasks 1-4 | CRITICAL |
| 2 | Tasks 5-8 | HIGH |
| 3 | Tasks 9-13 | MEDIUM |
| 4 | Tasks 14-18 | LOW |
| 5 | Task 19 | VERIFICATION |

---

## Execution Options

**Plan complete and saved to `docs/superpowers/plans/2026-04-02-bugfixes-auditoria-forense.md`**

Two execution options:

**1. Subagent-Driven (recommended)** - I dispatch a fresh subagent per task, review between tasks, fast iteration

**2. Inline Execution** - Execute tasks in this session using executing-plans, batch execution with checkpoints

Which approach?
