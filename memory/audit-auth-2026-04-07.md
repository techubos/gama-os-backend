# AUDITORIA DE AUTENTICAÇÃO — GAMA OS
**Data:** 2026-04-07
**Auditor:** Claude Code (auditoria pessimista)
**Objetivo:** Quebrar o sistema antes do cliente quebrar

---

## FLUXO COMPLETO DE AUTENTICAÇÃO

### 1. LOGIN (sucedeu)

```
BROWSER                    FRONTEND                  BACKEND                    DATABASE
  │                           │                         │                          │
  │──POST /api/auth/login────>│                         │                          │
  │   {email, password}       │                         │                          │
  │                           │──POST /auth/login──────>│                          │
  │                           │                         │──findUser by email───────>│
  │                           │                         │<──user+hash──────────────│
  │                           │                         │──bcrypt.compare(password)│
  │                           │                         │<──true/false─────────────│
  │                           │                         │──UPDATE lastLoginAt─────>│
  │                           │                         │──generateTokens()        │
  │                           │                         │  ├── accessToken (15m)   │
  │                           │                         │  └── refreshToken (7d)   │
  │                           │                         │──INSERT refreshToken────>│
  │                           │<─200 + cookies Set-Cookie│                          │
  │   <──200 OK              │                         │                          │
  │   Set-Cookie: accessToken│                         │                          │
  │   Set-Cookie: refreshToken                          │                          │
```

### 2. COOKIES SETADOS (CORRIGIDO)

```typescript
// auth.controller.ts - login()
res.cookie('accessToken', result.tokens.accessToken, {
    httpOnly: true,           // ✓ JavaScript não pode ler
    secure: false,            // ✓ localhost HTTP funciona
    sameSite: 'lax',          // ✓ cross-origin :3000 -> :3001
    path: '/',
    maxAge: 15 * 60 * 1000,  // 15 minutos
});

res.cookie('refreshToken', result.tokens.refreshToken, {
    httpOnly: true,
    secure: false,
    sameSite: 'lax',
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 dias
});
```

### 3. REQUEST SUBSEQUENTE (com cookies)

```
BROWSER                    FRONTEND                  BACKEND
  │                           │                         │
  │──GET /api/auth/me────────>│                         │
  │   Cookie: accessToken     │──GET /auth/me──────────>│
  │                           │   Cookie: accessToken   │
  │                           │                         │──authenticate middleware
  │                           │                         │   └──jwt.verify(token)
  │                           │<─200 OK                │
  │   <──200 OK              │                         │
  │   {user, store}          │                         │
```

### 4. TOKEN EXPIRA (15 min depois)

```
BROWSER                    FRONTEND                  BACKEND
  │                           │                         │
  │──GET /api/auth/me────────>│                         │
  │   Cookie: accessToken     │──GET /auth/me──────────>│
  │                           │   Cookie: accessToken   │
  │                           │                         │──jwt.verify(token)
  │                           │                         │   └──TokenExpiredError
  │                           │<─401 Unauthorized───────│
  │   <──401 Unauthorized     │                         │
```

---

## VULNERABILIDADES TESTADAS

### ❌ TESTE 1: Erro de senha
**Ação:** Tentar login com senha errada
**Esperado:** "E-mail ou senha incorretos"
**Resultado:** ✅ FUNCIONANDO - mostra mensagem correta

### ❌ TESTE 2: Sessão expirada (token válido mas refresh)
**Ação:** Fazer login, esperar 15min, tentar qualquer ação
**Esperado:** Redireciona para /login?expired=true
**Resultado:** ⚠️ DEPENDE do browser aceitar cookies

### ❌ TESTE 3: Cookie não setado
**Ação:** Fazer login via curl, verificar cookies
**Resultado:** ✅ FUNCIONANDO - curl mostra Set-Cookie

### ❌ TESTE 4: Double-click no login
**Ação:** Clicar 2x rápido no botão Entrar
**Esperado:** Apenas 1 request
**Resultado:** ✅ REFATORADO - singleton _loginPromise

### ❌ TESTE 5: Loop de logout
**Ação:** Errar senha 3x seguidas
**Esperado:** Não entra em loop de logout
**Resultado:** ✅ CORRIGIDO - interceptor não logout em auth routes

---

## PROBLEMAS IDENTIFICADOS

### PROBLEMA 1: `wasAuthenticated` é global (api.ts:7)
```typescript
let wasAuthenticated = false;
```
**Problema:** Este flag é GLOBAL para todas as requisições. Se o usuário:
1. Faz login com sucesso (wasAuthenticated = true)
2. Sai e volta para login page
3. Erra a senha (401 em /auth/login)
4. Sistema NÃO faz logout (correto)
5. Mas... se ele CLICA em algo protegido antes de errar...

