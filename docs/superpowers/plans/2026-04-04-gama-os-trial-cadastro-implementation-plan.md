# Trial + Cadastro — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sistema de cadastro de trial de 14 dias com confirmação obrigatória de e-mail — primeiro módulo da FASE 0.

**Architecture:** Transação atômica cria Store + User + TrialLead. Middleware trial-guard intercepta requisições autenticadas. E-mail via console (estrutura pronta para Resend).

**Tech Stack:** Prisma, Express, TypeScript, Zod, bcrypt, Next.js 14 (App Router)

---

## File Structure

### Backend — novos arquivos
```
backend/
  prisma/migrations/202604040000_trial_system/
    migration.sql

  src/
    modules/trial/
      trial.service.ts        # Lógica: createTrial, confirmEmail, resendConfirmation
      trial.controller.ts    # Endpoints REST
      trial.routes.ts         # Router com publicLimiter
      trial.schemas.ts        # Zod schemas

    middleware/
      trial-guard.ts         # Verifica PENDING/EXPIRED/CANCELLED em toda rota auth

    services/
      email.service.ts        # console.log (futuro: Resend)

    config/
      plans.ts               # Definição dos planos (vazio por enquanto)
```

### Frontend — novas páginas
```
frontend/
  src/
    app/(public)/cadastro/
      page.tsx               # Formulário de cadastro
      confirmar-email/
        page.tsx             # Tela "confira seu email"
      confirmar/
        [token]/
          page.tsx           # Confirmação por token

    hooks/
      useTrial.ts            # Hook para status

    lib/
      trial.ts               # Utilitários
```

---

## Task 1: Prisma Migration — Criar TrialLead + campos em Store

**Files:**
- Create: `backend/prisma/migrations/202604040000_trial_system/migration.sql`

- [ ] **Step 1: Create migration file**

```sql
-- 1. Criar enum TrialStatus
CREATE TYPE "TrialStatus" AS ENUM ('PENDING', 'ACTIVE', 'EXPIRED', 'CONVERTED', 'CANCELLED');

-- 2. Adicionar campos em Store
ALTER TABLE "Store" ADD COLUMN "utmSource" TEXT;
ALTER TABLE "Store" ADD COLUMN "utmMedium" TEXT;
ALTER TABLE "Store" ADD COLUMN "utmCampaign" TEXT;
ALTER TABLE "Store" ADD COLUMN "utmContent" TEXT;
ALTER TABLE "Store" ADD COLUMN "trialStatus" "TrialStatus" NOT NULL DEFAULT 'PENDING';
ALTER TABLE "Store" ADD COLUMN "trialStartedAt" TIMESTAMP;
ALTER TABLE "Store" ADD COLUMN "trialEndsAt" TIMESTAMP;

-- 3. Criar tabela TrialLead
CREATE TABLE "TrialLead" (
  "id" TEXT NOT NULL DEFAULT gen_random_uuid()::text,
  "storeId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "whatsapp" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "storeName" TEXT NOT NULL,
  "city" TEXT NOT NULL,
  "state" TEXT NOT NULL,
  "howFound" TEXT NOT NULL,
  "businessType" TEXT NOT NULL,
  "technicianCount" TEXT,
  "couponCode" TEXT,
  "couponId" TEXT,
  "affiliateId" TEXT,
  "utmSource" TEXT,
  "utmMedium" TEXT,
  "utmCampaign" TEXT,
  "utmContent" TEXT,
  "ipAddress" TEXT,
  "userAgent" TEXT,
  "confirmationToken" TEXT,
  "tokenExpiresAt" TIMESTAMP,
  "trialStartedAt" TIMESTAMP NOT NULL DEFAULT NOW(),
  "trialEndsAt" TIMESTAMP NOT NULL,
  "trialStatus" "TrialStatus" NOT NULL DEFAULT 'PENDING',
  "emailConfirmedAt" TIMESTAMP,
  "onboardingCompleted" BOOLEAN NOT NULL DEFAULT false,
  "osCreatedCount" INTEGER NOT NULL DEFAULT 0,
  "productsCreated" INTEGER NOT NULL DEFAULT 0,
  "notes" TEXT,
  "isVip" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMP NOT NULL DEFAULT NOW(),
  CONSTRAINT "TrialLead_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "TrialLead_storeId_key" UNIQUE ("storeId"),
  CONSTRAINT "TrialLead_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- 4. Índices
CREATE INDEX "TrialLead_email_idx" ON "TrialLead"("email");
CREATE INDEX "TrialLead_trialStatus_idx" ON "TrialLead"("trialStatus");
CREATE INDEX "TrialLead_couponCode_idx" ON "TrialLead"("couponCode");
CREATE INDEX "TrialLead_affiliateId_idx" ON "TrialLead"("affiliateId");
CREATE INDEX "TrialLead_createdAt_idx" ON "TrialLead"("createdAt");

-- 5. Adicionar relation em Store (após TrialLead existir)
ALTER TABLE "TrialLead" ADD CONSTRAINT "TrialLead_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE;
```

- [ ] **Step 2: Run migration**

```bash
cd /Users/gama/Desktop/Sistema/backend
npx prisma migrate dev --name 202604040000_trial_system
```

Expected: Migration applied successfully

- [ ] **Step 3: Commit**

```bash
git add backend/prisma/migrations/202604040000_trial_system/
git commit -m "feat(trial): add TrialLead model and Store trial fields"
```

---

## Task 2: Types e Configs — TrialStatus enum + plans.ts

**Files:**
- Create: `backend/src/types/trial.ts`
- Modify: `backend/src/types/index.ts` (add export)

- [ ] **Step 1: Create types file**

```typescript
// backend/src/types/trial.ts
export enum TrialStatus {
  PENDING = 'PENDING',
  ACTIVE = 'ACTIVE',
  EXPIRED = 'EXPIRED',
  CONVERTED = 'CONVERTED',
  CANCELLED = 'CANCELLED',
}

export interface TrialLead {
  id: string;
  storeId: string;
  name: string;
  whatsapp: string;
  email: string;
  storeName: string;
  city: string;
  state: string;
  howFound: string;
  businessType: string;
  technicianCount?: string;
  couponCode?: string;
  couponId?: string;
  affiliateId?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmContent?: string;
  ipAddress?: string;
  userAgent?: string;
  confirmationToken?: string;
  tokenExpiresAt?: Date;
  trialStartedAt: Date;
  trialEndsAt: Date;
  trialStatus: TrialStatus;
  emailConfirmedAt?: Date;
  onboardingCompleted: boolean;
  osCreatedCount: number;
  productsCreated: number;
  notes?: string;
  isVip: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateTrialInput {
  name: string;
  whatsapp: string;
  email: string;
  storeName: string;
  city: string;
  state: string;
  howFound: string;
  businessType: string;
  technicianCount?: string;
  couponCode?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmContent?: string;
  ipAddress?: string;
  userAgent?: string;
  password: string;
}
```

- [ ] **Step 2: Update types index**

Add to `backend/src/types/index.ts`:
```typescript
export { TrialStatus } from './trial.js';
export type { TrialLead, CreateTrialInput } from './trial.js';
```

