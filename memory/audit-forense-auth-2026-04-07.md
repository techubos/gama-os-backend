# AUDITORIA FORENSE MÁXIMA — LOGIN/AUTH/SESSÃO
**Data:** 2026-04-07
**Auditor:** Claude Code
**Escopo:** Login, Autenticação, Sessão, Redirect, Proteção de Rotas, Persistência

---

## MISSÃO 1 — MAPA COMPLETO DO FLUXO DE LOGIN

### FLUXO REAL (Passo a Passo)

```
USUÁRIO                           FRONTEND                          BACKEND                         DATABASE
  │                                   │                                │                               │
  │ 1. Abre /login                   │                                │                               │
  │                                   │                                │                               │
  │ 2. Digita email/senha           │                                │                               │
  │                                   │                                │                               │
  │ 3. Click no botão "Entrar"      │                                │                               │
  │                                   │ 4. handleSubmit() dispara      │                               │
  │                                   │    login() do Zustand store    │                               │
  │                                   │    (singleton _loginPromise)   │                               │
  │                                   │                                │                               │
  │                                   │ 5. api.post('/auth/login')      │                               │
  │                                   │    (axios com withCredentials) │                               │
  │                                   │                                │                               │
  │                                   │                           6. Router.match('/auth/login')  │
  │                                   │                           7. authLimiter (rate limit)     │
  │                                   │                           8. validateBody(loginSchema)    │
  │                                   │                           9. AuthController.login()       │
  │                                   │                                │                               │
  │                                   │                                │ 10. AuthService.login()         │
  │                                   │                                │ 11. unsafePrisma.user.findMany  │
  │                                   │                                │    WHERE email = normalized     │
  │                                   │                                │ 12. bcrypt.compare(password)     │
  │                                   │                                │                               │
  │                                   │                                │ 13. gera accessToken +          │
  │                                   │                                │    refreshToken (JWT)           │
  │                                   │                                │ 14. INSERT RefreshToken (hash)  │
  │                                   │                                │ 15. UPDATE lastLoginAt          │
  │                                   │                                │                               │
  │                                   │                           16. res.cookie('accessToken', ...)   │
  │                                   │                           17. res.cookie('refreshToken', ...)│
  │                                   │                           18. res.json(success + tokens)       │
  │                                   │                                │                               │
  │                                   │ 19. response.data.data         │                               │
  │                                   │    {user, store, tokens}      │                               │
  │                                   │                                │                               │
  │                                   │ 20. queryClient.clear()       │                               │
  │                                   │ 21. set({isAuthenticated:true,│                               │
  │                                   │          user, store})        │                               │
  │                                   │ 22. wasAuthenticatedInSession  │                               │
  │                                   │    = true                      │                               │
  │                                   │                                │                               │
  │ 23. router.push('/')             │                                │                               │
  │                                   │                                │                               │
  │ 24. Navega para / (layout       │                                │                               │
  │     autenticado)                 │                                │                               │
  │                                   │                                │                               │
  │                                   │ 25. DashboardLayout monta      │                               │
  │                                   │ 26. useEffect -> loadUser()    │                               │
  │                                   │                                │                               │
  │                                   │ 27. api.get('/auth/me')        │                                │
  │                                   │    (com cookie automatico)     │                                │
  │                                   │                                │ 28. authenticate middleware     │
  │                                   │                                │ 29. jwt.verify(token)           │
  │                                   │                                │ 30. injectTenant                │
  │                                   │                                │ 31. trialGuard (verifica store) │
  │                                   │                                │ 32. AuthService.me()           │
  │                                   │                                │ 33. prisma.user.findFirst       │
  │                                   │                                │                               │
  │                                   │ 34. response.data.data         │                                │
  │                                   │ 35. set({isAuthenticated:true, │                                │
  │                                   │          user, store})         │                                │
  │                                   │                                │                               │
  │ 36. ✅ USUÁRIO LOGADO            │                                │                               │
```

---

## MISSÃO 2 — REVISÃO FORENSE DE TODOS OS PONTOS DE FALHA

