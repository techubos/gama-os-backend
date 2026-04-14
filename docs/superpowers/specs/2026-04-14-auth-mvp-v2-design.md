# Auth MVP v2.0 — GAMA OS

> **Implementação:** Usar `superpowers:subagent-driven-development` (recomendado) ou `superpowers:executing-plans`.

**Goal:** Redesign completo do sistema de autenticação para suportar 10k+ usuários com segurança, estabilidade e conformidade LGPD.

**Architecture:** Sistema auth com access token em memória JavaScript (anti-XSS), refresh token httpOnly cookie com rotação simples, CSRF double-submit corrigido, isolamento duplo storeId, rate limiting fail-open, e LGPD completo.

**Tech Stack:** Node.js + Express + Prisma + TypeScript + Resend + Redis + Next.js + Zustand.

---

## 1. Modelo de Usuário e Loja

### 1.1 Relações
- Um **Owner** pode ter **até 3 lojas**
- Cada **loja** tem **múltiplos usuários** (dono, funcionários, técnicos)
- Cada **usuário** pertence a **uma ou mais lojas**

### 1.2 Fluxo de Login
1. Usuário entra email + senha
2. Backend valida credenciais
3. Se usuário tem **1 loja** → redireciona para dashboard
4. Se usuário tem **>1 loja** → mostra **Store Selector** (tela de escolha de loja)
5. Ao selecionar loja → sessão criada com `storeId` correto

### 1.3 Store Selector
- Tela com cards das lojas que o usuário tem acesso
- Mostra nome, CNPJ, plan da loja
-owner pode trocar de loja a qualquer momento via header (DropdownStoreSelector)
- Troca de loja = logout implícito da loja atual + login na loja selecionada

### 1.4 Sessões Simultâneas
- Não é possível ter 2 sessões da mesma loja em abas diferentes (limitação de cookies compartilhados)
- Diferentes lojas = sim (cada loja usa o mesmo par de cookies — cookies são por domínio, não por path)
- Se usuário abrir aba 2 na mesma loja → compartilha a mesma sessão (comportamento esperado de browsers)

---

## 2. Sistema de Tokens

### 2.1 Access Token
- **Storage:** em memória JavaScript (Zustand store) — **NUNCA** vai para localStorage, sessionStorage ou cookie
- **Formato:** JWT (RS256)
- **Expiração:** 15 minutos
- **Payload:** `{ sub: userId, storeId: lojaAtiva, role, permissions[], jti }`
- **Uso:** header `Authorization: Bearer <token>` em todas as requisições API
- **Refresh:** automático em background quando faltam <5min para expirar

### 2.2 Refresh Token
- **Storage:** httpOnly cookie — inacessível para JavaScript
- **Formato:** JWT (RS256)
- **Expiração:** 7 dias
- **Validação:** verificado no backend a cada uso contra Redis blacklist
- **Rotação:** simples — não rotaciona a cada uso (apenas invalida no logout)
- **Cookie:** `HttpOnly; SameSite=Lax; Secure; Path=/; MaxAge=604800`

### 2.3 Fluxo de Refresh
1. Access token expira → frontend tenta request → 401
2. Frontend chama `POST /auth/refresh` (cookie enviado automaticamente)
3. Backend valida refresh token + verifica se não foi revoked no Redis
4. Backend gera novo access token + atualiza `lastUsedAt` no Redis
5. Frontend recebe novo access token, armazena em memória
6. Se refresh falhar → redirect para login

### 2.4 Refresh Token no Redis
- Key: `refresh:${tokenHash}` → valor: `{ userId, storeId, createdAt, lastUsedAt, revoked: false }`
- Ao dar refresh: atualiza `lastUsedAt`
- Ao fazer logout: marca `revoked: true`
- TTL: 7 dias (mesmo do JWT)

### 2.5 Logout
1. Frontend chama `POST /auth/logout`
2. Backend marca refresh token como revoked no Redis
3. Backend limpa cookies `refreshToken` e `csrf_token`
4. Frontend limpa access token da memória (Zustand)
5. Redirect para `/login`

---

## 3. CSRF Protection