- [ ] **Step 3: Create plans config (empty for now)**

```typescript
// backend/src/config/plans.ts
// Plans configuration — to be implemented in Module 4 (Asaas integration)
export const PLANS = {
  STARTER: {
    name: 'Starter',
    monthly: 9700,   // cents
    yearly: 93120,
    maxUsers: 2,
    features: ['os', 'pdv_basic', 'finance_basic', 'stock', 'clients'],
  },
  PROFESSIONAL: {
    name: 'Profissional',
    monthly: 19700,
    yearly: 189120,
    maxUsers: 5,
    features: ['os', 'pdv', 'finance', 'stock', 'clients', 'reports', 'commissions', 'crm'],
  },
  BUSINESS: {
    name: 'Business',
    monthly: 39700,
    yearly: 381120,
    maxUsers: 999,
    features: ['all', 'multi_store', 'api_access', 'priority_support'],
  },
};

export const TRIAL_DAYS = 14;
export const TRIAL_OS_LIMIT = null; // not implemented yet
export const TRIAL_PRODUCTS_LIMIT = null; // not implemented yet
```

- [ ] **Step 4: Commit**

```bash
git add backend/src/types/trial.ts backend/src/types/index.ts backend/src/config/plans.ts
git commit -m "feat(trial): add TrialStatus types and plans config"
```

---

## Task 3: EmailService — console email sender

**Files:**
- Create: `backend/src/services/email.service.ts`

- [ ] **Step 1: Create email service**

```typescript
// backend/src/services/email.service.ts
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

interface EmailOptions {
  to: string;
  subject: string;
  html: string;
}

export class EmailService {
  private provider: 'console' | 'resend';

  constructor() {
    this.provider = process.env.EMAIL_PROVIDER === 'resend' ? 'resend' : 'console';
  }

  async send(options: EmailOptions): Promise<void> {
    if (this.provider === 'resend') {
      await this.sendViaResend(options);
    } else {
      this.sendViaConsole(options);
    }
  }

  private sendViaConsole(options: EmailOptions): void {
    logger.info('[EMAIL] Mock email sent', {
      to: options.to,
      subject: options.subject,
      htmlLength: options.html.length,
    });
    // In development, also log to stdout for easy viewing
    console.log('\n========== [EMAIL] ==========');
    console.log(`To: ${options.to}`);
    console.log(`Subject: ${options.subject}`);
    console.log(`Body:\n${options.html}`);
    console.log('=============================\n');
  }

  private async sendViaResend(options: EmailOptions): Promise<void> {
    const { Resend } = await import('resend');
    const resend = new Resend(process.env.RESEND_API_KEY);
    const { data, error } = await resend.emails.send({
      from: process.env.EMAIL_FROM || 'GAMA OS <noreply@gamaos.com.br>',
      to: options.to,
      subject: options.subject,
      html: options.html,
    });

    if (error) {
      logger.error('[EMAIL] Resend error', { error });
      throw new Error(`Failed to send email: ${error.message}`);
    }

    logger.info('[EMAIL] Sent via Resend', { id: data?.id });
  }

  async sendConfirmationEmail(
    to: string,
    name: string,
    token: string
  ): Promise<void> {
    const confirmUrl = `${env.PUBLIC_WEB_URL}/cadastro/confirmar/${token}`;
    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Olá ${name}!</h2>
        <p>Você iniciou seu trial de 14 dias no <strong>GAMA OS</strong>.</p>
        <p>Para ativar sua conta, clique no botão abaixo:</p>
        <p style="text-align: center; margin: 30px 0;">
          <a href="${confirmUrl}"
             style="background-color: #10B981; color: white; padding: 12px 24px;
                    text-decoration: none; border-radius: 6px; font-weight: bold;">
            Confirmar meu e-mail
          </a>
        </p>
        <p>Ou copie e cole este link no seu navegador:</p>
        <p style="word-break: break-all; color: #666;">${confirmUrl}</p>
        <p style="color: #999; font-size: 12px;">Seu link expira em 24 horas.</p>
        <hr style="border: none; border-top: 1px solid #eee; margin: 20px 0;">
        <p style="color: #999; font-size: 12px;">
          Equipe GAMA OS<br>
          Sistema de gestão para oficinas e lojas de tecnologia
        </p>
      </div>
    `;

    await this.send({
      to,
      subject: 'Confirme seu cadastro no GAMA OS',
      html,
    });
  }
}

export const emailService = new EmailService();
```

- [ ] **Step 2: Commit**

```bash
git add backend/src/services/email.service.ts
git commit -m "feat(trial): add EmailService with console logging"
```

---

## Task 4: Trial Schemas — Zod validation

**Files:**
- Create: `backend/src/modules/trial/trial.schemas.ts`

- [ ] **Step 1: Create schemas**

```typescript
// backend/src/modules/trial/trial.schemas.ts
import { z } from 'zod';

const BRAZILIAN_STATES = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA',
  'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN',
  'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
] as const;

const BUSINESS_TYPES = [
  'assistência_celulares',
  'loja_tecnologia',
  'assistência_notebooks',
  'rede_lojas',
  'outro',
] as const;

const HOW_FOUND_OPTIONS = [
  'instagram_tiktok',
  'indicacao',
  'google',
  'influencer',
  'parceiro_fornecedor',
  'youtube',
  'outro',
] as const;

export const createTrialSchema = z.object({
  name: z
    .string()
    .min(3, 'Nome precisa de pelo menos 3 caracteres')
    .max(100, 'Nome muito longo')
    .trim(),

  whatsapp: z
    .string()
    .min(10, 'WhatsApp precisa de pelo menos 10 dígitos')
    .max(15, 'WhatsApp muito longo')
    .regex(/^\d+$/, 'WhatsApp deve conter apenas números')
    .transform((v) => v.replace(/\D/g, '')),

  email: z
    .string()
    .email('E-mail inválido')
    .max(255)
    .toLowerCase()
    .trim(),

  storeName: z
    .string()
    .min(3, 'Nome da loja precisa de pelo menos 3 caracteres')
    .max(100, 'Nome da loja muito longo')
    .trim(),

  city: z
    .string()
    .min(2, 'Cidade é obrigatória')
    .max(100)
    .trim(),

  state: z.enum(BRAZILIAN_STATES, {
    errorMap: () => ({ message: 'Selecione um estado' }),
  }),

  howFound: z.enum(HOW_FOUND_OPTIONS, {
    errorMap: () => ({ message: 'Selecione como nos conheceu' }),
  }),

  businessType: z.enum(BUSINESS_TYPES, {
    errorMap: () => ({ message: 'Selecione o tipo de negócio' }),
  }),

  technicianCount: z
    .string()
    .optional()
    .transform((v) => (v ? parseInt(v, 10) : undefined)),

  couponCode: z
    .string()
    .max(50)
    .optional()
    .transform((v) => (v && v.trim() ? v.trim().toUpperCase() : undefined)),

  // UTMs — capturados automaticamente, não vêm do formulário
  utmSource: z.string().optional(),
  utmMedium: z.string().optional(),
  utmCampaign: z.string().optional(),
  utmContent: z.string().optional(),

  // IP e User Agent — capturados no controller
  ipAddress: z.string().optional(),
  userAgent: z.string().optional(),

  password: z
    .string()
    .min(8, 'Senha precisa de pelo menos 8 caracteres')
    .max(128)
    .regex(/^[^\s]+$/, 'Senha não pode conter espaços'),
});

