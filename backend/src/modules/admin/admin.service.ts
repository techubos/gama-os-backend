import { unsafePrisma, prisma } from '../../config/database.js';
import { Prisma } from '@prisma/client';
import { logger } from '../../config/logger.js';
import { TrialStatus } from '../../types/trial.js';
import { AppError } from '../../utils/errors.js';
import { PlanType } from '../subscription/enums/plan-type.enum.js';

// ============================================================
// TYPES
// ============================================================

export interface LeadFilters {
  status?: TrialStatus;
  businessType?: string;
  state?: string;
  channel?: string;
  coupon?: string;
  dateFrom?: string;
  dateTo?: string;
}

export interface LeadListResult {
  data: LeadListItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
  };
}

export interface LeadListItem {
  id: string;
  name: string;
  whatsapp: string;
  email: string;
  storeName: string;
  businessType: string;
  city: string;
  state: string;
  howFound: string;
  couponCode: string | null;
  trialStatus: TrialStatus;
  trialEndsAt: Date | null;
  daysRemaining: number;
  lastLoginAt: Date | null;
  planType: string;
  onboardingCompleted: boolean;
  isVip: boolean;
  createdAt: Date;
}

export interface LeadDetail extends LeadListItem {
  storeId: string;
  technicianCount: string | null;
  affiliateId: string | null;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  utmContent: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  trialStartedAt: Date | null;
  emailConfirmedAt: Date | null;
  osCreatedCount: number;
  productsCreated: number;
  notes: string | null;
  updatedAt: Date;
}

export interface ExtendTrialInput {
  days: number;
  reason: string;
}

export interface GrantPlanInput {
  planType: 'ESSENCIAL' | 'ESCALA' | 'IMPERIO';
  months: number;
  reason: string;
}

export interface GrowthMetrics {
  trialsAtivos: number;
  novosTrialsSemana: number;
  novosTrialsMes: number;
  taxaConversao: number;
  mrri: number;
  churnMes: number;
  leadsPorCanal: { label: string; value: number }[];
  conversoesPorMes: { month: string; trials: number; conversoes: number }[];
  topCupons: { code: string; count: number }[];
  topAfiliados: { id: string; count: number }[];
}

// ============================================================
// HELPERS
// ============================================================

/**
 * Strip HTML tags from a string to prevent XSS when storing user input in notes.
 */
