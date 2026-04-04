# GAMA OS — Módulo 1: Trial + Cadastro — Design

**Versão:** 1.0
**Data:** 2026-04-04
**Status:** Aprovado
**Próximo passo:** Plano de implementação

---

## 1. Visão Geral

Sistema de cadastro de trial de 14 dias com confirmação obrigatória de e-mail. Este é o primeiro módulo da FASE 0 (Fundação Comercial) do GAMA OS.

### Premissas
- Objetivo: 100% segurança, zero pressa
- Abordagem: módulos completos um a um
- E-mail: confirmação obrigatória (sem isso, usuário não acessa)
- UTMs: capturados e armazenados no TrialLead E na Store
- Cupom: validado ao submeter, não bloqueia se inválido
- Comunicação: e-mail via console (estrutura pronta para Resend)
- Sem limites de trial por enquanto

---

## 2. Schema do Banco de Dados

### 2.1 Novo Modelo: TrialLead

```prisma
model TrialLead {
  id              String   @id @default(cuid())
  storeId         String   @unique
  store           Store    @relation(fields: [storeId], references: [id])

  name            String
  whatsapp        String
  email           String
  storeName       String
  city            String
  state           String
  howFound        String   // canal de aquisição
  businessType    String
  technicianCount String?

  couponCode      String?
  couponId        String?
  affiliateId    String?

  utmSource       String?
  utmMedium       String?
  utmCampaign     String?
  utmContent      String?

  ipAddress       String?
  userAgent       String?

  confirmationToken String? // UUID v4, para confirmação de e-mail
  tokenExpiresAt   DateTime? // 24h após criação

  trialStartedAt  DateTime  @default(now())
  trialEndsAt     DateTime
  trialStatus     TrialStatus @default(PENDING)

  emailConfirmedAt DateTime?

  onboardingCompleted Boolean @default(false)

  osCreatedCount    Int @default(0)
  productsCreated   Int @default(0)

  notes           String?
  isVip           Boolean @default(false)

  createdAt       DateTime @default(now())
  updatedAt       DateTime @updatedAt
}

enum TrialStatus {
  PENDING     // Cadastrou, email não confirmado
  ACTIVE      // Email confirmado, trial em vigor
  EXPIRED     // Trial venceu
  CONVERTED   // Virou assinante
  CANCELLED   // Cancelou
}
```

### 2.2 Alterações no Modelo Store

```prisma
model Store {
  // ... campos existentes ...

  // Novos campos para trial
  utmSource       String?
  utmMedium       String?
  utmCampaign     String?
  utmContent      String?

  trialStatus     TrialStatus @default(PENDING)
  trialStartedAt  DateTime?
  trialEndsAt     DateTime?

  trialLead       TrialLead?
}
```

### 2.3 Indizes

```prisma
@@index([email])
@@index([trialStatus])
@@index([couponCode])
@@index([affiliateId])
@@index([createdAt])
```

---

## 3. Fluxo de Cadastro

```
Usuário acessa /cadastro
        ↓
Preenche formulário + UTMs na query string (ex: ?utm_source=instagram)
        ↓
Clica em "Criar conta"
        ↓
TrialService.createTrial() executa em transação:
  1. Valida e-mail único
  2. Cria Store (trialStatus=PENDING, UTMs salvos)
  3. Cria User OWNER com senha hasheada (bcrypt, 10 rounds)
  4. Cria TrialLead (confirmationToken=UUID, tokenExpiresAt=now+24h)
  5. Gera emailService.sendConfirmationEmail() (console.log)
        ↓
Sucesso → Redireciona para /cadastro/confirmar-email
        ↓
Usuário recebe e-mail (console) com link: /cadastro/confirmar/{token}
        ↓
Usuário clica no link
        ↓
GET /cadastro/confirmar/[token]
        ↓
TrialService.confirmEmail(token):
  - Busca TrialLead por token
  - Valida: token existe E não expirou
  - Atualiza: emailConfirmedAt = now, trialStatus = ACTIVE
  - Atualiza Store: trialStatus = ACTIVE, trialStartedAt = now, trialEndsAt = now + 14 dias
        ↓
Sucesso → Redireciona para /onboarding
```