export const resendConfirmationSchema = z.object({
  email: z.string().email('E-mail inválido').toLowerCase().trim(),
});

export type CreateTrialInput = z.infer<typeof createTrialSchema>;
export type ResendConfirmationInput = z.infer<typeof resendConfirmationSchema>;
```

- [ ] **Step 2: Commit**

```bash
git add backend/src/modules/trial/trial.schemas.ts
git commit -m "feat(trial): add Zod schemas for trial registration"
```

---

## Task 5: TrialService — lógica principal

**Files:**
- Create: `backend/src/modules/trial/trial.service.ts`

- [ ] **Step 1: Create service**

```typescript
// backend/src/modules/trial/trial.service.ts
import { randomUUID } from 'crypto';
import * as bcrypt from 'bcryptjs';
import { prisma } from '../../config/database.js';
import { emailService } from '../../services/email.service.js';
import { TrialStatus } from '../../types/trial.js';
import { CreateTrialInput } from './trial.schemas.js';
import { AppError } from '../../utils/errors.js';
import { logger } from '../../config/logger.js';
import { TRIAL_DAYS } from '../../config/plans.js';

const TOKEN_EXPIRY_HOURS = 24;

export class TrialService {
  /**
   * Cria Store + User OWNER + TrialLead em transação atômica.
   * Envia e-mail de confirmação (console).
   */
  static async createTrial(input: CreateTrialInput) {
    const {
      name,
      whatsapp,
      email,
      storeName,
      city,
      state,
      howFound,
      businessType,
      technicianCount,
      couponCode,
      utmSource,
      utmMedium,
      utmCampaign,
      utmContent,
      ipAddress,
      userAgent,
      password,
    } = input;

    // 1. Verificar e-mail único
    const existingUser = await prisma.user.findFirst({
      where: { email, deletedAt: null },
    });

    if (existingUser) {
      throw new AppError('Já existe conta com este e-mail', 409, 'EMAIL_EXISTS');
    }

    // 2. Gerar token de confirmação
    const confirmationToken = randomUUID();
    const tokenExpiresAt = new Date(Date.now() + TOKEN_EXPIRY_HOURS * 60 * 60 * 1000);
    const trialEndsAt = new Date(Date.now() + TRIAL_DAYS * 24 * 60 * 60 * 1000);

    // 3. Slug único para a loja
    const baseSlug = storeName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const slug = await this.generateUniqueSlug(baseSlug);

    // 4. Transação atômica
    const result = await prisma.$transaction(async (tx) => {
      // Criar Store
      const store = await tx.store.create({
        data: {
          name: storeName,
          slug,
          plan: 'BASIC',
          isActive: true,
          utmSource: utmSource || null,
          utmMedium: utmMedium || null,
          utmCampaign: utmCampaign || null,
          utmContent: utmContent || null,
          trialStatus: TrialStatus.PENDING,
          trialStartedAt: null,
          trialEndsAt: null,
        },
      });

      // Hash senha
      const passwordHash = await bcrypt.hash(password, 10);

      // Criar User OWNER
      await tx.user.create({
        data: {
          storeId: store.id,
          name,
          email,
          passwordHash,
          role: 'OWNER',
          permissions: JSON.stringify(['*']),
          isActive: true,
        },
      });

      // Criar TrialLead
      const trialLead = await tx.trialLead.create({
        data: {
          storeId: store.id,
          name,
          whatsapp,
          email,
          storeName,
          city,
          state,
          howFound,
          businessType,
          technicianCount: technicianCount?.toString() || null,
          couponCode: couponCode || null,
          utmSource: utmSource || null,
          utmMedium: utmMedium || null,
          utmCampaign: utmCampaign || null,
          utmContent: utmContent || null,
          ipAddress: ipAddress || null,
          userAgent: userAgent || null,
          confirmationToken,
          tokenExpiresAt,
          trialStartedAt: new Date(),
          trialEndsAt,
          trialStatus: TrialStatus.PENDING,
        },
      });

      return { store, trialLead, confirmationToken };
    });

    // 5. Enviar e-mail de confirmação (console)
    try {
      await emailService.sendConfirmationEmail(
        result.trialLead.email,
        result.trialLead.name,
        result.confirmationToken
      );
    } catch (error) {
      // Não bloqueia o cadastro se e-mail falhar
      logger.error('[TrialService] Failed to send confirmation email', {
        error,
        email: result.trialLead.email,
      });
    }

    logger.info('[TrialService] Trial created', {
      storeId: result.store.id,
      email: result.trialLead.email,
      trialEndsAt,
    });

    return result;
  }

  /**
   * Confirma e-mail via token.
   * Atualiza TrialLead + Store para ACTIVE.
   */
  static async confirmEmail(token: string) {
    const trialLead = await prisma.trialLead.findFirst({
      where: { confirmationToken: token },
      include: { store: true },
    });

    if (!trialLead) {
      throw new AppError('Link inválido ou expirado', 400, 'INVALID_TOKEN');
    }

    if (trialLead.tokenExpiresAt && new Date() > trialLead.tokenExpiresAt) {
      throw new AppError('Link expirado. Solicite um novo link.', 400, 'TOKEN_EXPIRED');
    }

    if (trialLead.trialStatus === TrialStatus.ACTIVE) {
      // Já confirmado — não fazer nada
      return { alreadyConfirmed: true };
    }

    const trialEndsAt = new Date(Date.now() + TRIAL_DAYS * 24 * 60 * 60 * 1000);

    await prisma.$transaction([
      // Atualizar TrialLead
      prisma.trialLead.update({
        where: { id: trialLead.id },
        data: {
          trialStatus: TrialStatus.ACTIVE,
          emailConfirmedAt: new Date(),
          trialStartedAt: new Date(),
          trialEndsAt,
          confirmationToken: null,
          tokenExpiresAt: null,
        },
      }),
      // Atualizar Store
      prisma.store.update({
        where: { id: trialLead.storeId },
        data: {
          trialStatus: TrialStatus.ACTIVE,
          trialStartedAt: new Date(),
          trialEndsAt,
        },
      }),
    ]);

    logger.info('[TrialService] Email confirmed', {
      storeId: trialLead.storeId,
      email: trialLead.email,
    });

    return { alreadyConfirmed: false, storeSlug: trialLead.store.slug };
  }

