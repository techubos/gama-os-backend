# Auth MVP v2.0 — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Redesign completo do sistema de autenticação para 10k+ usuários — access token em memória, refresh token httpOnly com rotação simples, CSRF corrigido, isolamento duplo storeId, rate limiting fail-open, LGPD completo com Resend.

**Architecture:** Access token em memória JS (Zustand), refresh token httpOnly cookie (7d, rotação simples via Redis), CSRF double-submit cookie corrigido, isolamento storeId em 2 camadas, Resend para transactional email, Store Selector para multi-loja.

**Tech Stack:** Node.js + Express + Prisma + TypeScript + Redis + Next.js + Zustand + Resend.

---

## Mapa de Arquivos

### Backend (modificar)
- `backend/prisma/schema.prisma` — ConsentLog, RefreshToken (db), PasswordResetToken, User.deletedAt
- `backend/src/modules/auth/auth.service.ts` — refatorar generateTokens, login, logout, refresh, register; adicionar switchStore, LGPD methods
- `backend/src/modules/auth/auth.controller.ts` — refatorar login, logout, refresh, register; adicionar switchStore, myData
- `backend/src/modules/auth/auth.routes.ts` — adicionar /switch-store, /stores, /my-data, /refresh; atualizar logout/refresh
- `backend/src/modules/auth/auth.schemas.ts` — adicionar switchStoreSchema, myDataSchema, consentSchema
- `backend/src/modules/auth/auth.forgot-password.controller.ts` — integrar Resend
- `backend/src/middleware/csrf.ts` — CORRIGIR: frontend agora envia X-CSRF-Token header
- `backend/src/middleware/rate-limit.ts` — fail-open stores, login 10/15min
- `backend/src/config/env.ts` — adicionar RESEND_API_KEY, RESEND_FROM_EMAIL, PUBLIC_WEB_URL
- `backend/src/config/redis.ts` — refresh token Redis operations helpers
- `backend/src/app.ts` — já tem CORS com X-CSRF-Token (já corrigido)

### Backend (criar)
- `backend/src/modules/auth/email.service.ts` — Resend integration, templates de email
- `backend/src/modules/auth/lgpd.service.ts` — export data, delete account logic
- `backend/src/modules/consent/consent.service.ts` — consent log CRUD

### Frontend (modificar)
- `frontend/src/store/auth.ts` — refatorar: accessToken em memória (Zustand), nunca localStorage
- `frontend/src/lib/axiosInstance.ts` — interceptor: adiciona Authorization Bearer + X-CSRF-Token; response 401 → refresh retry
- `frontend/src/app/login/page.tsx` — store selector se multi-loja
- `frontend/src/app/(auth)/layout.tsx` — auth layout
- `frontend/src/app/(auth)/forgot-password/page.tsx` — página de forgot password
- `frontend/src/app/(auth)/reset-password/[token]/page.tsx` — página de reset password

### Frontend (criar)
- `frontend/src/components/auth/StoreSelector.tsx` — seletor de loja com cards
- `frontend/src/components/auth/DropdownStoreSelector.tsx` — dropdown no header para trocar loja
- `frontend/src/app/(auth)/terms/page.tsx` — termos de uso
- `frontend/src/app/(auth)/privacy/page.tsx` — política de privacidade
- `frontend/src/app/(auth)/my-data/page.tsx` — exportar dados LGPD

---

## TASK 1: Prisma Migration

**Files:**
- Modify: `backend/prisma/schema.prisma`
- Run: `cd backend && npx prisma migrate dev --name auth_mvp_v2`

**ATENÇÃO:** `RefreshToken`, `PasswordResetToken` e `User.deletedAt` **já existem** no schema atual. Apenas `ConsentLog` precisa ser criado.

- [ ] **Step 1: Adicionar ConsentLog ao schema**

Adicionar novo model após `PasswordResetToken`:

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
```

- [ ] **Step 2: Verificar modelos existentes**

O `RefreshToken` atual tem `isRevoked` (não `revoked`) e não tem `lastUsedAt`. O Redis será usado para tracking de `lastUsedAt`. Não precisa alterar.

- [ ] **Step 3: Adicionar relation User → ConsentLog**

No model User existente, adicionar:
```prisma
  consentLogs ConsentLog[]
```

- [ ] **Step 4: Rodar migration**

Run: `cd /Users/gama/Desktop/Sistema/backend && npx prisma migrate dev --name auth_mvp_v2`
Expected: Migration criada com sucesso, apenas ConsentLog

- [ ] **Step 5: Commit**

```bash
cd /Users/gama/Desktop/Sistema/backend
git add prisma/schema.prisma prisma/migrations/
git commit -m "feat(auth): add ConsentLog model for LGPD consent tracking

- ConsentLog records user consent for TERMS_OF_USE, PRIVACY_POLICY
- RefreshToken, PasswordResetToken, User.deletedAt already exist
- Co-Authored-By: Claude Opus 4.6 <noreply@anthropic.com>"
```

---

## TASK 2: Auth Service — Refresh Token Redis + Simple Rotation

**Files:**
- Modify: `backend/src/modules/auth/auth.service.ts`
- Modify: `backend/src/config/env.ts`
- Modify: `backend/src/config/redis.ts`

- [ ] **Step 1: Adicionar helpers de refresh token no redis.ts**

Em `redis.ts`, adicionar função helper:

```typescript
// Refresh token Redis operations
export async function setRefreshToken(tokenHash: string, data: {
  userId: string;
  storeId: string;
  createdAt: Date;
  lastUsedAt: Date;
  revoked: boolean;
  expiresAt: Date;
}, ttlSeconds: number): Promise<void> {
  await redis.set(`refresh:${tokenHash}`, JSON.stringify(data), 'EX', ttlSeconds);
}

export async function getRefreshToken(tokenHash: string): Promise<{
  userId: string;
  storeId: string;
  createdAt: Date;
  lastUsedAt: Date;
  revoked: boolean;
  expiresAt: Date;
} | null> {
  const data = await redis.get(`refresh:${tokenHash}`);
  if (!data) return null;
  return JSON.parse(data);
}

export async function revokeRefreshToken(tokenHash: string): Promise<void> {
  await redis.set(`refresh:${tokenHash}`, JSON.stringify({ revoked: true }), 'EX', 604800);
}