###PONTO 1: loadUser() no DashboardLayout

**O que deveria acontecer:**
- Layout autenticado carrega → chama loadUser() → verifica sessão → mostra dashboard ou redirect

**O que de fato acontece:**
```typescript
// dashboard layout.tsx - linha 21-34
useEffect(() => {
    const timer = setTimeout(() => {
        if (!hasInitialized) setHasInitialized(true);
    }, 10000);
    loadUser().finally(() => {
        clearTimeout(timer);
        setHasInitialized(true);
    });
    return () => clearTimeout(timer);
}, []);
```

**Problema:** Este useEffect NÃO tem `loadUser` como dependência (vetor vazio `[]`). Se loadUser() mudar referência (o que acontece em re-renders), o effect não é re-disparado.

**Fragilidades:**
- Singleton _loadUserPromise previne chamadas duplas, MAS se a promise resolver com erro 401, o estado `isAuthenticated` fica `false` e o redirect acontece
- Sem retry logic se o primeiro /auth/me falhar por qualquer motivo temporário

**Race condition potencial:** Se o usuário navega rápido entre páginas, o layout pode desmontar/remontar e o useEffect com `[]` não reflete mudanças.

---

### PONTO 2: wasAuthenticated GLOBAL no api.ts

```typescript
let wasAuthenticated = false;
let isRefreshing = false;
```

**O que deveria acontecer:**
- Rastrear se usuário alguma vez fez request bem-sucedido para manter sessão

**Problema:**
- `wasAuthenticated` é GLOBAL para todas as requisições
- Se usuário abre 2 abas: aba1 login, aba2 abre sem cookies, /auth/me retorna 401, `wasAuthenticated` fica `true` na aba2 (porque aba1 fez algo)
- Interceptador pode tomar decisão errada baseado em estado de outra aba

**Fragilidade:**
- Não há separação por tab/sessão
- Não há limpeza quando browser fecha
- Variável global pode ser modificada por qualquer request

---

### PONTO 3: Refresh Token com Redis LOCK

```typescript
// auth.service.ts:277-289
const lockKey = `lock:refresh:${tokenHash}`;
const acquired = await redis.set(lockKey, 'processing', 'EX', 5, 'NX');
if (!acquired) {
    await new Promise(resolve => setTimeout(resolve, 500));
    // ... retry
}
```

**O que deveria acontecer:**
- Prevenir race conditions quando múltiplas requisições tentam refresh simultâneo

**Problema:**
- Se Redis cair durante o lock, o token ficalocked por 5 segundos
- Lock não é liberado se o processo crasha
- Não há TTL máximo do lock (só 5s, mas em escenario de crash Redis pode ficar stuck)

**Fragilidade:**
- Redis como single point of failure para lock de refresh
- 500ms de sleep bloqueante é horrível para performance

---

### PONTO 4: trial-guard executa APÓS authenticate

```typescript
// app.ts:197-198
app.use('/api', globalRbacMiddleware);
app.use('/api', trialGuard);
```

**O que deveria acontecer:**
- authenticate valida token → trialGuard verifica store status

**Problema:**
- Se token é válido mas store.trialStatus = PENDING, o usuário está "autenticado" mas recebe 403
- loadUser() recebe 403 e limpa sessão, mas o usuário VIA LOGADO no sistema

**Fragilidades:**
- Estado no frontend (`isAuthenticated=true`) não corresponde ao que o backend permite
- 403 do trial-guard aparece quando usuário TENTOU navegar, não quando faz login
- Usuário pode estar "logado" visualmente mas cada navegação retorna 403

---

### PONTO 5: Double redirect no logout

**O que deveria acontecer:**
- logout() → limpa estado → redirect para /login

**O que de fato acontece:**
1. Interceptor 401 detecta e chama `authStore.logout(false)`
2. DashboardLayout redirect para /login
3. Login page verifica `expired=true` → mostra mensagem de sessão expirada