  /**
   * Reenvia e-mail de confirmação.
   */
  static async resendConfirmation(email: string) {
    const normalizedEmail = email.toLowerCase().trim();

    const trialLead = await prisma.trialLead.findFirst({
      where: { email: normalizedEmail },
      include: { store: true },
    });

    if (!trialLead) {
      // Não revelar se e-mail existe
      return { sent: true };
    }

    if (trialLead.trialStatus !== TrialStatus.PENDING) {
      return { sent: true }; // Já confirmado ou expirado
    }

    // Gerar novo token
    const confirmationToken = randomUUID();
    const tokenExpiresAt = new Date(Date.now() + TOKEN_EXPIRY_HOURS * 60 * 60 * 1000);

    await prisma.trialLead.update({
      where: { id: trialLead.id },
      data: {
        confirmationToken,
        tokenExpiresAt,
      },
    });

    try {
      await emailService.sendConfirmationEmail(
        trialLead.email,
        trialLead.name,
        confirmationToken
      );
    } catch (error) {
      logger.error('[TrialService] Failed to resend confirmation email', {
        error,
        email: trialLead.email,
      });
      throw new AppError('Erro ao enviar e-mail. Tente novamente.', 500);
    }

    return { sent: true };
  }

  /**
   * Gera slug único verificando no banco.
   */
  private static async generateUniqueSlug(base: string): Promise<string> {
    let slug = base;
    let counter = 1;

    while (true) {
      const existing = await prisma.store.findUnique({ where: { slug } });
      if (!existing) return slug;
      slug = `${base}-${counter}`;
      counter++;
    }
  }
}
```

- [ ] **Step 2: Commit**

```bash
git add backend/src/modules/trial/trial.service.ts
git commit -m "feat(trial): add TrialService with createTrial, confirmEmail, resendConfirmation"
```

---

## Task 6: TrialController — endpoints REST

**Files:**
- Create: `backend/src/modules/trial/trial.controller.ts`

- [ ] **Step 1: Create controller**

```typescript
// backend/src/modules/trial/trial.controller.ts
import { Request, Response, NextFunction } from 'express';
import { TrialService } from './trial.service.js';
import { createTrialSchema, resendConfirmationSchema } from './trial.schemas.js';
import { AppError } from '../../utils/errors.js';
import { AuthenticatedRequest } from '../../types/index.js';