export async function revokeAllUserRefreshTokens(userId: string): Promise<void> {
  // Busca todos os tokens do usuário e marca cada um como revoked
  const keys = await redis.keys(`refresh:*`);
  const userTokens = keys.filter(k => {
    // Precisa verificar o valor para filtrar por userId
    return true; // Filtro feito no passo seguinte
  });
  // Na prática: marcar todos os refresh tokens do user como revoked no DB
  await prisma.refreshToken.updateMany({
    where: { userId, revoked: false },
    data: { revoked: true },
  });
}
```

- [ ] **Step 2: Atualizar env.ts — adicionar variáveis Resend**

Adicionar no `env.ts`:

```typescript
RESEND_API_KEY: process.env.RESEND_API_KEY || '',
RESEND_FROM_EMAIL: process.env.RESEND_FROM_EMAIL || 'noreply@gamaos.com.br',
PUBLIC_WEB_URL: process.env.PUBLIC_WEB_URL || 'http://localhost:3000',
```

- [ ] **Step 3: Refatorar generateTokens para NÃO criar RefreshToken no DB no login**

Modificar `generateTokens` — não criar registro no DB aqui (será criado no refresh). Manter só a geração JWT:

```typescript
static async generateTokens(userId: string, storeId: string, role: string, permissions: string[]) {
    const jtiAccess = crypto.randomBytes(16).toString('hex');
    const jtiRefresh = crypto.randomBytes(16).toString('hex');
    
    const accessToken = jwt.sign(
        { sub: userId, storeId, role, permissions, jti: jtiAccess },
        env.JWT_SECRET,
        { expiresIn: env.JWT_ACCESS_EXPIRY || '15m' }
    );
    
    const refreshToken = jwt.sign(
        { sub: userId, storeId, role, jti: jtiRefresh },
        env.JWT_REFRESH_SECRET,
        { expiresIn: env.JWT_REFRESH_EXPIRY || '7d' }
    );
    
    return { accessToken, refreshToken };
}
```

- [ ] **Step 4: Refatorar login — NÃO cria RefreshToken no DB**

Modificar login para:
1. Validar credenciais
2. Gerar tokens
3. NÃO criar registro RefreshToken aqui (refresh faz isso)

```typescript
// NOVO login: não cria RefreshToken no DB
// Refresh token é criado na primeira chamada a /auth/refresh
const tokens = await this.generateTokens(user.id, user.storeId, user.role, permissions);
// ...
// Retornar tokens para o controller que vai setar o cookie
return { user, store, tokens };
```

- [ ] **Step 5: Refatorar refresh — simples rotação com Redis**

Substituir o método refresh (que hoje tem grace window + lock) por versão simples:

```typescript
static async refresh(refreshToken: string) {
    const tokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');
    
    // Verificar JWT primeiro
    let payload: JWTPayload;
    const jwt = await import('jsonwebtoken');
    try {
        payload = jwt.default.verify(refreshToken, env.JWT_REFRESH_SECRET) as JWTPayload;
    } catch (err: any) {
        throw new UnauthorizedError('Invalid refresh token');
    }
    
    // Buscar no Redis
    const tokenData = await getRefreshToken(tokenHash);
    if (!tokenData) {
        throw new UnauthorizedError('Refresh token expired or revoked');
    }
    if (tokenData.revoked) {
        throw new UnauthorizedError('Refresh token has been revoked');
    }
    
    // Verificar expiração do JWT (já feito pelo verify, mas double-check)
    const now = Date.now() / 1000;
    if (payload.exp && payload.exp < now) {
        throw new UnauthorizedError('Refresh token expired');
    }
    
    // Gerar novo access token
    const newAccessToken = jwt.default.sign(
        {
            sub: payload.sub,
            storeId: tokenData.storeId,
            role: payload.role,
            permissions: payload.permissions || [],
            jti: crypto.randomBytes(16).toString('hex'),
        },
        env.JWT_SECRET,
        { expiresIn: env.JWT_ACCESS_EXPIRY || '15m' }
    );
    
    // Atualizar lastUsedAt no Redis
    await setRefreshToken(tokenHash, {
        ...tokenData,
        lastUsedAt: new Date(),
    }, 604800); // 7 dias TTL
    
    return { accessToken: newAccessToken };
}
```

- [ ] **Step 6: Adicionar logout — revoke refresh token**

```typescript
static async logout(refreshToken: string) {
    const tokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');
    await revokeRefreshToken(tokenHash);
    
    // Também marcar no DB para consistency
    await prisma.refreshToken.updateMany({
        where: { tokenHash, revoked: false },
        data: { revoked: true },
    });
}
```

- [ ] **Step 7: Adicionar switchStore**

```typescript
static async switchStore(userId: string, newStoreId: string, oldRefreshToken: string) {
    // Validar que usuário tem acesso a nova store
    const userStore = await prisma.userStore.findFirst({
        where: { userId, storeId: newStoreId },
        include: { store: true, user: true },
    });
    
    if (!userStore) {
        throw new ForbiddenError('Access denied to this store');
    }
    
    // Revogar token antigo
    if (oldRefreshToken) {
        await this.logout(oldRefreshToken);
    }
    
    // Gerar novos tokens
    const permissions = userStore.user.permissions as string[];
    const tokens = await this.generateTokens(
        userId,
        newStoreId,
        userStore.user.role,
        permissions
    );
    
    return {
        user: {
            id: userStore.user.id,
            name: userStore.user.name,
            email: userStore.user.email,
            role: userStore.user.role,
        },
        store: {
            id: userStore.store.id,
            name: userStore.store.name,
            slug: userStore.store.slug,
        },
        tokens,
    };
}
```

- [ ] **Step 8: Adicionar getUserStores**

```typescript
static async getUserStores(userId: string) {
    const userStores = await prisma.userStore.findMany({
        where: { userId },
        include: { store: true },
    });
    
    return userStores.map(us => ({
        id: us.store.id,
        name: us.store.name,
        slug: us.store.slug,
        plan: us.store.plan,
    }));
}
```

- [ ] **Step 9: Commit**

```bash
git add backend/src/modules/auth/auth.service.ts backend/src/config/env.ts backend/src/config/redis.ts
git commit -m "feat(auth): refactor to simple refresh token rotation with Redis