---

## 4. Validações

### 4.1 Campos do Formulário

| Campo | Obrigatório | Validação |
|-------|-------------|-----------|
| Nome completo | Sim | min 3 caracteres |
| WhatsApp | Sim | Formato BR (máscara), min 10 dígitos, apenas números |
| E-mail | Sim | Formato válido, único no banco |
| Nome da loja | Sim | min 3 caracteres |
| Cidade | Sim | - |
| Estado | Sim | Select com 27 opções |
| Como conheceu | Sim | Select |
| Tipo de negócio | Sim | Select |
| Técnicos | Não | Número opcional |
| Cupom | Não | Validado ao submeter (se existir) |

### 4.2 Validação de E-mail Duplicado

- Busca User WHERE email = input AND deletedAt IS NULL
- Se encontrar → erro 409: "Já existe conta com este e-mail"

### 4.3 Validação de Cupom

- Se campo cupom vazio → ignora
- Se preenchido → valida existência na tabela Coupon (futuro)
- Cupom inválido ou inativo → **não bloqueia**, apenas não vincula

---

## 5. Segurança

| Ponto | Implementação |
|-------|--------------|
| Senha do usuário | bcrypt, 10 rounds, min 8 caracteres |
| Token de confirmação | UUID v4 (cryptographically random) |
| Expiração do token | 24 horas |
| Rate limiting | 5 cadastros/IP/15min (usa `loginLimiter` existente) |
| IP e User Agent | Gravados no TrialLead |
| UTMs | Capturados de `req.query`, salvos em TrialLead E Store |
| E-mail único | Validado no banco antes de criar |

---

## 6. Middleware de Acesso

### 6.1 Arquivo: `src/middleware/trial-guard.ts`

Executa em **toda rota autenticada**, exceto:
- `/cadastro/*`
- `/auth/*`
- `/api/public/*`
- `/onboarding/*`

### 6.2 Lógica

```typescript
// 1. PENDING → email não confirmado
if (store.trialStatus === 'PENDING') {
  return res.status(403).json({
    code: 'EMAIL_NOT_CONFIRMED',
    message: 'Confirme seu e-mail para acessar o sistema.'
  });
}

// 2. EXPIRED → trial venceu
if (store.trialStatus === 'EXPIRED') {
  return res.status(403).json({
    code: 'TRIAL_EXPIRED',
    message: 'Seu período de teste encerrou.'
  });
}

// 3. CANCELLED → conta cancelada
if (store.trialStatus === 'CANCELLED') {
  return res.status(403).json({
    code: 'ACCOUNT_CANCELLED',
    message: 'Conta cancelada.'
  });
}

// 4. CONVERTED → OK, usuário é assinante
// Não faz nada, deixa passar
```

### 6.3 Frontend Interceptors

```typescript
// No axios interceptor ou middleware do Next.js
if (error.response?.status === 403) {
  const code = error.response.data.code;
  switch (code) {
    case 'EMAIL_NOT_CONFIRMED':
      router.push('/cadastro/confirmar-email');
      break;
    case 'TRIAL_EXPIRED':
      router.push('/planos');
      break;
    case 'ACCOUNT_CANCELLED':
      router.push('/cadastro');
      break;
  }
}
```

---

## 7. E-mail de Confirmação

### 7.1 Serviço

Arquivo: `src/services/email.service.ts`

