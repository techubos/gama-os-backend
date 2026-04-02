# Pending Tasks Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Executar todas as tarefas pendentes do GAMA OS: TV Mode frontend, correção de TypeScript errors (~73 erros de `any` implícito), e preparação para FASE 8.1.

**Architecture:** Dividido em 2 trilhas paralelas: (1) TV Mode frontend + TypeScript fixes, (2) Análise de Split Services para FASE 8.1.

**Tech Stack:** TypeScript, Vitest, React/Next.js, Prisma

---

## Trilha 1: TV Mode Frontend + TypeScript

### Task 1: Criar página TV Mode Frontend

**Files:**
- Create: `frontend/src/app/(dashboard)/tv-mode/page.tsx`
- Modify: `frontend/src/app/(dashboard)/layout.tsx` (adicionar link no menu se necessário)
- Reference: `backend/src/modules/dashboard/tv-mode.engine.ts`

- [ ] **Step 1: Verificar estrutura do backend TV Mode**

Rotas criadas: `GET /api/dashboard/tv-mode` e `GET /api/dashboard/tv-mode?type=metrics`

- [ ] **Step 2: Criar página básica TV Mode**

```tsx
// frontend/src/app/(dashboard)/tv-mode/page.tsx
"use client";

import { useEffect, useState } from 'react';

export default function TvModePage() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetchData() {
      try {
        const res = await fetch('/api/dashboard/tv-mode');
        const json = await res.json();
        setData(json.data || json);
      } catch (error) {
        console.error('TV Mode error:', error);
      } finally {
        setLoading(false);
      }
    }
    fetchData();
    const interval = setInterval(fetchData, 30000); // Refresh every 30s
    return () => clearInterval(interval);
  }, []);

  if (loading) return <div>Carregando TV Mode...</div>;

  return (
    <div className="tv-mode-container">
      <h1>Central Operacional</h1>
      {/* Layout optimized for TV display */}
    </div>
  );
}
```

- [ ] **Step 3: Implementar layout TV otimizado para telas grandes**

- [ ] **Step 4: Testar endpoint /api/dashboard/tv-mode**

---

### Task 2: Corrigir TypeScript Errors em card-machines

**Files:**
- Modify: `backend/src/modules/card-machines/card-machine.service.ts:388-430`

- [ ] **Step 1: Identificar parâmetros com `any` implícito**

Linhas com erro:
- 390: `Parameter 't' implicitly has an 'any' type`
- 391: `Parameter 't' implicitly has an 'any' type`
- 409: `Parameter 's' implicitly has an 'any' type`
- 410: `Parameter 'o' implicitly has an 'any' type`
- 421: `Parameter 'p' implicitly has an 'any' type`

- [ ] **Step 2: Adicionar tipos explícitos**

```typescript
// Antes
items.map(t => t.product)

// Depois
items.map((t: { product: Product }) => t.product)
```

- [ ] **Step 3: Verificar se compila**

---

### Task 3: Corrigir TypeScript Errors em clients

**Files:**
- Modify: `backend/src/modules/clients/client.service.ts:315,445,454,462,468`
- Modify: `backend/src/modules/clients/client.controller.ts:165,185`

- [ ] **Step 1: Adicionar tipos aos parâmetros `ptx`, `so`, `s`, `w`, `i`**

- [ ] **Step 2: Corrigir tipo do parâmetro `reason` no controller**

`string | string[]` → `string`

---

### Task 4: Corrigir TypeScript Errors em device-sales

**Files:**
- Modify: `backend/src/modules/device-sales/device-sale.service.ts:76`

- [ ] **Step 1: Verificar tipo correto de `deviceUnitId`**

---

### Task 5: Corrigir TypeScript Errors em device-demands e devices

**Files:**
- Modify: `backend/src/modules/device-demands/demand.controller.ts:22`
- Modify: `backend/src/modules/devices/device.controller.ts:22,32`

- [ ] **Step 1: Garantir que `req.params.id` seja string**

---

## Trilha 2: Análise FASE 8.1 Split Services

### Task 6: Preparar análise de Split Services

**Files:**
- Reference: `backend/src/modules/service-orders/service-order.service.ts`
- Reference: `backend/src/modules/finances/finance.service.ts`

- [ ] **Step 1: Mapear dependências de cada serviço**

- [ ] **Step 2: Identificar boundaries para split**

- [ ] **Step 3: Criar plano de migração com testes primeiro**

---

## Verificação Final

- [ ] **Step 1: Rodar `npx vitest run tests/unit/` - Todos devem passar**

- [ ] **Step 2: Verificar `npx tsc --noEmit --skipLibCheck | wc -l` - Deve ser < 73**

---

## Notas Importantes

1. **TV Mode Backend já existe**: `backend/src/modules/dashboard/tv-mode.engine.ts` + rotas
2. **Reports devices endpoint já existe**: `GET /api/reports/devices`
3. **FASE 8.1 Split Services** é ALTO RISCO - fazer em sessão dedicada com worktree
4. **Prisma Environment** é problema de node_modules, não código - requer `npm install`