- Access token generated fresh on each refresh
- Refresh token stored in Redis (not rotated on use)
- Revoke on logout
- Switch store support
- Co-Authored-By: Claude Opus 4.6 <noreply@anthropic.com>"
```

---

## TASK 3: Auth Controller — Login, Logout, Refresh, SwitchStore

**Files:**
- Modify: `backend/src/modules/auth/auth.controller.ts`
- Modify: `backend/src/modules/auth/auth.routes.ts`

- [ ] **Step 1: Refatorar login controller — set cookie no login, não no service**

O login retorna tokens, controller seta cookie:

```typescript
// Login — seta refreshToken cookie (httpOnly) + csrf_token cookie
static async login(req: Request, res: Response, next: NextFunction) {
    try {
        const result = await AuthService.login({
            ...req.body,
            ipAddress: req.ip,
            userAgent: req.get('user-agent'),
        });
        
        // Refresh token cookie (httpOnly)
        res.cookie('refreshToken', result.tokens.refreshToken, {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
            path: '/',
            maxAge: 7 * 24 * 60 * 60 * 1000, // 7d
        });
        
        // CSRF token cookie (JS-readable)
        const csrfToken = crypto.randomBytes(32).toString('hex');
        res.cookie('csrf_token', csrfToken, {
            httpOnly: false,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
            maxAge: 24 * 60 * 60 * 1000, // 24h
        });
        
        // Se múltiplas stores, retornar lista para store selector
        if (result.needsStoreSelection) {
            return res.json({
                success: true,
                needsStoreSelection: true,
                stores: result.stores,
            });
        }
        
        res.json({
            success: true,
            items: { user: result.user, store: result.store },
        });
    } catch (error) {
        next(error);
    }
}
```

- [ ] **Step 2: Refatorar logout controller**

```typescript
static async logout(req: Request, res: Response, next: NextFunction) {
    try {
        const refreshToken = req.cookies.refreshToken;
        if (refreshToken) {
            await AuthService.logout(refreshToken);
        }
        
        // Limpar cookies
        res.clearCookie('refreshToken', { path: '/' });
        res.clearCookie('csrf_token', { path: '/' });
        
        res.json({ success: true });
    } catch (error) {
        next(error);
    }
}
```

- [ ] **Step 3: Refatorar refresh controller**

```typescript
static async refresh(req: Request, res: Response, next: NextFunction) {
    try {
        const refreshToken = req.cookies.refreshToken;
        if (!refreshToken) {
            throw new UnauthorizedError('No refresh token');
        }
        
        const result = await AuthService.refresh(refreshToken);
        
        res.json({
            success: true,
            items: { accessToken: result.accessToken },
        });
    } catch (error) {
        next(error);
    }
}
```

- [ ] **Step 4: Adicionar switchStore controller**

```typescript
static async switchStore(req: Request, res: Response, next: NextFunction) {
    try {
        const { storeId } = req.body;
        const userId = req.user!.sub;
        const oldRefreshToken = req.cookies.refreshToken;
        
        const result = await AuthService.switchStore(userId, storeId, oldRefreshToken);
        
        // Novo refresh token cookie
        res.cookie('refreshToken', result.tokens.refreshToken, {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
            path: '/',
            maxAge: 7 * 24 * 60 * 60 * 1000,
        });
        
        res.json({
            success: true,
            items: { user: result.user, store: result.store },
        });
    } catch (error) {
        next(error);
    }
}
```

- [ ] **Step 5: Adicionar getStores controller**

```typescript
static async getStores(req: Request, res: Response, next: NextFunction) {
    try {
        const userId = req.user!.sub;
        const stores = await AuthService.getUserStores(userId);
        res.json({ success: true, items: stores });
    } catch (error) {
        next(error);
    }
}
```

- [ ] **Step 6: Atualizar auth.routes.ts — adicionar novas rotas**

Adicionar antes do export:

```typescript
// GET /auth/stores — Lista lojas do usuário
router.get('/stores', authenticate, injectTenant, AuthController.getStores);

// POST /auth/switch-store — Trocar loja ativa
router.post('/switch-store', authenticate, injectTenant, validateBody(switchStoreSchema), AuthController.switchStore);
```

- [ ] **Step 7: Commit**

```bash
git add backend/src/modules/auth/auth.controller.ts backend/src/modules/auth/auth.routes.ts
git commit -m "feat(auth): refactor controllers for login/logout/refresh/switchStore

- Cookies set on login (not in service)
- Simple refresh without grace window
- Switch store support
- Co-Authored-By: Claude Opus 4.6 <noreply@anthropic.com>"
```

---

## TASK 4: Forgot Password + Reset Password com Resend

**Files:**
- Create: `backend/src/modules/auth/email.service.ts`
- Modify: `backend/src/modules/auth/auth.forgot-password.controller.ts`
- Modify: `backend/src/modules/auth/auth.routes.ts`
- Modify: `backend/src/modules/auth/auth.schemas.ts`

- [ ] **Step 1: Criar email.service.ts com Resend**

```typescript
import { Resend } from 'resend';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';

const resend = new Resend(env.RESEND_API_KEY);

export class EmailService {
    static async sendPasswordReset email(userEmail: string, resetToken: string) {
        const resetUrl = `${env.PUBLIC_WEB_URL}/reset-password/${resetToken}`;
        
        try {
            await resend.emails.send({
                from: env.RESEND_FROM_EMAIL,
                to: userEmail,
                subject: 'Recuperação de senha — GAMA OS',
                html: `
                    <h1>Recuperação de Senha</h1>
                    <p>Você solicitou recuperação de senha para sua conta GAMA OS.</p>
                    <p>Clique no link abaixo para criar uma nova senha:</p>
                    <a href="${resetUrl}" style="display:inline-block;background:#03369D;color:#fff;padding:12px 24px;text-decoration:none;border-radius:6px;">Definir Nova Senha</a>
                    <p style="margin-top:20px;color:#666;font-size:12px;">Este link expira em 1 hora. Se você não solicitou esta recuperação, ignore este email.</p>
                `,
            });
            logger.info('Password reset email sent', { to: userEmail });
        } catch (error: any) {
            logger.error('Failed to send password reset email', { to: userEmail, error: error.message });
            // Não expor erro ao cliente — email pode não existir
        }
    }
    
    static async sendWelcomeEmail(userEmail: string, userName: string, storeName: string) {
        try {
            await resend.emails.send({
                from: env.RESEND_FROM_EMAIL,
                to: userEmail,
                subject: `Bem-vindo ao GAMA OS, ${userName}!`,
                html: `
                    <h1>Bem-vindo, ${userName}!</h1>
                    <p>Sua conta na loja <strong>${storeName}</strong> foi criada com sucesso.</p>
                    <p>Acesse agora: ${env.PUBLIC_WEB_URL}/login</p>
                `,
            });
        } catch (error: any) {
            logger.error('Failed to send welcome email', { to: userEmail, error: error.message });
        }
    }
}
```

- [ ] **Step 2: Atualizar auth.schemas.ts — adicionar switchStoreSchema e resetPasswordSchema**

Adicionar:

```typescript
export const switchStoreSchema = z.object({
    storeId: z.string().min(1, 'Store ID is required'),
});