### 3.1 Double-Submit Cookie Pattern
- **Cookie CSRF:** `csrf_token` (non-httpOnly, JS-readable, SameSite=Lax)
- **Header:** `X-CSRF-Token` em todo POST/PUT/PATCH/DELETE
- **Geração:** token gerado no login (32 bytes hex) e armazenado no cookie
- **Validação:** `cookie csrf_token === header X-CSRF-Token` (timing-safe comparison)
- **Expiração:** 24h ou até logout

### 3.2 CORS Allowed Headers
- Backend aceita header `X-CSRF-Token` em todas as origin permitidas

### 3.3 Rotas Públicas (sem CSRF)
- `/api/auth/login`
- `/api/auth/register`
- `/api/auth/forgot-password`
- `/api/auth/reset-password`
- `/api/auth/refresh`
- `/api/health`

---

## 4. Rate Limiting

### 4.1 Login
- **Limite:** 10 tentativas por IP+email a cada 15 minutos
- **Store:** Redis com `fail-open` (se Redis cair, permite login baseado apenas em IP)
- **Header resposta:** `Retry-After` quando bloqueado

### 4.2 Forgot Password
- **Limite:** 5 solicitações por IP a cada 1 minuto
- **Store:** Redis fail-open

### 4.3 Refresh Token
- **Limite:** 60 por IP a cada 1 minuto
- **Store:** Redis fail-open

### 4.4 Outras Rotas
- **Geral:** 120 requests por IP por minuto
- **Store-specific:** 120 requests por IP+storeId por minuto

### 4.5 Fail-Open Store
- Se Redis não estiver disponível: retorna "allow" em vez de "deny"
- Garante que sistema não fica completamente indisponível por problema no Redis
- Ataques DDoS precisam agotar banda, não rate limit

---

## 5. Recuperação de Senha (Forgot Password)

### 5.1 Fluxo
1. Usuário ingresa email na tela `/forgot-password`
2. Backend valida email existe
3. Backend gera **JWT reset token** (1h expiração) com `{ sub: userId, type: 'password-reset' }`
4. Backend envia email via **Resend** com link: `${PUBLIC_WEB_URL}/reset-password/${token}`
5. Rate limit: 5/min por IP

### 5.2 Reset Token
- **Formato:** JWT RS256 (assinado com JWT_SECRET)
- **Payload:** `{ sub: userId, type: 'password-reset', jti, iat, exp }`
- **Storage:** NÃO armazena no Redis (JWT é auto-contido)
- **Validação:** verifica assinatura + expiração + `type === 'password-reset'`

### 5.3 Tela de Reset
- URL: `/reset-password/:token`
- Valida token (ativo, não expirado)
- Usuário ingresa nova senha
- Backend atualiza senha (bcrypt) + marca todos os refresh tokens do usuário como revoked
- Redireciona para `/login` com mensagem de sucesso

---

## 6. Segurança Entre Lojas (Isolamento)

### 6.1 Camada 1: Middleware (injectTenant + tenantGuard)
- `injectTenant`: extrai `storeId` do JWT, injeta em `req.storeId`
- `tenantGuard`: valida `storeId` existe e é UUID válido
- Aplicado em TODAS as rotas `/api/*` exceto públicas

### 6.2 Camada 2: Service Method
- ANTES de qualquer query Prisma: `const storeId = req.storeId` (explicitamente do context)
- TODA query Prisma inclui `where: { storeId }`
- Sem exceção: queries de leitura, escrita, aggregação, relatórios

### 6.3 Regra de Ouro
- `req.storeId` vem do JWT (que foi validado pelo middleware)
- `req.storeId` é a ÚNICA fonte de verdade para storeId em queries
- NUNCA usar `req.body.storeId`, `req.query.storeId` ou qualquer outro источник

### 6.4 Auditoria
- `AuditService.log()` em todas as operações cross-store
- Log inclui: userId, storeId, action, resource, timestamp

---

## 7. LGPD — Conformidade Completa

### 7.1 Consentimento
- **Cadastro:** checkbox obrigatório "Li e aceito os Termos de Uso e Política de Privacidade"
- **Tabela:** `ConsentLog(id, userId, consentType, grantedAt, ipAddress, userAgent)`
- **Tipos:** `TERMS_OF_USE`, `PRIVACY_POLICY`, `MARKETING`
- Consentimento não é revogável para operações já realizadas (mas dados podem ser exportados/deleted)