```typescript
interface EmailOptions {
  to: string;
  subject: string;
  html: string;
}

class EmailService {
  // Por enquanto: console.log
  // Quando Resend configurado: usa Resend API
  async send(options: EmailOptions): Promise<void> {
    if (process.env.EMAIL_PROVIDER === 'resend') {
      // Usa Resend
    } else {
      console.log('[EMAIL]', options);
    }
  }

  async sendConfirmationEmail(to: string, name: string, token: string): Promise<void> {
    const confirmUrl = `${env.PUBLIC_WEB_URL}/cadastro/confirmar/${token}`;
    await this.send({
      to,
      subject: 'Confirme seu cadastro no GAMA OS',
      html: `
        <p>Olá ${name}!</p>
        <p>Você iniciou seu trial de 14 dias no GAMA OS.</p>
        <p>Para ativar sua conta, clique aqui:</p>
        <a href="${confirmUrl}">${confirmUrl}</a>
        <p>Seu link expira em 24 horas.</p>
      `
    });
  }
}

export const emailService = new EmailService();
```

---

## 8. Estrutura de Arquivos

### Backend
```
backend/
  prisma/
    migrations/
      202604040000_trial_system/
        migration.sql

  src/
    modules/
      trial/
        trial.service.ts        # Lógica principal
        trial.controller.ts    # Endpoints
        trial.routes.ts         # Rotas
        trial.schemas.ts        # Validação Zod

    middleware/
      trial-guard.ts           # Verificação de status

    services/
      email.service.ts         # Serviço de e-mail (console/Resend)
      confirmation-token.service.ts  # Geração de tokens

    config/
      plans.ts                # Definição dos planos (futuro)

    types/
      index.ts                # Adicionar TrialStatus
```

### Frontend
```
frontend/
  src/
    app/
      (public)/
        cadastro/
          page.tsx            # Formulário
          confirmar-email/
            page.tsx          # Tela "confira seu email"
          confirmar/
            [token]/
              page.tsx        # Confirmação por token

    hooks/
      useTrial.ts             # Hook para status do trial

    lib/
      trial.ts                # Utilitários
```

---

## 9. API Endpoints

### POST /api/trial/register
**Público** — sem auth necessária

**Body:**
```json
{
  "name": "João Silva",
  "whatsapp": "11999887766",
  "email": "joao@email.com",
  "storeName": "Assistência do João",
  "city": "São Paulo",
  "state": "SP",
  "howFound": "instagram",
  "businessType": "assistência_celulares",
  "technicianCount": "2",
  "couponCode": "PROMO20"
}
```

**Response 201:**
```json
{
  "success": true,
  "message": "Conta criada. Confirme seu e-mail para continuar."
}
```

**Errors:**
- 409: "E-mail já cadastrado"
- 422: Validation errors
- 429: Rate limit exceeded

### GET /api/trial/confirm/:token
**Público**

**Response 302:** Redirect to /onboarding

**Error 400:** "Link inválido ou expirado"

### POST /api/trial/resend-confirmation
**Público** — rate limited

**Body:**
```json
{
  "email": "joao@email.com"
}
```

---

## 10. O que NÃO está neste módulo

- Sistema de cupons (Módulo 3 da FASE 0)
- Cron jobs de notificação (D+3, D+7, etc.)
- WhatsApp real (Evolution API)
- Limites de trial (50 OS, 100 produtos)
- Painel de leads (Módulo 2)
- Onboarding guiado (Módulo 3)
- Asaas/pagamentos (Módulo 4)

---

## 11. Critérios de Aceitação

- [ ] Cadastro com dados válidos cria Store + User + TrialLead
- [ ] E-mail duplicado retorna erro 409
- [ ] Cupom inválido não bloqueia cadastro
- [ ] UTMs são capturados e salvos
- [ ] E-mail de confirmação é gerado (console)
- [ ] Link de confirmação expira em 24h
- [ ] Confirmação atualiza status para ACTIVE
- [ ] Middleware bloqueia acesso com status PENDING
- [ ] Rate limiting funciona (5/15min)
- [ ] Frontend redireciona corretamente baseado no código de erro

---

*Documento gerado via brainstorming skill — GAMA OS*