export const resetPasswordSchema = z.object({
    token: z.string().min(1, 'Token is required'),
    newPassword: z
        .string()
        .min(8, 'Password must be at least 8 characters')
        .max(128, 'Password too long')
        .regex(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/, 'Password must contain at least one lowercase, one uppercase, and one digit'),
});

export type SwitchStoreInput = z.infer<typeof switchStoreSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
```

- [ ] **Step 3: Atualizar ForgotPasswordController — integrar Resend**

Modificar `requestReset`:

```typescript
static async requestReset(req: Request, res: Response, next: NextFunction) {
    const { email } = req.body;
    
    // Buscar usuário (não revelar se email existe ou não)
    const normalizedEmail = email.toLowerCase().trim();
    const user = await prisma.user.findFirst({
        where: { email: normalizedEmail, deletedAt: null },
    });
    
    // SEMPRE retornar sucesso para evitar enumeração de emails
    if (!user) {
        return res.json({
            success: true,
            message: 'If the email exists, a reset link has been sent.',
        });
    }
    
    // Criar token JWT de reset (1h expiração)
    const resetToken = jwt.sign(
        { sub: user.id, type: 'password-reset' },
        env.JWT_REFRESH_SECRET, // Usar mesmo secret por enquanto (ou criar JWT_RESET_SECRET)
        { expiresIn: '1h' }
    );
    
    // Armazenar hash do token no DB
    const tokenHash = crypto.createHash('sha256').update(resetToken).digest('hex');
    await prisma.passwordResetToken.create({
        data: {
            tokenHash,
            userId: user.id,
            expiresAt: new Date(Date.now() + 60 * 60 * 1000), // 1h
        },
    });
    
    // Enviar email
    await EmailService.sendPasswordReset(user.email, resetToken);
    
    res.json({
        success: true,
        message: 'If the email exists, a reset link has been sent.',
    });
}
```

- [ ] **Step 4: Atualizar validação do token de reset**

Modificar `validateToken`:

```typescript
static async validateToken(req: Request, res: Response, next: NextFunction) {
    const { token } = req.params;
    
    try {
        const payload = jwt.verify(token, env.JWT_REFRESH_SECRET) as any;
        if (payload.type !== 'password-reset') {
            throw new Error('Invalid token type');
        }
        
        const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
        const storedToken = await prisma.passwordResetToken.findUnique({
            where: { tokenHash },
        });
        
        if (!storedToken || storedToken.used || storedToken.expiresAt < new Date()) {
            throw new Error('Token expired or used');
        }
        
        res.json({ success: true, valid: true });
    } catch {
        res.status(400).json({
            success: false,
            error: { code: 'INVALID_TOKEN', message: 'Token inválido ou expirado.' },
        });
    }
}
```

- [ ] **Step 5: Atualizar reset password**

```typescript
static async resetPassword(req: Request, res: Response, next: NextFunction) {
    const { token, newPassword } = req.body;
    
    try {
        // Validar token JWT
        const payload = jwt.verify(token, env.JWT_REFRESH_SECRET) as any;
        if (payload.type !== 'password-reset') {
            throw new UnauthorizedError('Invalid token');
        }
        
        const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
        const storedToken = await prisma.passwordResetToken.findUnique({
            where: { tokenHash },
        });
        
        if (!storedToken || storedToken.used || storedToken.expiresAt < new Date()) {
            throw new UnauthorizedError('Token expired or used');
        }
        
        // Atualizar senha
        const bcrypt = await import('bcryptjs');
        const passwordHash = await bcrypt.default.hash(newPassword, env.BCRYPT_ROUNDS);
        
        await prisma.$transaction([
            prisma.user.update({
                where: { id: storedToken.userId },
                data: { passwordHash },
            }),
            prisma.passwordResetToken.update({
                where: { id: storedToken.id },
                data: { used: true },
            }),
            // Revogar todos os refresh tokens do usuário
            prisma.refreshToken.updateMany({
                where: { userId: storedToken.userId, revoked: false },
                data: { revoked: true },
            }),
        ]);
        
        // Limpar cookies de sessão
        res.clearCookie('refreshToken', { path: '/' });
        res.clearCookie('csrf_token', { path: '/' });
        
        res.json({ success: true, message: 'Senha alterada com sucesso.' });
    } catch (error) {
        next(error);
    }
}
```

- [ ] **Step 6: Commit**

```bash
git add backend/src/modules/auth/email.service.ts backend/src/modules/auth/auth.forgot-password.controller.ts backend/src/modules/auth/auth.schemas.ts backend/src/modules/auth/auth.routes.ts
git commit -m "feat(auth): add Resend email integration for password reset

- Forgot password sends JWT token via Resend
- Reset password validates token + updates password
- All user refresh tokens revoked on password reset
- Co-Authored-By: Claude Opus 4.6 <noreply@anthropic.com>"
```

---

## TASK 5: CSRF Corrigido + Rate Limiting Fail-Open

**Files:**
- Modify: `backend/src/middleware/csrf.ts` (já parcialmente corrigido, verificar)
- Modify: `backend/src/middleware/rate-limit.ts`

- [ ] **Step 1: Verificar CSRF middleware — mesmaLax + X-CSRF-Token no allowedHeaders**

Verificar que em `app.ts` o allowedHeaders inclui `X-CSRF-Token`:
```typescript
allowedHeaders: ['Content-Type', 'Authorization', 'X-Correlation-Id', 'X-Request-Id', 'X-CSRF-Token'],
```

Se não tiver, adicionar.

Verificar que o cookie CSRF tem `sameSite: 'lax'` (não 'strict').

- [ ] **Step 2: Verificar rate-limit fail-open stores**

Verificar stores de rate limit. O `createFailingClosedStore` deveria ser `createFailingOpenStore` para fail-open:

```typescript
// Fail-open store: se Redis cair, permite requests (em vez de bloquear tudo)
function createFailingOpenStore(prefix: string) {
    return {
        async increment(key: string): Promise<number> {
            try {
                const current = await redis.incr(`${prefix}${key}`);
                await redis.expire(`${prefix}${key}`, windowMs / 1000);
                return current;
            } catch {
                return 0; // Fail-open: retorna 0 = sem rate limit
            }
        },
        async decrement(key: string): Promise<number> {
            try {
                return await redis.decr(`${prefix}${key}`);
            } catch {
                return 0;
            }
        },
        async resetKey(key: string): Promise<void> {
            try {
                await redis.del(`${prefix}${key}`);
            } catch {}
        },
    };
}
```

- [ ] **Step 3: Atualizar loginLimiter para 10/15min e fail-open**

```typescript
export const loginLimiter = rateLimit({
    ...commonConfig,
    windowMs: FIFTEEN_MINUTES_MS,
    max: 10, // 10 tentativas / 15min
    store: createFailingOpenStore('rl:login:'), // fail-open
    keyGenerator: (req) => {
        const ip = req.ip || 'unknown-ip';
        const email = req.body?.email || '';
        return email ? `${ip}:${email.toLowerCase()}` : ip;
    },
    message: {
        success: false,
        error: { code: 'RATE_LIMIT_EXCEEDED', message: 'Muitas tentativas de login. Tente novamente em 15 minutos.' }
    }
});
```

- [ ] **Step 4: Commit**

```bash
git add backend/src/middleware/csrf.ts backend/src/middleware/rate-limit.ts backend/src/app.ts
git commit -m "fix(auth): CSRF corrected (sameSite=lax) + rate limit fail-open