**Problema:**
- Quando usuário erra senha, login() lança erro, interceptor capta mas NÃO faz logout (isAuthRoute)
- Quando usuário está logado e token morre, interceptor faz logout E redirect
- Mas loadUser() pode já estar rodando antes do logout completar

**Race condition:**
```
Tempo 1: loadUser() → /auth/me → 401
Tempo 2: interceptor capta 401 → logout(false)
Tempo 3: layout verifica isAuthenticated=false → redirect /login
Tempo 4: MAS se loadUser promise ainda está pendente e logout() ainda não executou...
```

---

### PONTO 6: sameSite='lax' permite CSRF

```typescript
// auth.controller.ts
sameSite: getCookieSameSite(), // 'lax'
```

**O que deveria acontecer:**
- Proteger contra requests cross-site

**Problema:**
- sameSite='lax' permite navegação cross-site normal (links)
- POST cross-site ainda envia cookies
- Site malicioso pode fazer POST para /api/auth/logout e deslogar usuário

**Fragilidade:**
- Logout não tem proteção CSRF
- Atacante pode	forçar logout da vítima

---

### PONTO 7: authController expõe tokens no JSON

```typescript
// auth.controller.ts:115-127
res.setHeader('x-access-token', result.tokens.accessToken);
res.json({
    success: true,
    data: {
        user: result.user,
        store: result.store,
        tokens: {
            accessToken: result.tokens.accessToken,
            refreshToken: result.tokens.refreshToken,
        },
    },
});
```

**O que deveria acontecer:**
- Tokens devem ser apenas no cookie httpOnly

**Problema:**
- Tokens expostos no response body e header
- Se frontend JavaScript consegue ver o token, não é mais httpOnly no sentido prático
- Frontend não deveria precisar dos tokens (cookies gerenciam tudo)

**Fragilidade:**
-Redundância: tokens em cookie + tokens em JSON
- Potencial de vazamento se algologger o response inteiro

---

### PONTO 8: loadUser() no Login Page (não deveria existir)

```typescript
// (authenticated)/layout.tsx:28
loadUser().finally(() => {...})
```

**Problema:**
- Qualquer navegação para página autenticada triggers loadUser()
- Se loadUser() falhar, redirect para /login acontece
- Mas se o usuário acabou de fazer login, loadUser() deveria funcionar

**Fragilidades:**
- loadUser() faz /auth/me que passa por interceptor 401
- Se interceptor está em estado ruim (isRefreshing=true de attempts anteriores), pode queue wrong

---

### PONTO 9: grace window de 1 segundo no Redis

```typescript
// auth.service.ts:379
await redis.setex(`grace:${tokenHash}:${payload.jti}`, 1, JSON.stringify(response));
```

**O que deveria acontecer:**
- Evitar que mesmo refresh token gere múltiplos access tokens em race conditions

**Problema:**
- 1 segundo de grace window significa que se dois requests chegarem em <1s, o segundo recebe tokens duplicados
- Não é 100ms como o comentário diz, é 1000ms (1s) - Redis não aceita decimals

**Fragilidade:**
- Comentário diz 100ms, código usa 1s
- Qualquer request em menos de 1s vai receber tokens idênticos

---

### PONTO 10: logout() best-effort pode deixar token vivo

```typescript
// auth.controller.ts:206-215
if (userId && jti && storeId) {
    await AuthService.logout(userId, storeId, jti, refreshToken);
} else if (refreshToken) {
    // só revoga refreshToken
}
```

**Problema:**
- Se access token está expirado mas refreshToken é válido, ONLY refreshToken é revogado
- Access token pode continuar válido por mais 15 min (até expirar naturalmente)

**Fragilidade:**
- Logout incompleto se token expirou antes da chamada
- Sessão pode "continuar" por até 15min após logout visual

---

## MISSÃO 3 — LISTA DOS PROBLEMAS REAIS

### PROBLEMA 1: loadUser() sem dependência correta

