---
name: auth-flow-rules
description: Regras de autenticação e login do GAMA OS
type: project
---

# Autenticação GAMA OS — Regras Máximas

## Credenciais de Teste
- Email: `gamadigital020@gmail.com`
- Senha: `124578`
- Store: teste cell (slug: teste-cell)
- trialStatus: ACTIVE (14 dias)

## Fluxo de Login (CORRIGIDO)

### Fluxo feliz:
1. Usuário abre `/login`
2. Backend valida credenciais → seta httpOnly cookies (accessToken 15min, refreshToken 7d)
3. Frontend seta `isAuthenticated=true` no store
4. Redireciona para `/`

### Quando erra senha:
1. Backend retorna 401 "Invalid credentials"
2. Frontend mostra: "E-mail ou senha incorretos. Verifique seus dados e tente novamente."
3. NÃO mostra "Sessão expirada" — isso é错的!
4. Usuário pode tentar novamente normalmente

### Quando sessão expira (usuário estava logado mas token morreu):
1. Backend retorna 401
2. Layout autenticado detecta `isAuthenticated=false` após loadUser
3. Redireciona para `/login?expired=true`
4. Login mostra: "Sua sessão expirou. Faça login novamente."

## ARQUIVOS CRÍTICOS (NUNCA MEXER SEM REVISAO)

### Backend:
- `backend/src/modules/auth/auth.service.ts` — lógica de login
- `backend/src/modules/auth/auth.controller.ts` — cookies httpOnly
- `backend/src/middleware/auth.ts` — validação JWT
- `backend/src/middleware/trial-guard.ts` — bloqueia não autenticados

### Frontend:
- `frontend/src/store/auth.ts` — estado global auth (NUNCA adicionar logout automático em 401)
- `frontend/src/lib/api.ts` — interceptor (401 em auth routes NÃO faz logout)
- `frontend/src/lib/axiosInstance.ts` — só gerencia cookies, comCredentials:true
- `frontend/src/app/(auth)/login/page.tsx` — tradução de erros
- `frontend/src/app/(authenticated)/layout.tsx` — redirect se não autenticado

## Bugs Corrigidos (NUNCA REPETIR)

1. **Erro de senha mostrava "Sessão expirada"**: Corrigido com translateError()
2. **Logout em loop ao errar senha**: interceptor NÃO faz logout em 401 de rotas de auth
3. **trial-guard bloqueando /auth/me**: Adicionado '/auth/me' às rotas permitidas
4. **store.plan não existe no schema**: Corrigido para store.planType
5. **FORCE_SECURE_COOKIES=true em dev**: Bloqueia cookies localhost — mudou para `false` em `.env`

## Cookies não funcionavam (MAIO 2026)
- `.env` tinha `FORCE_SECURE_COOKIES=true` que força Secure=true mesmo em dev
- Isso bloqueava cookies HTTP em localhost (HTTP sem SSL)
- Corrigido: `FORCE_SECURE_COOKIES=false`

## Cookie Config (CORRETO)
- httpOnly: true (JavaScript não pode ler)
- secure: false (dev localhost) / true (produção)
- sameSite: 'lax' (cross-origin entre :3000 e :3001)
- withCredentials: true (axios envia cookies sempre)