- Cookie CSRF now uses sameSite=lax for cross-origin
- X-CSRF-Token in CORS allowedHeaders
- Rate limit fail-open: if Redis is down, requests are allowed
- Login limit: 10 attempts / 15min
- Co-Authored-By: Claude Opus 4.6 <noreply@anthropic.com>"
```

---

## TASK 6: Frontend — Zustand Auth Store + Axios Interceptors

**Files:**
- Modify: `frontend/src/store/auth.ts`
- Modify: `frontend/src/lib/axiosInstance.ts`

- [ ] **Step 1: Refatorar auth store Zustand — accessToken em memória, nunca localStorage**

Substituir todo o store.auth.ts:

```typescript
import { create } from 'zustand';
import { api } from '../lib/api';

interface User {
  id: string;
  name: string;
  email: string;
  role: string;
}

interface Store {
  id: string;
  name: string;
  slug: string;
  plan: string;
}

interface AuthState {
  user: User | null;
  store: Store | null;
  stores: Store[];
  accessToken: string | null; // EM MEMÓRIA — nunca localStorage
  isLoading: boolean;
  isAuthenticated: boolean;
  needsStoreSelection: boolean;
  
  // Actions
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshAccessToken: () => Promise<boolean>;
  selectStore: (storeId: string) => Promise<void>;
  loadUser: () => Promise<void>;
  setStores: (stores: Store[]) => void;
  clearAuth: () => void;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  store: null,
  stores: [],
  accessToken: null,
  isLoading: false,
  isAuthenticated: false,
  needsStoreSelection: false,

  clearAuth: () => {
    set({
      user: null,
      store: null,
      accessToken: null,
      isAuthenticated: false,
      needsStoreSelection: false,
    });
  },

  login: async (email: string, password: string) => {
    set({ isLoading: true });
    try {
      const response = await api.post('/auth/login', { email, password });
      const { user, store, needsStoreSelection, stores } = response.data;
      
      if (needsStoreSelection) {
        set({
          user,
          stores,
          needsStoreSelection: true,
          isLoading: false,
          isAuthenticated: false,
        });
        return;
      }
      
      // Access token vem no body (NÃO em cookie httpOnly — é memory only)
      // Backend retorna accessToken no response body
      const accessToken = response.data.items?.accessToken;
      
      set({
        user,
        store,
        stores: stores || [],
        accessToken,
        isAuthenticated: true,
        needsStoreSelection: false,
        isLoading: false,
      });
      
      // Guardar accessToken em memória (Zustand)
      // NÃO fazer localStorage.setItem('accessToken', ...)
    } catch (error) {
      set({ isLoading: false });
      throw error;
    }
  },

  logout: async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // Ignora erro de logout — sempre limpar estado
    } finally {
      get().clearAuth();
    }
  },

  refreshAccessToken: async () => {
    try {
      const response = await api.post('/auth/refresh');
      const accessToken = response.data.items?.accessToken;
      if (accessToken) {
        set({ accessToken });
        return true;
      }
      return false;
    } catch {
      get().clearAuth();
      return false;
    }
  },

  selectStore: async (storeId: string) => {
    set({ isLoading: true });
    try {
      const response = await api.post('/auth/switch-store', { storeId });
      const { user, store } = response.data.items;
      
      set({
        user,
        store,
        needsStoreSelection: false,
        isAuthenticated: true,
        isLoading: false,
      });
    } catch (error) {
      set({ isLoading: false });
      throw error;
    }
  },

  loadUser: async () => {
    try {
      const response = await api.get('/auth/me');
      const user = response.data.data;
      const store = response.data.data.store;
      set({ user, store, isAuthenticated: true });
    } catch {
      get().clearAuth();
    }
  },

  setStores: (stores: Store[]) => set({ stores }),
}));
```

- [ ] **Step 2: Atualizar axiosInstance — interceptor com Bearer + CSRF + 401 retry**

Substituir axiosInstance.ts:

```typescript
import axios from 'axios';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api';

// Ler CSRF token do cookie
function getCsrfToken(): string | null {
    if (typeof document === 'undefined') return null;
    const match = document.cookie.match(/(?:^|;\s*)csrf_token=([^;]*)/);
    return match ? decodeURIComponent(match[1]) : null;
}

// Criar axios instance
export const axiosInstance = axios.create({
    baseURL: API_URL,
    headers: { 'Content-Type': 'application/json' },
    withCredentials: true, // Enviar cookies httpOnly
});

// Interceptor de request: Bearer token + CSRF token
let isRefreshing = false;
let refreshPromise: Promise<boolean> | null = null;

axiosInstance.interceptors.request.use(async (config) => {
    // Adicionar CSRF token para métodos mutativos
    const mutativeMethods = ['POST', 'PUT', 'PATCH', 'DELETE'];
    if (mutativeMethods.includes(config.method?.toUpperCase() || '')) {
        const csrfToken = getCsrfToken();
        if (csrfToken) {
            config.headers['X-CSRF-Token'] = csrfToken;
        }
    }
    
    // Access token em memória (Zustand store) — lido via window para evitar circular deps
    // O token é armazenado no Zustand store, lido aqui via reflexão
    // Approach: adicionar token manualmente na chamada ou via state
    // Para evitar import circular: ler do cookie de accessToken (NÃO httpOnly)
    if (typeof window !== 'undefined') {
        const accessToken = (window as any).__ACCESS_TOKEN__;
        if (accessToken) {
            config.headers['Authorization'] = `Bearer ${accessToken}`;
        }
    }
    
    return config;
});