export class TrialController {
  /**
   * POST /api/trial/register
   * Criação de trial — pública, com rate limiting via publicLimiter.
   */
  static async register(req: Request, res: Response, next: NextFunction) {
    try {
      const validation = createTrialSchema.safeParse(req.body);

      if (!validation.success) {
        const errors = validation.error.flatten().fieldErrors;
        throw new AppError(
          Object.entries(errors)
            .map(([field, msgs]) => `${field}: ${(msgs as string[]).join(', ')}`)
            .join('; '),
          422,
          'VALIDATION_ERROR'
        );
      }

      // Capturar IP e User Agent
      const ipAddress =
        (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
        req.ip ||
        req.socket.remoteAddress;

      const userAgent = req.headers['user-agent'] || undefined;

      // Capturar UTMs da query string
      const utmSource = (req.query.utm_source as string) || validation.data.utmSource;
      const utmMedium = (req.query.utm_medium as string) || validation.data.utmMedium;
      const utmCampaign = (req.query.utm_campaign as string) || validation.data.utmCampaign;
      const utmContent = (req.query.utm_content as string) || validation.data.utmContent;

      const result = await TrialService.createTrial({
        ...validation.data,
        ipAddress,
        userAgent,
        utmSource,
        utmMedium,
        utmCampaign,
        utmContent,
      });

      res.status(201).json({
        success: true,
        message: 'Conta criada. Confirme seu e-mail para continuar.',
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/trial/confirm/:token
   * Confirmação de e-mail via token.
   */
  static async confirm(req: Request, res: Response, next: NextFunction) {
    try {
      const { token } = req.params;

      if (!token || typeof token !== 'string') {
        throw new AppError('Token inválido', 400, 'INVALID_TOKEN');
      }

      const result = await TrialService.confirmEmail(token);

      if (result.alreadyConfirmed) {
        // Redirecionar mesmo assim
        return res.redirect('/onboarding');
      }

      // Redirecionar para onboarding após confirmação
      res.redirect('/onboarding');
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /api/trial/resend-confirmation
   * Reenvia e-mail de confirmação.
   */
  static async resendConfirmation(req: Request, res: Response, next: NextFunction) {
    try {
      const validation = resendConfirmationSchema.safeParse(req.body);

      if (!validation.success) {
        throw new AppError('E-mail inválido', 422, 'VALIDATION_ERROR');
      }

      await TrialService.resendConfirmation(validation.data.email);

      // Sempre retornar sucesso para não revelar se e-mail existe
      res.json({
        success: true,
        message: 'Link de confirmação enviado. Verifique sua caixa de entrada.',
      });
    } catch (error) {
      next(error);
    }
  }
}
```

- [ ] **Step 2: Commit**

```bash
git add backend/src/modules/trial/trial.controller.ts
git commit -m "feat(trial): add TrialController with register, confirm, resendConfirmation"
```

---

## Task 7: TrialRoutes — registrar rotas

**Files:**
- Create: `backend/src/modules/trial/trial.routes.ts`
- Modify: `backend/src/app.ts` (register routes)

- [ ] **Step 1: Create routes**

```typescript
// backend/src/modules/trial/trial.routes.ts
import { Router } from 'express';
import { TrialController } from './trial.controller.js';
import { publicLimiter } from '../../middleware/rate-limit.js';

const router = Router();

// POST /api/trial/register — criar trial (rate limited)
router.post('/register', publicLimiter, TrialController.register);

// GET /api/trial/confirm/:token — confirmar e-mail
router.get('/confirm/:token', TrialController.confirm);

// POST /api/trial/resend-confirmation — reenviar confirmação (rate limited)
router.post('/resend-confirmation', publicLimiter, TrialController.resendConfirmation);

export default router;
```

- [ ] **Step 2: Register in app.ts**

In `backend/src/app.ts`, add to the setupRoutes function (after auth module loading, around line 297):

```typescript
// Trial module
const { default: trialRoutes } = await import('./modules/trial/trial.routes.js');
app.use('/api/trial', trialRoutes);
```

Also add import at the top:
```typescript
import { publicLimiter } from './middleware/rate-limit.js';
```

- [ ] **Step 3: Commit**

```bash
git add backend/src/modules/trial/trial.routes.ts backend/src/app.ts
git commit -m "feat(trial): add TrialRoutes and register in app.ts"
```

---

## Task 8: TrialGuard Middleware

**Files:**
- Create: `backend/src/middleware/trial-guard.ts`
- Modify: `backend/src/app.ts` (apply middleware)

- [ ] **Step 1: Create trial-guard middleware**

```typescript
// backend/src/middleware/trial-guard.ts
import { Request, Response, NextFunction } from 'express';
import { prisma } from '../config/database.js';
import { AuthenticatedRequest } from '../types/index.js';
import { TrialStatus } from '../types/trial.js';

/**
 * Paths that are allowed even with PENDING/EXPIRED/CANCELLED status.
 */
const ALLOWED_PATHS = [
  '/api/trial/',           // Trial endpoints themselves
  '/api/auth/',            // Auth endpoints
  '/api/public/',          // Public endpoints
  '/onboarding',           // Onboarding page
  '/cadastro',             // Cadastro pages
  '/planos',               // Plans page
  '/api/webhooks/',        // Webhooks
];

function isAllowedPath(path: string): boolean {
  return ALLOWED_PATHS.some((allowed) => path.startsWith(allowed));
}

export async function trialGuard(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  // Skip if no authenticated user
  const authReq = req as AuthenticatedRequest;
  if (!authReq.user || !authReq.storeId) {
    return next();
  }

  // Skip allowed paths
  if (isAllowedPath(req.path)) {
    return next();
  }

  try {
    const store = await prisma.store.findUnique({
      where: { id: authReq.storeId },
      select: { trialStatus: true },
    });

    if (!store) {
      return next(); // Let other middleware handle missing store
    }

    switch (store.trialStatus) {
      case TrialStatus.PENDING:
        res.status(403).json({
          success: false,
          error: {
            code: 'EMAIL_NOT_CONFIRMED',
            message: 'Confirme seu e-mail para acessar o sistema.',
          },
        });
        return;

      case TrialStatus.EXPIRED:
        res.status(403).json({
          success: false,
          error: {
            code: 'TRIAL_EXPIRED',
            message: 'Seu período de teste encerrou.',
          },
        });
        return;

      case TrialStatus.CANCELLED:
        res.status(403).json({
          success: false,
          error: {
            code: 'ACCOUNT_CANCELLED',
            message: 'Conta cancelada.',
          },
        });
        return;

      case TrialStatus.ACTIVE:
      case TrialStatus.CONVERTED:
        // OK — allow
        return next();
    }
  } catch (error) {
    // On error, don't block — let other middleware handle
    next();
  }
}
```

- [ ] **Step 2: Apply middleware in app.ts**

In `backend/src/app.ts`, after the authentication middleware (around line 330), add:

```typescript
// Trial guard — must be after auth middleware
app.use('/api/', trialGuard);
```

Import at the top of app.ts:
```typescript
import { trialGuard } from './middleware/trial-guard.js';
```

Note: This needs to be added AFTER the auth middleware but BEFORE the route handlers.

- [ ] **Step 3: Commit**

```bash
git add backend/src/middleware/trial-guard.ts backend/src/app.ts
git commit -m "feat(trial): add trialGuard middleware to block PENDING/EXPIRED users"
```

---

## Task 9: Frontend — Página de cadastro `/cadastro`

**Files:**
- Create: `frontend/src/app/(public)/cadastro/page.tsx`
- Create: `frontend/src/lib/trial.ts` (utilitários)

- [ ] **Step 1: Create trial utilities**

```typescript
// frontend/src/lib/trial.ts
export const BRAZILIAN_STATES = [
  { value: 'AC', label: 'Acre' },
  { value: 'AL', label: 'Alagoas' },
  { value: 'AP', label: 'Amapá' },
  { value: 'AM', label: 'Amazonas' },
  { value: 'BA', label: 'Bahia' },
  { value: 'CE', label: 'Ceará' },
  { value: 'DF', label: 'Distrito Federal' },
  { value: 'ES', label: 'Espírito Santo' },
  { value: 'GO', label: 'Goiás' },
  { value: 'MA', label: 'Maranhão' },
  { value: 'MT', label: 'Mato Grosso' },
  { value: 'MS', label: 'Mato Grosso do Sul' },
  { value: 'MG', label: 'Minas Gerais' },
  { value: 'PA', label: 'Pará' },
  { value: 'PB', label: 'Paraíba' },
  { value: 'PR', label: 'Paraná' },
  { value: 'PE', label: 'Pernambuco' },
  { value: 'PI', label: 'Piauí' },
  { value: 'RJ', label: 'Rio de Janeiro' },
  { value: 'RN', label: 'Rio Grande do Norte' },
  { value: 'RS', label: 'Rio Grande do Sul' },
  { value: 'RO', label: 'Rondônia' },
  { value: 'RR', label: 'Roraima' },
  { value: 'SC', label: 'Santa Catarina' },
  { value: 'SP', label: 'São Paulo' },
  { value: 'SE', label: 'Sergipe' },
  { value: 'TO', label: 'Tocantins' },
] as const;

export const HOW_FOUND_OPTIONS = [
  { value: 'instagram_tiktok', label: 'Instagram / TikTok' },
  { value: 'indicacao', label: 'Indicação de amigo' },
  { value: 'google', label: 'Google' },
  { value: 'influencer', label: 'Influencer' },
  { value: 'parceiro_fornecedor', label: 'Parceiro / Fornecedor' },
  { value: 'youtube', label: 'YouTube' },
  { value: 'outro', label: 'Outro' },
] as const;

export const BUSINESS_TYPES = [
  { value: 'assistência_celulares', label: 'Assistência técnica de celulares' },
  { value: 'loja_tecnologia', label: 'Loja de tecnologia' },
  { value: 'assistência_notebooks', label: 'Assistência de notebooks/eletrônicos' },
  { value: 'rede_lojas', label: 'Rede de lojas' },
  { value: 'outro', label: 'Outro' },
] as const;
```

- [ ] **Step 2: Create cadastro page**

```tsx
// frontend/src/app/(public)/cadastro/page.tsx
'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { BRAZILIAN_STATES, HOW_FOUND_OPTIONS, BUSINESS_TYPES } from '@/lib/trial';
import { showToast } from '@/lib/toast';
import styles from './page.module.css';

interface FormData {
  name: string;
  whatsapp: string;
  email: string;
  storeName: string;
  city: string;
  state: string;
  howFound: string;
  businessType: string;
  technicianCount: string;
  couponCode: string;
  password: string;
  confirmPassword: string;
}

export default function CadastroPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState<FormData>({
    name: '',
    whatsapp: '',
    email: '',
    storeName: '',
    city: '',
    state: '',
    howFound: '',
    businessType: '',
    technicianCount: '',
    couponCode: '',
    password: '',
    confirmPassword: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>
  ) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[name];
        return next;
      });
    }
  };

  const formatWhatsapp = (value: string) => {
    const digits = value.replace(/\D/g, '');
    if (digits.length <= 2) return `(${digits}`;
    if (digits.length <= 7) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7, 11)}`;
  };

  const handleWhatsappChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const formatted = formatWhatsapp(e.target.value);
    setFormData((prev) => ({ ...prev, whatsapp: formatted }));
  };

  const validate = (): boolean => {
    const newErrors: Record<string, string> = {};

    if (!formData.name.trim() || formData.name.length < 3) {
      newErrors.name = 'Nome precisa de pelo menos 3 caracteres';
    }
    if (!formData.whatsapp || formData.whatsapp.replace(/\D/g, '').length < 10) {
      newErrors.whatsapp = 'WhatsApp inválido';
    }
    if (!formData.email.includes('@')) {
      newErrors.email = 'E-mail inválido';
    }
    if (!formData.storeName.trim() || formData.storeName.length < 3) {
      newErrors.storeName = 'Nome da loja precisa de pelo menos 3 caracteres';
    }
    if (!formData.city.trim()) {
      newErrors.city = 'Cidade é obrigatória';
    }
    if (!formData.state) {
      newErrors.state = 'Selecione um estado';
    }
    if (!formData.howFound) {
      newErrors.howFound = 'Selecione como nos conheceu';
    }
    if (!formData.businessType) {
      newErrors.businessType = 'Selecione o tipo de negócio';
    }
    if (formData.password.length < 8) {
      newErrors.password = 'Senha precisa de pelo menos 8 caracteres';
    }
    if (formData.password !== formData.confirmPassword) {
      newErrors.confirmPassword = 'Senhas não coincidem';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!validate()) {
      showToast.error('Preencha todos os campos corretamente');
      return;
    }

    setLoading(true);

    try {
      // Obter UTMs da URL
      const urlParams = new URLSearchParams(window.location.search);

      const payload = {
        name: formData.name.trim(),
        whatsapp: formData.whatsapp.replace(/\D/g, ''),
        email: formData.email.trim().toLowerCase(),
        storeName: formData.storeName.trim(),
        city: formData.city.trim(),
        state: formData.state,
        howFound: formData.howFound,
        businessType: formData.businessType,
        technicianCount: formData.technicianCount || undefined,
        couponCode: formData.couponCode.trim() || undefined,
        password: formData.password,
        utmSource: urlParams.get('utm_source') || undefined,
        utmMedium: urlParams.get('utm_medium') || undefined,
        utmCampaign: urlParams.get('utm_campaign') || undefined,
        utmContent: urlParams.get('utm_content') || undefined,
      };

      const response = await fetch('/api/trial/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error?.message || 'Erro ao criar conta');
      }

      showToast.success('Conta criada! Verifique seu e-mail para continuar.');
      router.push('/cadastro/confirmar-email');
    } catch (error: any) {
      showToast.error(error.message || 'Erro ao criar conta');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={styles.container}>
      <div className={styles.card}>
        <div className={styles.header}>
          <h1>Criar sua conta</h1>
          <p>Comece seu trial de 14 dias免费</p>
        </div>

        <form onSubmit={handleSubmit} className={styles.form}>
          {/* Nome Completo */}
          <div className={styles.field}>
            <label htmlFor="name">Nome completo *</label>
            <input
              id="name"
              name="name"
              type="text"
              value={formData.name}
              onChange={handleChange}
              placeholder="Seu nome"
              className={errors.name ? styles.inputError : ''}
            />
            {errors.name && <span className={styles.error}>{errors.name}</span>}
          </div>

          {/* WhatsApp */}
          <div className={styles.field}>
            <label htmlFor="whatsapp">WhatsApp *</label>
            <input
              id="whatsapp"
              name="whatsapp"
              type="tel"
              value={formData.whatsapp}
              onChange={handleWhatsappChange}
              placeholder="(11) 99999-9999"
              className={errors.whatsapp ? styles.inputError : ''}
            />
            {errors.whatsapp && <span className={styles.error}>{errors.whatsapp}</span>}
          </div>

          {/* E-mail */}
          <div className={styles.field}>
            <label htmlFor="email">E-mail *</label>
            <input
              id="email"
              name="email"
              type="email"
              value={formData.email}
              onChange={handleChange}
              placeholder="seu@email.com"
              className={errors.email ? styles.inputError : ''}
            />
            {errors.email && <span className={styles.error}>{errors.email}</span>}
          </div>

          {/* Nome da Loja */}
          <div className={styles.field}>
            <label htmlFor="storeName">Nome da loja / empresa *</label>
            <input
              id="storeName"
              name="storeName"
              type="text"
              value={formData.storeName}
              onChange={handleChange}
              placeholder="Ex: Assistência do João"
              className={errors.storeName ? styles.inputError : ''}
            />
            {errors.storeName && <span className={styles.error}>{errors.storeName}</span>}
          </div>

          {/* Cidade / Estado */}
          <div className={styles.row}>
            <div className={styles.field}>
              <label htmlFor="city">Cidade *</label>
              <input
                id="city"
                name="city"
                type="text"
                value={formData.city}
                onChange={handleChange}
                placeholder="São Paulo"
                className={errors.city ? styles.inputError : ''}
              />
              {errors.city && <span className={styles.error}>{errors.city}</span>}
            </div>

            <div className={styles.field}>
              <label htmlFor="state">Estado *</label>
              <select
                id="state"
                name="state"
                value={formData.state}
                onChange={handleChange}
                className={errors.state ? styles.inputError : ''}
              >
                <option value="">Selecione</option>
                {BRAZILIAN_STATES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
              {errors.state && <span className={styles.error}>{errors.state}</span>}
            </div>
          </div>

          {/* Como conheceu / Tipo de negócio */}
          <div className={styles.row}>
            <div className={styles.field}>
              <label htmlFor="howFound">Como conheceu? *</label>
              <select
                id="howFound"
                name="howFound"
                value={formData.howFound}
                onChange={handleChange}
                className={errors.howFound ? styles.inputError : ''}
              >
                <option value="">Selecione</option>
                {HOW_FOUND_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
              {errors.howFound && <span className={styles.error}>{errors.howFound}</span>}
            </div>

            <div className={styles.field}>
              <label htmlFor="businessType">Tipo de negócio *</label>
              <select
                id="businessType"
                name="businessType"
                value={formData.businessType}
                onChange={handleChange}
                className={errors.businessType ? styles.inputError : ''}
              >
                <option value="">Selecione</option>
                {BUSINESS_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
              {errors.businessType && <span className={styles.error}>{errors.businessType}</span>}
            </div>
          </div>

          {/* Técnicos / Cupom */}
          <div className={styles.row}>
            <div className={styles.field}>
              <label htmlFor="technicianCount">Quantos técnicos?</label>
              <input
                id="technicianCount"
                name="technicianCount"
                type="number"
                min="1"
                value={formData.technicianCount}
                onChange={handleChange}
                placeholder="Opcional"
              />
            </div>

            <div className={styles.field}>
              <label htmlFor="couponCode">Código de cupom</label>
              <input
                id="couponCode"
                name="couponCode"
                type="text"
                value={formData.couponCode}
                onChange={handleChange}
                placeholder="Opcional"
              />
            </div>
          </div>

          {/* Senha */}
          <div className={styles.row}>
            <div className={styles.field}>
              <label htmlFor="password">Senha *</label>
              <input
                id="password"
                name="password"
                type="password"
                value={formData.password}
                onChange={handleChange}
                placeholder="Mínimo 8 caracteres"
                className={errors.password ? styles.inputError : ''}
              />
              {errors.password && <span className={styles.error}>{errors.password}</span>}
            </div>

            <div className={styles.field}>
              <label htmlFor="confirmPassword">Confirmar senha *</label>
              <input
                id="confirmPassword"
                name="confirmPassword"
                type="password"
                value={formData.confirmPassword}
                onChange={handleChange}
                placeholder="Repita a senha"
                className={errors.confirmPassword ? styles.inputError : ''}
              />
              {errors.confirmPassword && (
                <span className={styles.error}>{errors.confirmPassword}</span>
              )}
            </div>
          </div>

          <button type="submit" className={styles.submitButton} disabled={loading}>
            {loading ? 'Criando conta...' : 'Criar conta gratuita'}
          </button>
        </form>

        <div className={styles.footer}>
          <p>
            Já tem conta? <a href="/login">Faça login</a>
          </p>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Create CSS module**

```css
/* frontend/src/app/(public)/cadastro/page.module.css */
.container {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  padding: 20px;
}

.card {
  background: white;
  border-radius: 16px;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.15);
  padding: 40px;
  width: 100%;
  max-width: 520px;
}

.header {
  text-align: center;
  margin-bottom: 32px;
}

.header h1 {
  font-size: 28px;
  font-weight: 700;
  color: #1a1a2e;
  margin: 0 0 8px 0;
}

.header p {
  color: #666;
  margin: 0;
  font-size: 15px;
}

.form {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.field label {
  font-size: 13px;
  font-weight: 600;
  color: #374151;
  text-transform: uppercase;
  letter-spacing: 0.03em;
}

.field input,
.field select {
  height: 44px;
  padding: 0 14px;
  border: 1.5px solid #e5e7eb;
  border-radius: 8px;
  font-size: 15px;
  color: #1a1a2e;
  transition: border-color 0.2s;
}

.field input:focus,
.field select:focus {
  outline: none;
  border-color: #667eea;
}

.inputError {
  border-color: #ef4444 !important;
}

.error {
  font-size: 12px;
  color: #ef4444;
}

.row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
}

.submitButton {
  height: 50px;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  color: white;
  border: none;
  border-radius: 8px;
  font-size: 16px;
  font-weight: 600;
  cursor: pointer;
  margin-top: 8px;
  transition: opacity 0.2s;
}

.submitButton:hover {
  opacity: 0.9;
}

.submitButton:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.footer {
  margin-top: 24px;
  text-align: center;
  color: #666;
  font-size: 14px;
}

.footer a {
  color: #667eea;
  text-decoration: none;
  font-weight: 600;
}

.footer a:hover {
  text-decoration: underline;
}
```

- [ ] **Step 4: Commit**

```bash
git add frontend/src/lib/trial.ts frontend/src/app/\(public\)/cadastro/page.tsx frontend/src/app/\(public\)/cadastro/page.module.css
git commit -m "feat(trial): add cadastro page with form validation"
```

---

## Task 10: Frontend — Tela "Confirme seu e-mail"

**Files:**
- Create: `frontend/src/app/(public)/cadastro/confirmar-email/page.tsx`

- [ ] **Step 1: Create page**

```tsx
// frontend/src/app/(public)/cadastro/confirmar-email/page.tsx
'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Mail, RefreshCw } from 'lucide-react';
import { showToast } from '@/lib/toast';
import styles from './page.module.css';

export default function ConfirmarEmailPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  const handleResend = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!email.includes('@')) {
      showToast.error('Digite um e-mail válido');
      return;
    }