### 7.2 Termos e Política de Privacidade
- Documentos completos em `/legal/terms` e `/legal/privacy`
- Versão dated — cada aceite é vinculado a versão específica
- Atualizações de termos requerem novo aceite

### 7.3 Direitos do Titular
- **Exportação:** `GET /auth/my-data` — exporta todos os dados do usuário em JSON
- **Delecção:** `DELETE /auth/my-data` — deleta usuário + todos os dados relacionados ( cascade)
- **Visualização:** `GET /auth/me` — mostra todos os dados que o sistema tem sobre o usuário

### 7.4 Auditoria de Dados
- Toda operação que cria/atualiza dados sensíveis: log em `AuditService`
- Retenção: logs de auditoria mantidos por 5 anos
- Dados sensíveis: RG, CPF, CNPJ, endereços, dados financeiros

### 7.5 Data Protection Officer (DPO)
- Contato: `dpo@gamaos.com.br` (placeholder)
- Registrado na base de dados da empresa

---

## 8. Frontend — Auth Store (Zustand)

### 8.1 Estado da AuthStore
```typescript
interface AuthState {
  user: User | null;
  store: Store | null;
  stores: Store[]; // todas as lojas do usuário
  accessToken: string | null; // em memória — NUNCA em localStorage
  isLoading: boolean;
  isAuthenticated: boolean;
}
```

### 8.2 Operações
- `login(email, password)` → chama API → recebe refreshToken cookie → busca /me → guarda user + accessToken em memória
- `logout()` → limpa estado + revoke refresh
- `refreshAccessToken()` → chama /auth/refresh → atualiza accessToken em memória
- `selectStore(storeId)` → desloga da atual + loga na nova
- `loadUser()` → busca /me com accessToken atual

### 8.3 Axios Interceptor
- Request: adiciona `Authorization: Bearer <accessToken>` se existir
- Request (mutativo): adiciona `X-CSRF-Token` lido do cookie
- Response 401: tenta refresh uma vez → se falhar, redirect /login

### 8.4 Access Token em Memória
- Zugend: `accessToken` no Zustand store (reativo, em memória React)
- NUNCA: `localStorage.setItem('accessToken', ...)` — proibido
- Refresh: interceptor axios tenta refresh antes de rejeitar

---

## 9. API Endpoints

### 9.1 Rotas Públicas
| Método | Path | Descrição |
|--------|------|-----------|
| POST | `/auth/register` | Criar conta + loja |
| POST | `/auth/login` | Login (retorna user + store) |
| POST | `/auth/forgot-password` | Solicitar reset de senha |
| GET | `/auth/reset-password/:token` | Validar token de reset |
| POST | `/auth/reset-password` | Definir nova senha |
| GET | `/auth/csrf-token` | Obter CSRF token público |
| GET | `/health` | Health check |

### 9.2 Rotas Protegidas
| Método | Path | Descrição |
|--------|------|-----------|
| POST | `/auth/refresh` | Refresh access token |
| POST | `/auth/logout` | Logout (revoga refresh) |
| GET | `/auth/me` | Dados do usuário logado |
| GET | `/auth/stores` | Lista lojas do usuário |
| POST | `/auth/switch-store` | Trocar loja ativa |
| GET | `/auth/my-data` | Exportar meus dados (LGPD) |
| DELETE | `/auth/my-data` | Deletar minha conta (LGPD) |

---

## 10. Fluxos Completa

### 10.1 Login Novo Usuário
1. POST `/auth/register` com `{ email, password, storeName, name, cnpj?, phone? }`
2. Backend: cria User + Store + UserStore link
3. Backend: cria consent log para TERMS + PRIVACY
4. Backend: retorna user + store + seta refreshToken cookie + csrf_token cookie
5. Frontend: guarda user em Zustand
6. Redirect: `/dashboard`

### 10.2 Login Usuário Existente
1. POST `/auth/login` com `{ email, password }`
2. Backend: valida credenciais
3. Backend: verifica quantas stores usuário tem
4. Se 1 store: retorna user + store + tokens
5. Se >1 store: retorna user + stores (sem tokens ainda)
6. Frontend: se >1 store, mostra Store Selector
7. User seleciona store → POST `/auth/switch-store` com `{ storeId }`
8. Backend: cria sessão + seta refreshToken cookie
9. Frontend: guarda user + accessToken em memória