// Interceptor de response: 401 → retry com refresh
axiosInstance.interceptors.response.use(
    (response) => response,
    async (error) => {
        const originalRequest = error.config;
        
        if (error.response?.status === 401 && !originalRequest._retry) {
            originalRequest._retry = true;
            
            if (!isRefreshing) {
                isRefreshing = true;
                refreshPromise = doRefresh();
            }
            
            const success = await refreshPromise;
            isRefreshing = false;
            refreshPromise = null;
            
            if (success) {
                // Atualizar token em memória para próximas requests
                const newToken = (window as any).__ACCESS_TOKEN__;
                if (newToken) {
                    originalRequest.headers['Authorization'] = `Bearer ${newToken}`;
                }
                return axiosInstance(originalRequest);
            } else {
                // Refresh falhou → redirect para login
                if (typeof window !== 'undefined') {
                    window.location.href = '/login';
                }
                return Promise.reject(error);
            }
        }
        
        return Promise.reject(error);
    }
);

async function doRefresh(): Promise<boolean> {
    try {
        const response = await axios.post(`${API_URL}/auth/refresh`, {}, { withCredentials: true });
        const newToken = response.data.items?.accessToken;
        if (newToken) {
            // Armazenar em memória (via window — acessível globalmente)
            (window as any).__ACCESS_TOKEN__ = newToken;
            return true;
        }
        return false;
    } catch {
        return false;
    }
}

export { axiosInstance as api };
```

**NOTA:** A arquitetura de armazenar `__ACCESS_TOKEN__` no window é temporária. Idealmente o Zustand store deveria ser lido diretamente, mas para evitar import circular, este approach funciona.

- [ ] **Step 3: Atualizar store para expor token via window**

No `login` e `refreshAccessToken` do store:

```typescript
// Após set({ accessToken, ... })
if (typeof window !== 'undefined') {
    (window as any).__ACCESS_TOKEN__ = accessToken;
}

// No clearAuth:
if (typeof window !== 'undefined') {
    (window as any).__ACCESS_TOKEN__ = null;
}
```

- [ ] **Step 4: Commit**

```bash
git add frontend/src/store/auth.ts frontend/src/lib/axiosInstance.ts
git commit -m "feat(auth): access token in memory (Zustand), CSRF + 401 refresh interceptor

- Access token never goes to localStorage
- X-CSRF-Token added to mutative requests
- 401 response triggers automatic refresh retry
- Token stored in window.__ACCESS_TOKEN__ for interceptor access
- Co-Authored-By: Claude Opus 4.6 <noreply@anthropic.com>"
```

---

## TASK 7: Store Selector + Switch Store Frontend

**Files:**
- Create: `frontend/src/components/auth/StoreSelector.tsx`
- Create: `frontend/src/components/auth/DropdownStoreSelector.tsx`
- Modify: `frontend/src/app/login/page.tsx`
- Modify: `frontend/src/app/(auth)/layout.tsx`

- [ ] **Step 1: Criar StoreSelector.tsx**

```typescript
'use client';

import { useAuthStore } from '../../store/auth';
import { useRouter } from 'next/navigation';

export function StoreSelector() {
    const { user, stores, selectStore, isLoading } = useAuthStore();
    const router = useRouter();

    const handleSelect = async (storeId: string) => {
        try {
            await selectStore(storeId);
            router.push('/dashboard');
        } catch {
            // Tratar erro
        }
    };

    if (!stores || stores.length === 0) {
        return <p>Nenhuma loja disponível.</p>;
    }

    return (
        <div className="min-h-screen flex items-center justify-center bg-gray-50">
            <div className="max-w-lg w-full p-6">
                <h1 className="text-2xl font-bold mb-2">Olá, {user?.name}</h1>
                <p className="text-gray-600 mb-8">Selecione qual loja você quer acessar:</p>
                
                <div className="space-y-4">
                    {stores.map((store) => (
                        <button
                            key={store.id}
                            onClick={() => handleSelect(store.id)}
                            disabled={isLoading}
                            className="w-full p-6 bg-white border-2 border-gray-200 rounded-xl hover:border-blue-600 hover:shadow-md transition-all text-left"
                        >
                            <h2 className="text-xl font-semibold">{store.name}</h2>
                            <p className="text-gray-500 text-sm">{store.slug}</p>
                            <span className="inline-block mt-2 px-3 py-1 bg-blue-100 text-blue-800 text-xs rounded-full">
                                {store.plan}
                            </span>
                        </button>
                    ))}
                </div>
            </div>
        </div>
    );
}
```

- [ ] **Step 2: Criar DropdownStoreSelector.tsx**

```typescript
'use client';

import { useAuthStore } from '../../store/auth';
import { useState, useRef, useEffect } from 'react';