**Título:** useEffect com array vazio não reagenda quando needed
**Severidade:** ALTO
**Arquivo:** `frontend/src/app/(authenticated)/layout.tsx`
**Linha:** 21-34
**Causa técnica:** useEffect sem loadUser na dependência não reflete mudanças
**Impacto prático:** Se store de auth mudar por qualquer motivo, layout não reaginda
**Quando acontece:** Navegação rápida, múltiplas páginas, re-renders
**Risco para escala:** Alto se usuário navega rápido entre páginas

---

### PROBLEMA 2: wasAuthenticated global compartilhado

**Título:** Estado de autenticação não isolado por contexto
**Severidade:** MÉDIO
**Arquivo:** `frontend/src/lib/api.ts:24`
**Causa técnica:** Variável global shared entre todas requisições/abas
**Impacto prático:** Decisões de auth podem ser contaminadas por estado de outras abas
**Quando acontece:** Multi-tab, navegação paralela
**Risco para escala:** Médio - funciona bem com 1 usuário, falha com múltiplas abas

---

### PROBLEMA 3: 403 do trial-guard não diferenciado

**Título:** Trial guard retorna 403 indistinguível de outros erros
**Severidade:** ALTO
**Arquivo:** `backend/src/middleware/trial-guard.ts`
**Linha:** 92-101
**Causa técnica:** 403 para PENDING, EXPIRED, CANCELLED todos iguais
**Impacto prático:** Usuário pode estar "logado" mas bloqueado de tudo
**Quando acontece:** Store com trialStatus != ACTIVE
**Risco para escala:** Crítico se trial expirar durante uso

---

### PROBLEMA 4: Refresh token expira mas sessão continua

**Título:** Logout incompleto quando access token já expirou
**Severidade:** MÉDIO
**Arquivo:** `backend/src/modules/auth/auth.controller.ts:206-215`
**Causa técnica:** else-if só revoga refresh se access token info não disponível
**Impacto prático:** Usuário pode parecer deslogado mas token ainda válido
**Quando acontece:** Logout após access token expirado
**Risco para escala:** Baixo mas perigoso em cenários de security

---

### PROBLEMA 5: Tokens em response body (redundância)

**Título:** Tokens duplicados em cookie E response JSON
**Severidade:** MÉDIO
**Arquivo:** `backend/src/modules/auth/auth.controller.ts:115-127`
**Causa técnica:** Código legacy expõe tokens que não precisam ser expostos
**Impacto prático:** Potencial vazamento se logs guardam responses
**Quando acontece:** Sempre no login
**Risco para escala:** Médio - segurança por obscurity

---

### PROBLEMA 6: CSRF potencial com sameSite=lax

**Título:** Logout susceptível a CSRF attack
**Severidade:** ALTO
**Arquivo:** `backend/src/modules/auth/auth.controller.ts`
**Causa técnica:** sameSite='lax' permite POST cross-site
**Impacto prático:** Atacante pode deslogar usuário forçando POST malicioso
**Quando acontece:** Usuário visita site malicioso enquanto logado
**Risco para escala:** Alto para produção

---

### PROBLEMA 7: Grace window 1s ao invés de 100ms

**Título:** Comentário mente sobre implementation
**Severidade:** BAIXO (funcional mas confuso)
**Arquivo:** `backend/src/modules/auth/auth.service.ts:376-379`
**Causa técnica:** Redis não aceita TTL decimal, código usa 1s não 100ms
**Impacto prático:** Race window maior que o pretendido
**Quando acontece:** Refresh simultâneo <1s
**Risco para escala:** Baixo

---

### PROBLEMA 8: Não há refresh automático no frontend (agora tem, mas foi removido e recolocado)

**Título:** Access token expira = logout imediato sem try refresh
**Severidade:** CRÍTICO
**Arquivo:** `frontend/src/lib/api.ts`
**Causa técnica:** Versão anterior não tinha refresh automático
**Impacto prático:** Usuário logado perde sessão após 15min sem warning
**Quando acontece:** Após 15min de inatividade
**Risco para escala:** Crítico - qualquer usuário que pare por >15min perde sessão

---

### PROBLEMA 9: redirect=param não é respeitado