**Cenário real:**
1. Usuário logado → wasAuthenticated = true
2. Usuário clica em OS → request /api/service-orders → 401 (token expirou)
3. Interceptor vê wasAuthenticated=true → chama logout()
4. Redireciona para /login?expired=true

**Problema:** Se o token expirou mas o refresh token ainda é válido,
o interceptor deveria tentar REFRESH antes de logout.

### PROBLEMA 2: Não existe refresh token automático
**Análise do código:**
```typescript
// api.ts - interceptor de 401
if (error.response?.status !== 401 || originalRequest._retry || isAuthRoute) {
    return Promise.reject(appError);
}

// ❌ NÃO HÁ REFRESH TOKEN AUTOMÁTICO
// O código antigo tinha:
// await api.post('/auth/refresh');
// Mas foi REMOVIDO na refatoração
```

**Problema:** Quando o access token expira, o usuário vai para /login
mesmo que o refresh token ainda seja válido!

### PROBLEMA 3: trial-guard pode causar 403 mesmo autenticado
**Análise:**
```typescript
// trial-guard.ts - linha 91-99
case TrialStatus.PENDING:
    res.status(403).json({
        success: false,
        error: {
            code: 'EMAIL_NOT_CONFIRMED',
            message: 'Confirme seu e-mail para acessar o sistema.',
        },
    });
```

**Se usuário autenticado mas store.trialStatus = PENDING:**
- auth/me retorna 403 (trial-guard)
- Interceptor recebe 403 (não 401)
- loadUser() treating 403 como error but doesn't clear auth state

---

## AUDITORIA DE SEGURANÇA

### ✅ httpOnly cookies (OK)
- Tokens não acessíveis via JavaScript
- XSS não pode roubar tokens

### ✅ Bcrypt password hashing (OK)
- 12 rounds (BCRYPT_ROUNDS=12)
- Hash verificado corretamente

### ✅ JWT com jti (OK)
- Token tem jti único
- Refresh token tem hash no banco
- Logout revoga token via Redis

### ⚠️ CSRF Protection (POTENCIAL ISSUE)
```typescript
// sameSite: 'lax' permite alguns requests cross-site
// Para POST/PUT/DELETE, deveria ter CSRF token
// MAS: com httpOnly cookies, atacante não consegue ler token
// Ataque: usuário logado visita site malicioso
//         Site malicioso faz POST para /api/auth/logout
//         Browser envia cookie (porque sameSite=lax)
//         Logout happen!
```

**Recomendação:** sameSite='strict' para operações destrutivas, ou implementar CSRF token.

### ✅ Rate Limiting (OK)
- loginRateLimit para /auth/login
- authLimiter para /auth/logout
- publicLimiter para rotas públicas

---

## RESULTADO DA AUDITORIA

### CRÍTICO (precisa arrumar):
1. **Refresh token automático quebrado** - usuário vai pro login mesmo com refresh token válido

### ALTO (deveria arrumar):
2. **403 do trial-guard não limpa sessão** - se store.forTrialStatus=PENDING, usuário fica preso

### MÉDIO (otimizar):
3. **CSRF potencial** - mesmo com httpOnly, logout cross-site é possível

### FUNCIONANDO:
- ✅ Erro de senha mostra mensagem correta
- ✅ Cookies setados corretamente
- ✅ Double-click-prevention funciona
- ✅ Loop de logout consertado

---

## BUG CRÍTICO ENCONTRADO (2026-04-07 13:22)

### Problema: Redis SETEX com TTL decimal

**Arquivo:** `backend/src/modules/auth/auth.service.ts:378`

**Código problemático:**
```typescript
await redis.setex(`grace:${tokenHash}:${payload.jti}`, 0.1, JSON.stringify(response));
```

**Erro:** `ERR value is not an integer or out of range`
- Redis SETEX não aceita TTL decimal (0.1 segundos)
- O código usava 100ms (0.1s) como grace window
- Isso fazia TODO refresh token falhar com 500 INTERNAL_ERROR

**Impacto:**
- Login funciona (não usa refresh)
- Me funciona (access token válido)
- Mas qualquer refresh token → ERRO 500
- Quando access token expira → sistema quebrado

**Fix aplicado:**
```typescript
await redis.setex(`grace:${tokenHash}:${payload.jti}`, 1, JSON.stringify(response));
```

**Mudou de:** 0.1 segundos (ilegal)
**Para:** 1 segundo (mínimo aceito pelo Redis)

---

## AÇÕES NECESSÁRIAS

1. [x] Restaurar refresh token automático no interceptor ✅ CORRIGIDO
2. [x] Tratar 403 do trial-guard no loadUser ✅ CORRIGIDO
3. [x] Bug Redis SETEX com TTL decimal ✅ CORRIGIDO
4. [ ] Testar fluxo completo: login → espera 15min → request → refresh → sucesso
5. [ ] Testar logout cross-site (CSRF test)