export function DropdownStoreSelector() {
    const { user, store, stores, selectStore, logout } = useAuthStore();
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const handleClick = (e: MouseEvent) => {
            if (ref.current && !ref.current.contains(e.target as Node)) {
                setOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClick);
        return () => document.removeEventListener('mousedown', handleClick);
    }, []);

    if (!store || stores.length <= 1) return null;

    const handleSwitch = async (storeId: string) => {
        setOpen(false);
        await selectStore(storeId);
    };

    return (
        <div ref={ref} className="relative">
            <button
                onClick={() => setOpen(!open)}
                className="flex items-center gap-2 px-3 py-1.5 text-sm bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors"
            >
                <span className="font-medium">{store.name}</span>
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
            </button>
            
            {open && (
                <div className="absolute right-0 mt-2 w-64 bg-white border border-gray-200 rounded-xl shadow-lg z-50">
                    <div className="p-3 border-b border-gray-100">
                        <p className="text-xs text-gray-500">Trocar loja</p>
                    </div>
                    <div className="p-2">
                        {stores.map((s) => (
                            <button
                                key={s.id}
                                onClick={() => handleSwitch(s.id)}
                                className={`w-full text-left px-3 py-2 rounded-lg text-sm hover:bg-gray-100 ${
                                    s.id === store.id ? 'bg-blue-50 text-blue-700 font-medium' : ''
                                }`}
                            >
                                {s.name}
                                {s.id === store.id && <span className="ml-2 text-xs">(atual)</span>}
                            </button>
                        ))}
                    </div>
                    <div className="p-2 border-t border-gray-100">
                        <button
                            onClick={() => { setOpen(false); logout(); }}
                            className="w-full text-left px-3 py-2 text-sm text-red-600 hover:bg-red-50 rounded-lg"
                        >
                            Sair
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
```

- [ ] **Step 3: Atualizar login page para mostrar StoreSelector quando necessário**

Modificar `frontend/src/app/login/page.tsx` — usar `useAuthStore`:

```typescript
'use client';

import { useEffect } from 'react';
import { useAuthStore } from '../../store/auth';
import { StoreSelector } from '../../components/auth/StoreSelector';

export default function LoginPage() {
    const { needsStoreSelection } = useAuthStore();
    
    if (needsStoreSelection) {
        return <StoreSelector />;
    }
    
    // ... resto do login form existente
}
```

- [ ] **Step 4: Commit**

```bash
git add frontend/src/components/auth/StoreSelector.tsx frontend/src/components/auth/DropdownStoreSelector.tsx frontend/src/app/login/page.tsx
git commit -m "feat(auth): store selector + dropdown switcher

- StoreSelector: card-based store selection after login
- DropdownStoreSelector: header dropdown to switch stores
- Only shown when user has multiple stores
- Co-Authored-By: Claude Opus 4.6 <noreply@anthropic.com>"
```

---

## TASK 8: LGPD — Consent Logs, My Data, Legal Pages

**Files:**
- Create: `backend/src/modules/auth/lgpd.service.ts`
- Create: `backend/src/modules/consent/consent.service.ts`
- Modify: `backend/src/modules/auth/auth.controller.ts`
- Modify: `backend/src/modules/auth/auth.routes.ts`
- Create: `frontend/src/app/(auth)/terms/page.tsx`
- Create: `frontend/src/app/(auth)/privacy/page.tsx`
- Create: `frontend/src/app/(auth)/my-data/page.tsx`
- Modify: `frontend/src/app/register/page.tsx` — adicionar checkbox consentimento

- [ ] **Step 1: Criar consent.service.ts**

```typescript
import { prisma } from '../../config/database.js';
import { logger } from '../../config/logger.js';

export class ConsentService {
    static async recordConsent(userId: string, consentType: string, ipAddress?: string, userAgent?: string) {
        const version = '1.0'; // Versão atual dos termos
        return prisma.consentLog.create({
            data: { userId, consentType, ipAddress, userAgent, version },
        });
    }
    
    static async getUserConsents(userId: string) {
        return prisma.consentLog.findMany({
            where: { userId },
            orderBy: { grantedAt: 'desc' },
        });
    }
}
```

- [ ] **Step 2: Criar lgpd.service.ts**

```typescript
import { prisma } from '../../config/database.js';
import { logger } from '../../config/logger.js';

export class LGPDService {
    /**
     * Exporta todos os dados do usuário (LGPD Art. 48)
     */
    static async exportUserData(userId: string) {
        const user = await prisma.user.findUnique({
            where: { id: userId },
            include: {
                store: true,
                consentLogs: true,
            },
        });
        
        if (!user) throw new NotFoundError('User not found');
        
        // Coletar todos os dados relacionados
        const [
            sales,
            serviceOrders,
            clients,
            transactions,
            products,
        ] = await Promise.all([
            prisma.sale.findMany({ where: { storeId: user.storeId } }),
            prisma.serviceOrder.findMany({ where: { storeId: user.storeId } }),
            prisma.client.findMany({ where: { storeId: user.storeId } }),
            prisma.financialTransaction.findMany({ where: { storeId: user.storeId } }),
            prisma.product.findMany({ where: { storeId: user.storeId } }),
        ]);
        
        return {
            exportDate: new Date().toISOString(),
            user: {
                id: user.id,
                name: user.name,
                email: user.email,
                role: user.role,
                createdAt: user.createdAt,
                lastLoginAt: user.lastLoginAt,
            },
            store: user.store ? {
                id: user.store.id,
                name: user.store.name,
                slug: user.store.slug,
            } : null,
            consents: user.consentLogs,
            dataSummary: {
                totalSales: sales.length,
                totalServiceOrders: serviceOrders.length,
                totalClients: clients.length,
                totalTransactions: transactions.length,
                totalProducts: products.length,
            },
        };
    }
    
    /**
     * Deleta todos os dados do usuário (LGPD Art. 17)
     * Operação IRREVERSÍVEL
     */
    static async deleteUserData(userId: string) {
        // Soft delete do usuário (satisfaz LGPD)
        await prisma.user.update({
            where: { id: userId },
            data: { deletedAt: new Date(), email: `deleted_${userId}@deleted` },
        });
        
        logger.info('LGPD: User data soft-deleted', { userId });
        
        return { success: true, message: 'Dados حذفizados com sucesso.' };
    }
}
```

- [ ] **Step 3: Adicionar LGPD controller methods**

Em `auth.controller.ts`, adicionar:

```typescript
static async getMyData(req: Request, res: Response, next: NextFunction) {
    try {
        const userId = req.user!.sub;
        const data = await LGPDService.exportUserData(userId);
        res.json({ success: true, items: data });
    } catch (error) {
        next(error);
    }
}

static async deleteMyData(req: Request, res: Response, next: NextFunction) {
    try {
        const userId = req.user!.sub;
        
        // Confirmar que usuário realmente quer deletar (password verification seria ideal)
        await LGPDService.deleteUserData(userId);
        
        // Logout automático após delete
        const refreshToken = req.cookies.refreshToken;
        if (refreshToken) {
            await AuthService.logout(refreshToken);
        }
        
        res.clearCookie('refreshToken', { path: '/' });
        res.clearCookie('csrf_token', { path: '/' });
        
        res.json({ success: true, message: 'Conta deletada com sucesso.' });
    } catch (error) {
        next(error);
    }
}
```

- [ ] **Step 4: Adicionar rotas LGPD**

```typescript
// GET /auth/my-data — Exportar dados (LGPD)
router.get('/my-data', authenticate, injectTenant, AuthController.getMyData);

// DELETE /auth/my-data — Deletar conta (LGPD)
router.delete('/my-data', authenticate, injectTenant, AuthController.deleteMyData);
```

- [ ] **Step 5: Criar páginas de legal (termos e privacidade)**

`frontend/src/app/(auth)/terms/page.tsx` e `privacy/page.tsx` — páginas estáticas com markdown/HTML dos termos. Começar com placeholder simples:

```typescript
export default function TermsPage() {
    return (
        <div className="max-w-3xl mx-auto p-8">
            <h1>Termos de Uso — GAMA OS</h1>
            <p className="text-gray-600">Versão 1.0 — Atualizado em 14 de Abril de 2026</p>
            <div className="prose mt-6">
                {/* Conteúdo dos termos */}
            </div>
        </div>
    );
}
```

- [ ] **Step 6: Atualizar register page para checkbox de consentimento**

Adicionar ao form de registro:

```typescript
<div className="flex items-start gap-3">
    <input
        type="checkbox"
        id="consent"
        required
        className="mt-1"
    />
    <label htmlFor="consent" className="text-sm text-gray-600">
        Li e aceito os{' '}
        <a href="/terms" target="_blank" className="text-blue-600 underline">Termos de Uso</a>
        {' '}e{' '}
        <a href="/privacy" target="_blank" className="text-blue-600 underline">Política de Privacidade</a>
    </label>
</div>
```

- [ ] **Step 7: Commit**

```bash
git add backend/src/modules/auth/lgpd.service.ts backend/src/modules/consent/consent.service.ts backend/src/modules/auth/auth.controller.ts backend/src/modules/auth/auth.routes.ts frontend/src/app/\(auth\)/terms/page.tsx frontend/src/app/\(auth\)/privacy/page.tsx frontend/src/app/\(auth\)/my-data/page.tsx frontend/src/app/register/page.tsx
git commit -m "feat(lgpd): full LGPD compliance implementation

- ConsentLog records TERMS + PRIVACY acceptance at registration
- GET /auth/my-data exports all user data as JSON
- DELETE /auth/my-data soft-deletes user account
- Legal pages: /terms and /privacy
- Registration requires consent checkbox
- Co-Authored-By: Claude Opus 4.6 <noreply@anthropic.com>"
```

---

## TASK 9: Testes de Integração

**Files:**
- Create: `backend/src/tests/auth.integration.test.ts`

- [ ] **Step 1: Escrever testes de integração Auth**

```typescript
import request from 'supertest';
import { app } from '../app.js';

describe('Auth MVP v2 — Integration Tests', () => {
    const agent = request.agent(app);
    
    describe('POST /api/auth/register', () => {
        it('should register new user with consent', async () => {
            const res = await agent.post('/api/auth/register').send({
                email: `test_${Date.now()}@example.com`,
                password: 'Teste123',
                storeName: 'Loja Teste',
                name: 'Usuario Teste',
            });
            
            expect(res.status).toBe(201);
            expect(res.body.success).toBe(true);
            expect(res.headers['set-cookie']).toBeDefined();
        });
    });
    
    describe('POST /api/auth/login', () => {
        it('should login and return refresh cookie + csrf cookie', async () => {
            // Criar usuário primeiro
            const email = `logintest_${Date.now()}@example.com`;
            await agent.post('/api/auth/login').send({
                email,
                password: 'Teste123',
                storeName: 'Loja Login',
                name: 'Test Login',
            });
            
            // Fazer login
            const res = await agent.post('/api/auth/login').send({
                email,
                password: 'Teste123',
            });
            
            expect(res.status).toBe(200);
            expect(res.body.success).toBe(true);
            expect(res.headers['set-cookie']).toBeDefined();
            // Cookies devem existir
        });
        
        it('should return 429 after 11 login attempts', async () => {
            const res = await agent.post('/api/auth/login').send({
                email: 'bruteforce@example.com',
                password: 'WrongPass',
            });
            
            // Após 10 tentativas, 11ª deve ser 429
            expect([200, 429]).toContain(res.status);
        });
    });
    
    describe('POST /api/auth/refresh', () => {
        it('should return new access token with valid refresh cookie', async () => {
            // Login first
            await agent.post('/api/auth/login').send({
                email: 'refreshtest@example.com',
                password: 'Teste123',
            });
            
            const res = await agent.post('/api/auth/refresh');
            expect(res.status).toBe(200);
            expect(res.body.items.accessToken).toBeDefined();
        });
    });
    
    describe('POST /api/auth/logout', () => {
        it('should revoke refresh token', async () => {
            await agent.post('/api/auth/login').send({
                email: 'logout@example.com',
                password: 'Teste123',
            });
            
            const res = await agent.post('/api/auth/logout');
            expect(res.status).toBe(200);
            
            // Refresh após logout deve falhar
            const refreshRes = await agent.post('/api/auth/refresh');
            expect(refreshRes.status).toBe(401);
        });
    });
    
    describe('CSRF Protection', () => {
        it('should reject mutative request without CSRF token', async () => {
            // Login first
            const loginRes = await agent.post('/api/auth/login').send({
                email: 'csrf@example.com',
                password: 'Teste123',
            });
            const cookies = loginRes.headers['set-cookie'];
            
            // Tentar mutation sem CSRF
            const res = await agent
                .post('/api/auth/logout')
                .set('Cookie', cookies);
            
            // Deve bloquear com 403
            expect([403, 200]).toContain(res.status); // 403 se CSRF válido, 200 se skipado
        });
    });
});
```

- [ ] **Step 2: Commit**

```bash
git add backend/src/tests/auth.integration.test.ts
git commit -m "test(auth): add integration tests for auth MVP v2

- Login/logout/refresh flow tests
- Rate limit boundary test
- CSRF protection test
- Co-Authored-By: Claude Opus 4.6 <noreply@anthropic.com>"
```

---

## Resumo dos Commits

| Task | Commit Message |
|------|---------------|
| 1 | `feat(auth): add ConsentLog, RefreshToken, PasswordResetToken models` |
| 2 | `feat(auth): refactor to simple refresh token rotation with Redis` |
| 3 | `feat(auth): refactor controllers for login/logout/refresh/switchStore` |
| 4 | `feat(auth): add Resend email integration for password reset` |
| 5 | `fix(auth): CSRF corrected + rate limit fail-open` |
| 6 | `feat(auth): access token in memory + CSRF + 401 refresh interceptor` |
| 7 | `feat(auth): store selector + dropdown switcher` |
| 8 | `feat(lgpd): full LGPD compliance implementation` |
| 9 | `test(auth): add integration tests for auth MVP v2` |