### 10.3 Refresh Token (Background)
1. Access token está a <5min de expirar
2. Axios interceptor: GET `/auth/refresh` (cookie enviado automaticamente)
3. Backend: valida refresh token no Redis (não revoked)
4. Backend: gera novo access token
5. Frontend: recebe novo access token, atualiza memória
6. Interceptor: reenvia request original com novo token

### 10.4 Troca de Loja
1. User clica no store selector no header
2. User seleciona loja B
3. Frontend: POST `/auth/switch-store` com `{ storeId: lojaB }`
4. Backend: valida user tem acesso a lojaB
5. Backend: marca refresh token anterior como revoked
6. Backend: cria novo refresh token + access token
7. Frontend: atualiza Zustand com nova store + accessToken

---

## 11. Tabelas Prisma

### 11.1 Novos Models

```prisma
model ConsentLog {
  id          String   @id @default(cuid())
  userId      String
  consentType String   // TERMS_OF_USE | PRIVACY_POLICY | MARKETING
  grantedAt   DateTime @default(now())
  ipAddress   String?
  userAgent   String?
  version     String   // versão dos termos aceitos

  @@index([userId])
  @@map("consent_log")
}

model RefreshToken {
  id        String   @id @default(cuid())
  tokenHash String   @unique // SHA256 do JWT
  userId    String
  storeId   String
  createdAt DateTime @default(now())
  lastUsedAt DateTime @default(now())
  revoked   Boolean  @default(false)
  expiresAt DateTime

  @@index([tokenHash])
  @@index([userId])
  @@map("refresh_token")
}

model PasswordResetToken {
  id        String   @id @default(cuid())
  tokenHash String   @unique
  userId    String
  used      Boolean  @default(false)
  createdAt DateTime @default(now())
  expiresAt DateTime

  @@index([tokenHash])
  @@map("password_reset_token")
}
```

### 11.2 Atualizações em User
```prisma
model User {
  // ... existing fields
  deletedAt   DateTime? // soft delete para LGPD
  consentLogs ConsentLog[]
}
```

---

## 12. Resend — Configuração

### 12.1 Variáveis de Ambiente
```
RESEND_API_KEY=re_xxxxx
RESEND_FROM_EMAIL=noreply@gamaos.com.br
PUBLIC_WEB_URL=http://localhost:3000
```

### 12.2 Templates de Email
- **Forgot Password:** link de reset com token JWT
- **Bem-vindo:** confirmação de cadastro
- **Alerta de acesso:** notificação de login (opcional)

---

## 13. Testes

### 13.1 Testes de Integração (backend)
- Login com credenciais válidas → access token + refresh cookie
- Login com credenciais inválidas → 401 + rate limit increment
- Refresh com token válido → novo access token
- Refresh com token revoked → 401
- Logout → token revoked + cookies limpos
- Forgot password → email enviado com token válido
- Reset password → senha atualizada + todos os refresh tokens revoked
- Switch store → novo par de tokens com storeId correto
- LGPD export → JSON com todos os dados do usuário
- LGPD delete → usuário + todos os dados deletados

### 13.2 Testes de Segurança
- CSRF: request mutativo sem X-CSRF-Token → 403
- Rate limit: >10 logins em 15min → 429
- IDOR: usuário tenta acessar store de outro → 403
- XSS: token em memória não vazado para localStorage
- Token fabrication: access token modificado → 401

---

## 14. Ordem de Implementação (para o plan)

1. Prisma migration: ConsentLog + RefreshToken + PasswordResetToken + User.deletedAt
2. Auth Service refatorado: rotação simples, RefreshToken no Redis
3. Auth Controller: login, logout, refresh, register, switchStore
4. Forgot password + reset password + Resend integration
5. CSRF: cookie + header validation (backend)
6. Rate limiting: fail-open stores
7. Frontend Zustand auth store + interceptor
8. Store selector + switch store
9. LGPD endpoints: my-data export/delete, consent logs
10. Testes de integração