**Título:** Sistema não salva URL original para redirect pós-login
**Severidade:** MÉDIO
**Arquivo:** frontend/routes
**Causa técnica:** Não há mecanismo para guardar URL original
**Impacto prático:** Usuário vai para / sempre após login, não para página que tentou acessar
**Quando acontece:** Ao tentar acessar /alguma-rota-bloqueada
**Risco para escala:** Médio - frustra usuário

---

### PROBLEMA 10: logout() não aguarda API

**Título:** Frontend faz logout local sem garantir backend invalidate
**Severidade:** BAIXO
**Arquivo:** `frontend/src/store/auth.ts:88-123`
**Causa técnica:** logout() é async mas não awaited properly no interceptor
**Impacto prático:** Pode haver race entre logout local e revoke server-side
**Quando acontece:** Interceptador chama logout(false) - skipApiCall
**Risco para escala:** Baixo

---

## MISSÃO 4 — JULGAMENTO BRUTAL DA ARQUITETURA

### A arquitetura está BOA ou RUIM?

**RUIM.** A arquitetura atual é um Frankenstein de múltiplas correções.

### Ela é CONFIÁVEL ou FRÁGIL?

**FRÁGIL.** Há múltiplos pontos de falha não tratados:
- Redis como single point of failure para locks
- Estado global compartilhado que pode ser contaminado
- Interceptador que tenta fazer too much (refresh + logout + queue)

### Ela está SIMPLES ou REMENDADA?

**REMENDADA.** O código mostra camadas de "consertar" sem refatorar:
- trialGuard adicionado depois
- ALLOWED_AUTH_PATHS adicionado depois
- Refresh automático adicionado depois
- 403 handling adicionado depois

### Ela é ESCALÁVEL ou PERIGOSA?

**PERIGOSA** para escala. Problemas:
- Global state em api.ts não escala
- Redis lock é sincronizado (bloqueante)
- Não há circuit breaker no refresh flow
- Rate limits por IP mas não por user

### Ela está COERENTE ou CHEIA DE PONTOS DE DECISÃO DUPLICADOS?

**INCOERENTE.** Há 3 lugares tomando decisões de auth:
1. api.ts interceptor (401 → logout/refresh)
2. auth store (login/logout/loadUser)
3. Dashboard layout (redirect based on isAuthenticated)

### Ela aguenta mil usuários?

**NÃO.** Redis lock é spin-wait (500ms). Com 1000 usuários fazendo refresh simultâneo, você tem 1000 Redis locks competindo.

### Ela está DIGNA DE VENDA ou ainda é ESTRUTURA DE CRISE?

**ESTRUTURA DE CRISE.** Funciona para 1 usuário logado fazendo coisas simples. Qualquer cenário real (múltiplas abas,idle >15min, navegação rápida) pode quebrar.

---

## MISSÃO 5 — DECISÃO: SALVAR OU REFAZER

### A camada de login/auth AINDA PRESTA ou TEM QUE MORRER?

**TEM QUE MORRER.** Não é salvável com remendos.

### Por quê?

1. **Arquitetura inchada:** trialGuard, authenticate, globalRbacMiddleware, injectTenant, todos lutando entre si
2. **Estado distribuído:** api.ts, auth store, layout, cada um com pedaço da lógica
3. **Global state poluído:** wasAuthenticated, isRefreshing, failedQueue são globais e compartilhados
4. **Interceptador fazendo too much:** o interceptor tenta fazer refresh, logout, queue - isso deveria ser responsabilidades separadas
5. **Redis como critical path:** locks, grace windows, revocation - se Redis cair, auth morre
6. **Sem isolation:** multi-tab é supported mas com race conditions
7. **CSRF vulnerável:** logout sem proteção

### Salvá-la exigiria:
- Separar responsabilidades do interceptor
- Isolar estado por sessão/tab
- Criar serviço de auth dedicado
- Implementar refresh smarter (não bloqueante)
- Adicionar CSRF protection
- Testar com carga real