function stripHtmlTags(input: string): string {
  return input
    .replace(/<[^>]*>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .trim();
}

// ============================================================
// SERVICE
// ============================================================

export class AdminService {
  /**
   * Lista leads com filtros e paginação.
   * Usa unsafePrisma para operações cross-tenant.
   */
  static async listLeads(
    filters: LeadFilters,
    page: number = 1,
    limit: number = 20
  ): Promise<LeadListResult> {
    const skip = (page - 1) * limit;

    // Build where clause
    const where: Prisma.TrialLeadWhereInput = {};

    if (filters.status) {
      where.trialStatus = filters.status;
    }

    if (filters.businessType) {
      where.businessType = filters.businessType;
    }

    if (filters.state) {
      where.state = filters.state;
    }

    if (filters.channel) {
      where.howFound = filters.channel;
    }

    if (filters.coupon) {
      where.couponCode = filters.coupon;
    }

    if (filters.dateFrom || filters.dateTo) {
      where.createdAt = {};
      if (filters.dateFrom) {
        where.createdAt.gte = new Date(filters.dateFrom);
      }
      if (filters.dateTo) {
        where.createdAt.lte = new Date(filters.dateTo);
      }
    }

    // Get raw connection for $queryRaw
    const rawPrisma = (unsafePrisma as any)._prisma;

    // Build SQL query with joins for store data
    let sqlWhere = 'WHERE 1=1';
    const params: any[] = [];

    if (filters.status) {
      params.push(filters.status);
      sqlWhere += ` AND tl."trialStatus" = $${params.length}`;
    }
    if (filters.businessType) {
      params.push(filters.businessType);
      sqlWhere += ` AND tl."businessType" = $${params.length}`;
    }
    if (filters.state) {
      params.push(filters.state);
      sqlWhere += ` AND tl."state" = $${params.length}`;
    }
    if (filters.channel) {
      params.push(filters.channel);
      sqlWhere += ` AND tl."howFound" = $${params.length}`;
    }
    if (filters.coupon) {
      params.push(filters.coupon);
      sqlWhere += ` AND tl."couponCode" = $${params.length}`;
    }
    if (filters.dateFrom) {
      params.push(new Date(filters.dateFrom));
      sqlWhere += ` AND tl."createdAt" >= $${params.length}`;
    }
    if (filters.dateTo) {
      params.push(new Date(filters.dateTo));
      sqlWhere += ` AND tl."createdAt" <= $${params.length}`;
    }

    // Validate and sanitize pagination params to prevent SQL injection
    const safeLimit = Math.max(1, Math.min(Number(limit) || 20, 1000));
    const safeOffset = Math.max(0, Number(skip) || 0);

    // Count query
    const countSql = `SELECT COUNT(*) as total FROM "TrialLead" tl ${sqlWhere}`;
    const countResult = await rawPrisma.$queryRawUnsafe(countSql, ...params);
    const total = parseInt(countResult[0]?.total || '0');

    // Data query with store info and owner last login
    // LIMIT/OFFSET são template literals (inteiros sanitizados com Math.max/min) — seguros
    // Filtros WHERE usam parâmetros ($1, $2...) — seguros contra SQL injection
    const dataSql = `
      SELECT
        tl.id,
        tl.name,
        tl.whatsapp,
        tl.email,
        tl."storeName",
        tl."businessType",
        tl.city,
        tl.state,
        tl."howFound",
        tl."couponCode",
        tl."trialStatus",
        tl."trialEndsAt",
        tl."onboardingCompleted",
        tl."isVip",
        tl."createdAt",
        s."planType",
        ou."lastLoginAt"
      FROM "TrialLead" tl
      LEFT JOIN "Store" s ON s.id = tl."storeId"
      LEFT JOIN "User" ou ON ou."storeId" = tl."storeId" AND ou.role = 'OWNER'
      ${sqlWhere}
      ORDER BY tl."createdAt" DESC
      LIMIT ${safeLimit} OFFSET ${safeOffset}
    `;

    // Filtros WHERE são parâmetros, LIMIT/OFFSET são template literals (inteiros puros)
    const leads = await rawPrisma.$queryRawUnsafe(dataSql, ...params);

    const data: LeadListItem[] = (leads as any[]).map((lead: any) => {
      const now = new Date();
      const trialEndsAt = lead.trialEndsAt ? new Date(lead.trialEndsAt) : null;
      const daysRemaining = trialEndsAt
        ? Math.max(0, Math.ceil((trialEndsAt.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)))
        : 0;

      return {
        id: lead.id,
        name: lead.name,
        whatsapp: lead.whatsapp,
        email: lead.email,
        storeName: lead.storeName,
        businessType: lead.businessType,
        city: lead.city,
        state: lead.state,
        howFound: lead.howFound,
        couponCode: lead.couponCode,
        trialStatus: lead.trialStatus as TrialStatus,
        trialEndsAt: lead.trialEndsAt,
        daysRemaining,
        lastLoginAt: lead.lastLoginAt,
        planType: lead.planType || 'ESSENCIAL',
        onboardingCompleted: lead.onboardingCompleted,
        isVip: lead.isVip || false,
        createdAt: lead.createdAt,
      };
    });

    return {
      data,
      pagination: { page, limit, total },
    };
  }

  /**
   * Detalha um lead pelo ID.
   */
  static async getLeadById(id: string): Promise<LeadDetail> {
    const rawPrisma = (unsafePrisma as any)._prisma;

    const sql = `
      SELECT
        tl.*,
        s."planType",
        ou."lastLoginAt"
      FROM "TrialLead" tl
      LEFT JOIN "Store" s ON s.id = tl."storeId"
      LEFT JOIN "User" ou ON ou."storeId" = tl."storeId" AND ou.role = 'OWNER'
      WHERE tl.id = $1
    `;

    const leads = await rawPrisma.$queryRawUnsafe(sql, id);

    if (!leads || leads.length === 0) {
      throw new AppError('Lead não encontrado', 404, 'NOT_FOUND');
    }

    const lead = leads[0] as any;

    const now = new Date();
    const trialEndsAt = lead.trialEndsAt ? new Date(lead.trialEndsAt) : null;
    const daysRemaining = trialEndsAt
      ? Math.max(0, Math.ceil((trialEndsAt.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)))
      : 0;

    return {
      id: lead.id,
      storeId: lead.storeId,
      name: lead.name,
      whatsapp: lead.whatsapp,
      email: lead.email,
      storeName: lead.storeName,
      businessType: lead.businessType,
      city: lead.city,
      state: lead.state,
      howFound: lead.howFound,
      couponCode: lead.couponCode,
      trialStatus: lead.trialStatus as TrialStatus,
      trialEndsAt: lead.trialEndsAt,
      daysRemaining,
      lastLoginAt: lead.lastLoginAt,
      planType: lead.planType || 'ESSENCIAL',
      onboardingCompleted: lead.onboardingCompleted,
      isVip: lead.isVip || false,
      createdAt: lead.createdAt,
      technicianCount: lead.technicianCount,
      affiliateId: lead.affiliateId,
      utmSource: lead.utmSource,
      utmMedium: lead.utmMedium,
      utmCampaign: lead.utmCampaign,
      utmContent: lead.utmContent,
      ipAddress: lead.ipAddress,
      userAgent: lead.userAgent,
      trialStartedAt: lead.trialStartedAt,
      emailConfirmedAt: lead.emailConfirmedAt,
      osCreatedCount: lead.osCreatedCount || 0,
      productsCreated: lead.productsCreated || 0,
      notes: lead.notes,
      updatedAt: lead.updatedAt,
    };
  }

  /**
   * Estende trial por X dias.
   */
  static async extendTrial(id: string, input: ExtendTrialInput): Promise<void> {
    await (unsafePrisma as any).$transaction(async (tx: any) => {
      // SECURITY: Move read inside transaction to prevent TOCTOU race
      const lead = await tx.trialLead.findUnique({ where: { id } });

      if (!lead) {
        throw new AppError('Lead não encontrado', 404, 'NOT_FOUND');
      }

      const currentEndsAt = lead.trialEndsAt ? new Date(lead.trialEndsAt) : new Date();
      const newEndsAt = new Date(currentEndsAt.getTime() + input.days * 24 * 60 * 60 * 1000);

      // Registrar no notes a extensão - SECURITY: reason sanitized to prevent XSS
      const sanitizedReason = stripHtmlTags(input.reason);
      const extensionNote = `[${new Date().toISOString()}] Trial estendido em ${input.days} dias. Motivo: ${sanitizedReason}`;
      const existingNotes = lead.notes ? `${lead.notes}\n` : '';
      const newNotes = existingNotes + extensionNote;

      await tx.trialLead.update({
        where: { id },
        data: {
          trialEndsAt: newEndsAt,
          trialStatus: TrialStatus.ACTIVE,
          notes: newNotes,
        },
      });
      await tx.store.update({
        where: { id: lead.storeId },
        data: {
          trialEndsAt: newEndsAt,
          trialStatus: TrialStatus.ACTIVE,
        },
      });

      logger.info('[AdminService] Trial extended', {
        leadId: id,
        storeId: lead.storeId,
        days: input.days,
        reason: input.reason,
        newEndsAt,
      });
    });
  }

  /**
   * Concede plano gratuitamente por X meses.
   */
  static async grantPlan(id: string, input: GrantPlanInput): Promise<void> {
    await (unsafePrisma as any).$transaction(async (tx: any) => {
      // SECURITY: Move read inside transaction to prevent TOCTOU race
      const lead = await tx.trialLead.findUnique({
        where: { id },
        include: { Store: true },
      });

      if (!lead) {
        throw new AppError('Lead não encontrado', 404, 'NOT_FOUND');
      }

      const now = new Date();
      const expiresAt = new Date(now.getTime() + input.months * 30 * 24 * 60 * 60 * 1000);

      // Registrar no notes a concessão - SECURITY: reason sanitized to prevent XSS
      const sanitizedReason = stripHtmlTags(input.reason);
      const grantNote = `[${now.toISOString()}] Plano ${input.planType} concedido por ${input.months} meses. Motivo: ${sanitizedReason}`;
      const existingNotes = lead.notes ? `${lead.notes}\n` : '';
      const newNotes = existingNotes + grantNote;

      await tx.trialLead.update({
        where: { id },
        data: {
          trialStatus: TrialStatus.CONVERTED,
          notes: newNotes,
        },
      });
      await tx.store.update({
        where: { id: lead.storeId },
        data: {
          planType: input.planType,
          trialStatus: TrialStatus.CONVERTED,
          planCreatedAt: now,
        },
      });
      await tx.subscription.upsert({
        where: { storeId: lead.storeId },
        create: {
          storeId: lead.storeId,
          planType: input.planType,
          status: 'ACTIVE',
          amount: 0,
          billingCycle: 'MONTHLY',
          nextBillingDate: expiresAt,
        },
        update: {
          planType: input.planType,
          status: 'ACTIVE',
          amount: 0,
          nextBillingDate: expiresAt,
        },
      });

      logger.info('[AdminService] Plan granted', {
        leadId: id,
        storeId: lead.storeId,
        planType: input.planType,
        months: input.months,
        reason: input.reason,
      });
    });
  }

  /**
   * Atualiza flag VIP do lead.
   */
  static async updateVip(id: string, isVip: boolean): Promise<void> {
    await (unsafePrisma as any).$transaction(async (tx: any) => {
      const lead = await tx.trialLead.findUnique({ where: { id } });

      if (!lead) {
        throw new AppError('Lead não encontrado', 404, 'NOT_FOUND');
      }

      await tx.trialLead.update({
        where: { id },
        data: { isVip },
      });
    });

    logger.info('[AdminService] Lead VIP updated', { leadId: id, isVip });
  }

  /**
   * Atualiza notas do lead.
   * SECURITY: Read + write inside transaction to prevent TOCTOU race.
   */
  static async updateNotes(id: string, notes: string): Promise<void> {
    await (unsafePrisma as any).$transaction(async (tx: any) => {
      const lead = await tx.trialLead.findUnique({ where: { id } });

      if (!lead) {
        throw new AppError('Lead não encontrado', 404, 'NOT_FOUND');
      }

      await tx.trialLead.update({
        where: { id },
        data: { notes },
      });

      logger.info('[AdminService] Lead notes updated', { leadId: id });
    });
  }

  /**
   * Envia WhatsApp para o lead.
   * Stub para integração Evolution API - implementar quando disponível.
   */
  static async sendWhatsApp(id: string, message: string): Promise<void> {
    await (unsafePrisma as any).$transaction(async (tx: any) => {
      const lead = await tx.trialLead.findUnique({ where: { id } });

      if (!lead) {
        throw new AppError('Lead não encontrado', 404, 'NOT_FOUND');
      }

      // TODO: Integrar com Evolution API quando configurado
      // Por enquanto, apenas loga a mensagem
      logger.info('[AdminService] WhatsApp message to send', {
        leadId: id,
        whatsapp: lead.whatsapp,
        message,
      });
    });
  }

  /**
   * Gera CSV com leads filtrados.
   * Limite máximo de 1.000 registros para evitar OOM.
   */
  static async exportLeads(filters: LeadFilters): Promise<string> {
    const { data } = await this.listLeads(filters, 1, 1000);

    if (data.length === 1000) {
      logger.warn('[AdminService] Export limit reached (1000), some records were truncated');
    }

    const headers = [
      'ID',
      'Nome',
      'WhatsApp',
      'Email',
      'Loja',
      'Tipo de Negócio',
      'Cidade',
      'Estado',
      'Canal',
      'Cupom',
      'Status Trial',
      'Trial Ends At',
      'Dias Restantes',
      'Último Login',
      'Plano',
      'Onboarding',
      'VIP',
      'Criado em',
    ];

    const rows = data.map((lead) => [
      lead.id,
      lead.name,
      lead.whatsapp,
      lead.email,
      lead.storeName,
      lead.businessType,
      lead.city,
      lead.state,
      lead.howFound,
      lead.couponCode || '',
      lead.trialStatus,
      lead.trialEndsAt?.toISOString() || '',
      lead.daysRemaining.toString(),
      lead.lastLoginAt?.toISOString() || '',
      lead.planType,
      lead.onboardingCompleted ? 'Sim' : 'Não',
      lead.isVip ? 'Sim' : 'Não',
      lead.createdAt.toISOString(),
    ]);

    const csvContent = [
      headers.join(','),
      ...rows.map((row) => row.map((cell) => `"${cell}"`).join(',')),
    ].join('\n');

    logger.info('[AdminService] Leads exported', {
      filters,
      count: data.length,
    });

    return csvContent;
  }

  /**
   * Retorna métricas de growth.
   */
  static async getGrowthMetrics(): Promise<GrowthMetrics> {
    const rawPrisma = (unsafePrisma as any)._prisma;
    const now = new Date();
    const oneWeekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const oneMonthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    // Trials ativos (excluindo expirados e convertidos)
    const trialsAtivos = await (unsafePrisma as any).trialLead.count({
      where: {
        trialStatus: { in: [TrialStatus.ACTIVE, TrialStatus.PENDING] },
      },
    });

    // Novos trials na semana
    const novosTrialsSemana = await (unsafePrisma as any).trialLead.count({
      where: { createdAt: { gte: oneWeekAgo } },
    });

    // Novos trials no mês
    const novosTrialsMes = await (unsafePrisma as any).trialLead.count({
      where: { createdAt: { gte: oneMonthAgo } },
    });

    // Taxa de conversão (30 dias)
    const trials30Dias = await (unsafePrisma as any).trialLead.count({
      where: { createdAt: { lt: thirtyDaysAgo } },
    });
    const conversoes30Dias = await (unsafePrisma as any).trialLead.count({
      where: {
        trialStatus: TrialStatus.CONVERTED,
        updatedAt: { gte: thirtyDaysAgo },
      },
    });
    const taxaConversao = trials30Dias > 0
      ? Math.round((conversoes30Dias / trials30Dias) * 100)
      : 0;

    // MRR - usar raw query para aggregate
    const mrrResult = await rawPrisma.$queryRawUnsafe(`
      SELECT COALESCE(SUM(amount), 0) as total
      FROM "Subscription"
      WHERE status = 'ACTIVE' AND amount > 0
    `) as [{ total: number }];
    const mrri = (mrrResult[0]?.total || 0) / 100;

    // Churn do mês
    const churnMes = await (unsafePrisma as any).subscription.count({
      where: {
        status: 'CANCELLED',
        cancelledAt: { gte: oneMonthAgo },
      },
    });

    // Leads por canal (howFound)
    const canalCounts = await (unsafePrisma as any).trialLead.groupBy({
      by: ['howFound'],
      _count: { howFound: true },
    });
    const leadsPorCanal = canalCounts.map((c: any) => ({
      label: c.howFound || 'Outro',
      value: c._count.howFound,
    }));

    // Conversões por mês (últimos 12 meses) - usando GROUP BY no banco
    // Evita carregar milhares de registros em memória para grouping no JS
    const twelveMonthsAgo = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const conversoesPorMesSql = `
      SELECT
        TO_CHAR(DATE_TRUNC('month', created_at), 'YYYY-MM') as month,
        COUNT(*) as trials,
        COUNT(*) FILTER (WHERE trial_status = 'CONVERTED') as conversoes
      FROM "TrialLead"
      WHERE created_at >= $1
      GROUP BY DATE_TRUNC('month', created_at)
      ORDER BY month
    `;
    const monthlyRaw = await rawPrisma.$queryRawUnsafe(conversoesPorMesSql, twelveMonthsAgo) as Array<{
      month: string;
      trials: bigint;
      conversoes: bigint;
    }>;

    // Fill in missing months with zeros
    const monthlyData: Record<string, { trials: number; conversoes: number }> = {};
    for (let i = 0; i < 12; i++) {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      monthlyData[key] = { trials: 0, conversoes: 0 };
    }
    for (const row of monthlyRaw) {
      monthlyData[row.month] = {
        trials: Number(row.trials),
        conversoes: Number(row.conversoes),
      };
    }

    const conversoesPorMes = Object.entries(monthlyData)
      .map(([month, data]) => ({
        month,
        trials: data.trials,
        conversoes: data.conversoes,
      }))
      .sort((a, b) => a.month.localeCompare(b.month));

    // Top cupons
    const cupomCounts = await (unsafePrisma as any).trialLead.groupBy({
      by: ['couponCode'],
      where: { couponCode: { not: null } },
      _count: { couponCode: true },
      orderBy: { _count: { couponCode: 'desc' } },
      take: 10,
    });
    const topCupons = cupomCounts
      .filter((c: any) => c.couponCode)
      .map((c: any) => ({
        code: c.couponCode,
        count: c._count.couponCode,
      }));

    // Top afiliados
    const afiliadoCounts = await (unsafePrisma as any).trialLead.groupBy({
      by: ['affiliateId'],
      where: { affiliateId: { not: null } },
      _count: { affiliateId: true },
      orderBy: { _count: { affiliateId: 'desc' } },
      take: 10,
    });
    const topAfiliados = afiliadoCounts
      .filter((a: any) => a.affiliateId)
      .map((a: any) => ({
        id: a.affiliateId,
        count: a._count.affiliateId,
      }));

    return {
      trialsAtivos,
      novosTrialsSemana,
      novosTrialsMes,
      taxaConversao,
      mrri,
      churnMes,
      leadsPorCanal,
      conversoesPorMes,
      topCupons,
      topAfiliados,
    };
  }
}
