# Memória do Projeto GAMA OS

## Memórias salvas

- [auth-flow-rules](auth-flow-rules.md) — Regras de autenticação e login
- [user-profile-gama](user-profile-gama.md) — Perfil do usuário Gustavo Gama
- [audit-auth-2026-04-07](audit-auth-2026-04-07.md) — Auditoria pessimista completa do sistema de auth

## Como usar

A cada coisa feita, SALVE NA MEMÓRIA. Toda decisão importante, salve. Nunca perda contexto.

## Regra máxima
TODO: Salvar contexto ANTES de fazer qualquer coisa.
TODO: Após cada task, atualizar memória com o que foi feito.

## Último Status do Projeto (2026-04-07)

### Sistemas rodando:
- Backend: http://localhost:3001 (OK)
- Frontend: http://localhost:3000 (OK)

### Credenciais de teste:
- Email: gamadigital020@gmail.com
- Senha: 124578

### Problemas CRÍTICOS encontrados na auditoria:
1. ❌ **Refresh token automático QUEBRADO** — interceptor não tenta refresh, vai direto pro login
2. ⚠️ **403 do trial-guard não limpa sessão** — usuário fica preso se trialStatus=PENDING
3. ⚠️ **CSRF potencial** — logout cross-site possível com sameSite=lax

### Bugs já corrigidos:
- Erro de senha mostrava "Sessão expirada" → CORRIGIDO
- Loop de logout ao errar senha → CORRIGIDO
- Cookies bloqueados por FORCE_SECURE_COOKIES=true → CORRIGIDO
- store.plan inexistente → CORRIGIDO para store.planType