    setLoading(true);

    try {
      const response = await fetch('/api/trial/resend-confirmation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error?.message || 'Erro ao reenviar');
      }

      setSent(true);
      showToast.success('Link reenviado! Verifique sua caixa de entrada.');
    } catch (error: any) {
      showToast.error(error.message || 'Erro ao reenviar');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={styles.container}>
      <div className={styles.card}>
        <div className={styles.iconWrapper}>
          <Mail size={48} strokeWidth={1.5} />
        </div>

        <h1>Confirme seu e-mail</h1>
        <p className={styles.subtitle}>
          Enviamos um link de confirmação para seu e-mail.
          <br />
          Clique no link para ativar sua conta.
        </p>

        {!sent ? (
          <form onSubmit={handleResend} className={styles.form}>
            <div className={styles.field}>
              <label htmlFor="email">Não recebeu? Digite seu e-mail para reenviar</label>
              <input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="seu@email.com"
              />
            </div>
            <button type="submit" className={styles.button} disabled={loading}>
              <RefreshCw size={18} className={loading ? styles.spinning : ''} />
              {loading ? 'Enviando...' : 'Reenviar link'}
            </button>
          </form>
        ) : (
          <div className={styles.sentMessage}>
            <p>Link reenviado! Verifique sua caixa de entrada e spam.</p>
          </div>
        )}

        <div className={styles.footer}>
          <a href="/login">Voltar para login</a>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Create CSS module**

```css
/* frontend/src/app/(public)/cadastro/confirmar-email/page.module.css */
.container {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  padding: 20px;
}

.card {
  background: white;
  border-radius: 16px;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.15);
  padding: 48px 40px;
  width: 100%;
  max-width: 440px;
  text-align: center;
}

.iconWrapper {
  width: 80px;
  height: 80px;
  background: linear-gradient(135deg, #667eea20, #764ba220);
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  margin: 0 auto 24px;
  color: #667eea;
}

.card h1 {
  font-size: 24px;
  font-weight: 700;
  color: #1a1a2e;
  margin: 0 0 12px 0;
}

.subtitle {
  color: #666;
  font-size: 15px;
  line-height: 1.6;
  margin: 0 0 32px;
}

.form {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  text-align: left;
}

.field label {
  font-size: 13px;
  font-weight: 600;
  color: #374151;
}

.field input {
  height: 44px;
  padding: 0 14px;
  border: 1.5px solid #e5e7eb;
  border-radius: 8px;
  font-size: 15px;
}

.field input:focus {
  outline: none;
  border-color: #667eea;
}

.button {
  height: 46px;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  color: white;
  border: none;
  border-radius: 8px;
  font-size: 15px;
  font-weight: 600;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  transition: opacity 0.2s;
}

.button:hover {
  opacity: 0.9;
}

.button:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.spinning {
  animation: spin 1s linear infinite;
}

@keyframes spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

.sentMessage {
  background: #10b98120;
  border: 1px solid #10b981;
  border-radius: 8px;
  padding: 16px;
  color: #059669;
  font-size: 14px;
}

.footer {
  margin-top: 32px;
}

.footer a {
  color: #667eea;
  text-decoration: none;
  font-size: 14px;
  font-weight: 500;
}

.footer a:hover {
  text-decoration: underline;
}
```

- [ ] **Step 3: Commit**

```bash
git add frontend/src/app/\(public\)/cadastro/confirmar-email/page.tsx frontend/src/app/\(public\)/cadastro/confirmar-email/page.module.css
git commit -m "feat(trial): add confirmar-email page with resend functionality"
```

---

## Task 11: Frontend — Confirmação por token `/cadastro/confirmar/[token]`

**Files:**
- Create: `frontend/src/app/(public)/cadastro/confirmar/[token]/page.tsx`

- [ ] **Step 1: Create page**

```tsx
// frontend/src/app/(public)/cadastro/confirmar/[token]/page.tsx
'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Loader2, AlertCircle, CheckCircle } from 'lucide-react';
import styles from './page.module.css';

export default function ConfirmarTokenPage() {
  const params = useParams();
  const router = useRouter();
  const token = params.token as string;

  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    if (!token) {
      setStatus('error');
      setErrorMessage('Token inválido');
      return;
    }

    const confirm = async () => {
      try {
        const response = await fetch(`/api/trial/confirm/${token}`, {
          method: 'GET',
          redirect: 'manual', // Let frontend handle redirect
        });

        // If backend redirects to /onboarding, we get a 302
        if (response.status === 302 || response.status === 0) {
          // Follow redirect manually or just go to onboarding
          router.push('/onboarding');
          return;
        }

        // If we got a 400 error body
        if (response.status >= 400) {
          const data = await response.json().catch(() => ({}));
          throw new Error(data.error?.message || 'Link inválido ou expirado');
        }

        // Success
        router.push('/onboarding');
      } catch (error: any) {
        setStatus('error');
        setErrorMessage(error.message || 'Erro ao confirmar');
      }
    };

    confirm();
  }, [token, router]);

  return (
    <div className={styles.container}>
      <div className={styles.card}>
        {status === 'loading' && (
          <>
            <Loader2 size={48} className={styles.spinner} />
            <h1>Confirmando...</h1>
            <p>Aguarde enquanto confirmamos seu e-mail.</p>
          </>
        )}

        {status === 'error' && (
          <>
            <AlertCircle size={48} className={styles.errorIcon} />
            <h1>Erro na confirmação</h1>
            <p>{errorMessage}</p>
            <a href="/cadastro/confirmar-email" className={styles.button}>
              Solicitar novo link
            </a>
          </>
        )}

        {status === 'success' && (
          <>
            <CheckCircle size={48} className={styles.successIcon} />
            <h1>E-mail confirmado!</h1>
            <p>Redirecionando para o sistema...</p>
          </>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Create CSS module**

```css
/* frontend/src/app/(public)/cadastro/confirmar/[token]/page.module.css */
.container {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  padding: 20px;
}

.card {
  background: white;
  border-radius: 16px;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.15);
  padding: 48px 40px;
  width: 100%;
  max-width: 400px;
  text-align: center;
}

.card h1 {
  font-size: 24px;
  font-weight: 700;
  color: #1a1a2e;
  margin: 24px 0 12px;
}

.card p {
  color: #666;
  font-size: 15px;
  margin: 0;
}

.spinner {
  color: #667eea;
  animation: spin 1s linear infinite;
  margin: 0 auto;
}

@keyframes spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

.errorIcon {
  color: #ef4444;
  margin: 0 auto;
}

.successIcon {
  color: #10b981;
  margin: 0 auto;
}

.button {
  display: inline-block;
  margin-top: 24px;
  padding: 12px 24px;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  color: white;
  text-decoration: none;
  border-radius: 8px;
  font-weight: 600;
  transition: opacity 0.2s;
}

.button:hover {
  opacity: 0.9;
}
```

- [ ] **Step 3: Commit**

```bash
git add frontend/src/app/\(public\)/cadastro/confirmar/[token]/page.tsx frontend/src/app/\(public\)/cadastro/confirmar/[token]/page.module.css
git commit -m "feat(trial): add token confirmation page"
```

---

## Task 12: Frontend — API Route para backend proxy (opcional) ou usar direto

**Note:** O frontend pode chamar diretamente `/api/trial/register` se o backend estiver no mesmo domínio, ou precisa de proxy se CORS.

Verificar se `frontend/src/app/api/` tem proxy configurado. Se não, criar:

**Files:**
- Create: `frontend/src/app/api/trial/register/route.ts`
- Create: `frontend/src/app/api/trial/resend-confirmation/route.ts`
- Create: `frontend/src/app/api/trial/confirm/[token]/route.ts`

- [ ] **Step 1: Create API routes**

```typescript
// frontend/src/app/api/trial/register/route.ts
import { NextRequest, NextResponse } from 'next/server';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    const response = await fetch(`${API_URL}/trial/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    const data = await response.json();
    return NextResponse.json(data, { status: response.status });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: { message: 'Erro interno' } },
      { status: 500 }
    );
  }
}
```

```typescript
// frontend/src/app/api/trial/resend-confirmation/route.ts
import { NextRequest, NextResponse } from 'next/server';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    const response = await fetch(`${API_URL}/trial/resend-confirmation`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    const data = await response.json();
    return NextResponse.json(data, { status: response.status });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: { message: 'Erro interno' } },
      { status: 500 }
    );
  }
}
```

```typescript
// frontend/src/app/api/trial/confirm/[token]/route.ts
import { NextRequest, NextResponse } from 'next/server';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api';

export async function GET(
  request: NextRequest,
  { params }: { params: { token: string } }
) {
  try {
    const token = params.token;

    const response = await fetch(`${API_URL}/trial/confirm/${token}`, {
      method: 'GET',
      redirect: 'follow',
    });

    // If redirected to onboarding, redirect frontend too
    if (response.url?.includes('/onboarding')) {
      return NextResponse.redirect(new URL('/onboarding', request.url));
    }

    const data = await response.json();
    return NextResponse.json(data, { status: response.status });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: { message: 'Erro interno' } },
      { status: 500 }
    );
  }
}
```

- [ ] **Step 2: Commit**

```bash
git add frontend/src/app/api/trial/register/route.ts frontend/src/app/api/trial/resend-confirmation/route.ts frontend/src/app/api/trial/confirm/[token]/route.ts
git commit -m "feat(trial): add frontend API proxy routes"
```

---

## Task 13: Verificação Final — TypeScript + Health Check

- [ ] **Step 1: TypeScript check**

```bash
cd /Users/gama/Desktop/Sistema/backend
npx tsc --noEmit 2>&1 | head -50
```

Expected: No errors (or only pre-existing errors)

- [ ] **Step 2: Health check**

```bash
curl -s http://localhost:3001/api/health
```

Expected: `{"success":true,...}`

- [ ] **Step 3: Test registration endpoint**

```bash
curl -X POST http://localhost:3001/api/trial/register \
  -H "Content-Type: application/json" \
  -d '{
    "name": "João Silva",
    "whatsapp": "11999887766",
    "email": "teste@joao.com",
    "storeName": "Loja do João",
    "city": "São Paulo",
    "state": "SP",
    "howFound": "google",
    "businessType": "assistência_celulares",
    "password": "Teste1234"
  }'
```

Expected: `{"success":true,"message":"Conta criada. Confirme seu e-mail para continuar."}`

Also check server logs for `[EMAIL]` log output.

- [ ] **Step 4: Commit remaining changes**

---

## Criteria Checklist

- [ ] Migration applied successfully
- [ ] Cadastro with valid data creates Store + User + TrialLead
- [ ] Duplicate email returns 409
- [ ] Invalid cupom does NOT block registration
- [ ] UTMs are captured and saved
- [ ] Confirmation email is generated (console.log visible)
- [ ] Confirmation token expires in 24h
- [ ] Confirmation updates status to ACTIVE
- [ ] Middleware blocks access for PENDING status (returns 403)
- [ ] Rate limiting works (5 registrations/15min per IP)
- [ ] Frontend redirects correctly based on error code
- [ ] TypeScript compiles with zero errors

---

*Plan generated from design doc: 2026-04-04-gama-os-trial-cadastro-design.md*