**Isso é reescrever 60% da camada de qualquer forma.**

---

## MISSÃO 6 — PLANO DE GUERRA

### FASE 0 — Estabilizar o fluxo (crítico, 1-2 dias)

**Objetivo:** Parar o sangramento, login básico funcionar 100%

1. [ ] Remover tokens do response body em auth.controller.ts (só cookie)
2. [ ] Adicionar redirect param preservation (guardar URL original)
3. [ ] Simplificar interceptor - ONLY refresh, não logout
4. [ ] Separar logout logic em função独立的
5. [ ] Teste exaustivo: login → navega → idle 16min → volta → refresh automático

### FASE 1 — Matar causas raiz (3-5 dias)

**Objetivo:** Resolver problemas estruturais

1. [ ] Criar AuthContext/Provider dedicado (isolar estado)
2. [ ] Separar interceptor em: AuthInterceptor (401 only), RefreshInterceptor (refresh only)
3. [ ] Implementar refresh com não-bloqueante (background refresh 5min antes de expirar)
4. [ ] Adicionar CSRF token para operações destrutivas (logout, delete)
5. [ ] Tratar 403 do trial-guard com mensagem específica (não genérico)

### FASE 2 — Simplificar arquitetura (2-3 dias)

**Objetivo:** Reduzir complexidade

1. [ ] Unificar decisão de auth em um lugar só (não 3 lugares)
2. [ ] Remover wasAuthenticated global, usar token validation state
3. [ ] Substituir Redis lock por distributed lock mais robusto (ou Redis + Lua script)
4. [ ] Eliminar unsafePrisma onde possível (usar storeId do token)

### FASE 3 — Blindar contra regressão (2 dias)

**Objetivo:** Garantir que não quebre novamente

1. [ ] Testes de integração: login flow completo
2. [ ] Testes de race: múltiplas abas, refresh simultâneo
3. [ ] Testes de idle: token expiration flow
4. [ ] Monitoramento: alertar quando refresh falha >3x em 1min

### FASE 4 — Validar escala e venda (3-5 dias)

**Objetivo:** Garantir que funciona em produção

1. [ ] Load test: 100 usuários simultâneos fazendo login/refresh
2. [ ] Redis failover test: kill Redis, ver como auth se comporta
3. [ ] Documentar arquitetura de auth para cliente
4. [ ] Criar runbook de troubleshooting auth

---

## RESPOSTA FINAL

### ESSA CAMADA DE LOGIN/AUTH AINDA PRESTA OU TEM QUE MORRER?

**TEM QUE MORRER.** Não é uma questão de "salvar com remendos". A arquitetura está pods de remendos que não funcionam juntos. Você precisa de uma reescrita targeted nas áreas problemática.

**O que é reutilizável:**
- JWT logic (funciona bem)
- bcrypt password hashing (bom)
- Prisma schema de user/store (razoável)
- Cookie configuration (exceto CSRF)

**O que precisa morrer:**
- Global state no api.ts interceptor
- trialGuard como middleware independente (deveria ser parte do auth flow)
- Refresh com Redis lock bloqueante
- Múltiplos pontos de decisão de auth

**Não é preciso jogar tudo fora.** Mas precisa de重构 séria, não mais patches.

---

## CHECKLIST DE TESTE PRÁTICO

Antes de qualquer correção, teste manualmente:

1. [ ] Login com credenciais corretas → funciona?
2. [ ] Login com senha errada → mostra "senha incorreta"?
3. [ ] Logout → cookies removidos?
4. [ ] Navegação normal → permanece logado?
5. [ ] Abra 2 abas, logout em uma → outra continua ou morre?
6. [ ] Idle 16min (access token expira) → refresh automático ou redirect?
7. [ ] Refresh simultâneo em 2 abas → race condition ou funciona?
8. [ ] Acesse /alguma-rota-bloqueada, login, redirect para original ou /?
9. [ ] Tentar /auth/me com cookie inválido → 401 claro ou erro genérico?
10. [ ] F5 na página protegida → mantém sessão ou volta pro login?