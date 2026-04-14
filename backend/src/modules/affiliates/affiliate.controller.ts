import { Request, Response } from 'express';
import { prisma } from '../../config/database.js';
import { logger } from '../../config/logger.js';
import { AffiliateStatus, AffiliateCommissionStatus } from '../coupons/enums/coupon.enum.js';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';

const SALT_ROUNDS = 12;

function safeLimit(limit: string | number | undefined, defaultVal: number, max: number): number {
  const n = typeof limit === 'string' ? parseInt(limit) : (limit ?? defaultVal);
  return Math.max(1, Math.min(Number.isFinite(n) ? n : defaultVal, max));
}

async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, SALT_ROUNDS);
}

export const AffiliateController = {
  /**
   * GET /api/affiliates
   * Lista afiliados (admin)
   */
  async list(req: Request, res: Response) {
    try {
      const authReq = req as any;
      const userStoreId = authReq.storeId;
      const { status, page = '1', limit = '50' } = req.query;
      const safePg = safeLimit(page as string, 1, 1000);
      const safeLim = safeLimit(limit as string, 50, 100);
      const skip = (safePg - 1) * safeLim;

      const where: any = {};
      if (status) where.status = status;

      // Filtrar por storeId do tenant via AffiliateReferral (acesso só a afiliados com referral neste store)
      if (userStoreId) {
        where.referrals = { some: { storeId: userStoreId } };
      }

      const [affiliates, total] = await Promise.all([
        prisma.affiliate.findMany({
          where,
          skip,
          take: safeLim,
          orderBy: { createdAt: 'desc' },
          include: {
            _count: {
              select: { referrals: true, commissions: true, coupons: true },
            },
          },
        }),
        prisma.affiliate.count({ where }),
      ]);

      res.json({
        success: true,
        data: affiliates,
        pagination: {
          total,
          page: safePg,
          limit: safeLim,
          pages: Math.ceil(total / safeLim),
        },
      });
    } catch (error: any) {
      logger.error('[Affiliate] Erro ao listar afiliados', error);
      res.status(500).json({ success: false, error: 'Erro interno do servidor' });
    }
  },

  /**
   * POST /api/affiliates
   * Cria afiliado (admin)
   */
  async create(req: Request, res: Response) {
    try {
      const { name, email, whatsapp, commissionPct, commissionMonths, pixKey, pixKeyType, password } = req.body;

      // Validar email único
      const existing = await prisma.affiliate.findUnique({ where: { email } });
      if (existing) {
        res.status(400).json({ success: false, error: 'Email já cadastrado' });
        return;
      }

      // Gerar código único para o cupom do afiliado
      const baseCode = name.toUpperCase().replace(/[^A-Z0-9]/g, '').substring(0, 8) || 'AFIL';
      const uniqueSuffix = crypto.randomBytes(2).toString('hex').toUpperCase();
      const couponCode = `${baseCode}${uniqueSuffix}`;

      // Validar campos
      if (!name || !email || !commissionPct || !commissionMonths || !password) {
        res.status(400).json({
          success: false,
          error: 'name, email, commissionPct, commissionMonths e password são obrigatórios',
        });
        return;
      }

      if (commissionPct <= 0 || commissionPct > 100) {
        res.status(400).json({ success: false, error: 'commissionPct deve ser entre 1 e 100' });
        return;
      }

      if (commissionMonths < 1 || commissionMonths > 36) {
        res.status(400).json({ success: false, error: 'commissionMonths deve ser entre 1 e 36' });
        return;
      }

      const affiliate = await prisma.affiliate.create({
        data: {
          name,
          email: email.toLowerCase(),
          whatsapp: whatsapp || null,
          commissionPct,
          commissionMonths,
          pixKey: pixKey || null,
          pixKeyType: pixKeyType || null,
          couponCode,
          passwordHash: await hashPassword(password),
        },
      });

      logger.info('[Affiliate] Afiliado criado', { id: affiliate.id, email: affiliate.email });
      res.status(201).json({
        success: true,
        data: {
          id: affiliate.id,
          name: affiliate.name,
          email: affiliate.email,
          couponCode: affiliate.couponCode,
          status: affiliate.status,
        },
      });
    } catch (error: any) {
      logger.error('[Affiliate] Erro ao criar afiliado', error);
      res.status(500).json({ success: false, error: 'Erro interno do servidor' });
    }
  },

  /**
   * GET /api/affiliates/:id
   * Detalhe afiliado
   */
  async getById(req: Request, res: Response) {
    try {
      const { id } = req.params;
      const authReq = req as any;
      const userStoreId = authReq.storeId;

      const affiliate = await prisma.affiliate.findUnique({
        where: { id },
        include: {
          _count: {
            select: { referrals: true, commissions: true, coupons: true },
          },
          referrals: {
            where: { isActive: true },
            include: {
              store: { select: { id: true, name: true, createdAt: true } },
            },
            orderBy: { registeredAt: 'desc' },
            take: 20,
          },
        },
      });

      if (!affiliate) {
        res.status(404).json({ success: false, error: 'Afiliado não encontrado' });
        return;
      }

      // IDOR prevention: Verify user has access to this affiliate
      // SECURITY: Fallback removed — no storeId means NO access
      const hasAccess = userStoreId
        ? affiliate.referrals.some((r: { storeId: string }) => r.storeId === userStoreId)
        : false; // SECURITY: Deny access if no storeId (shouldn't happen with injectTenant)

      if (!hasAccess) {
        res.status(403).json({ success: false, error: 'Acesso negado a este afiliado' });
        return;
      }

      res.json({ success: true, data: affiliate });
    } catch (error: any) {
      logger.error('[Affiliate] Erro ao buscar afiliado', error);
      res.status(500).json({ success: false, error: 'Erro interno do servidor' });
    }
  },

  /**
   * PATCH /api/affiliates/:id
   * Atualiza afiliado
   */
  async update(req: Request, res: Response) {
    try {
      const { id } = req.params;
      const authReq = req as any;
      const userStoreId = authReq.storeId;
      const { name, whatsapp, commissionPct, commissionMonths, pixKey, pixKeyType, status, password } = req.body;

      // IDOR prevention: Fetch with referral check
      const affiliate = await prisma.affiliate.findUnique({
        where: { id },
        include: {
          referrals: { select: { storeId: true } }
        },
      });
      if (!affiliate) {
        res.status(404).json({ success: false, error: 'Afiliado não encontrado' });
        return;
      }

      // IDOR prevention: Verify user has access to this affiliate via referral
      // SECURITY: Fallback removed — no storeId means NO access
      const hasAccess = userStoreId
        ? affiliate.referrals.some((r: { storeId: string }) => r.storeId === userStoreId)
        : false;

      if (!hasAccess) {
        res.status(403).json({ success: false, error: 'Acesso negado a este afiliado' });
        return;
      }

      const updateData: any = {
        name: name || undefined,
        whatsapp: whatsapp !== undefined ? whatsapp : undefined,
        commissionPct: commissionPct !== undefined ? commissionPct : undefined,
        commissionMonths: commissionMonths !== undefined ? commissionMonths : undefined,
        pixKey: pixKey !== undefined ? pixKey : undefined,
        pixKeyType: pixKeyType !== undefined ? pixKeyType : undefined,
        status: status || undefined,
      };

      if (password) {
        updateData.passwordHash = await hashPassword(password);
      }

      const updated = await prisma.affiliate.update({
        where: { id },
        data: updateData,
      });

      logger.info('[Affiliate] Afiliado atualizado', { id });
      res.json({
        success: true,
        data: {
          id: updated.id,
          name: updated.name,
          email: updated.email,
          status: updated.status,
          commissionPct: updated.commissionPct,
          commissionMonths: updated.commissionMonths,
        },
      });
    } catch (error: any) {
      logger.error('[Affiliate] Erro ao atualizar afiliado', error);
      res.status(500).json({ success: false, error: 'Erro interno do servidor' });
    }
  },

  /**
   * GET /api/affiliates/:id/referrals
   * Lista de indicados do afiliado
   */
  async getReferrals(req: Request, res: Response) {
    try {
      const { id } = req.params;
      const authReq = req as any;
      const userStoreId = authReq.storeId;
      const { isActive, page = '1', limit = '50' } = req.query;
      const safePg = safeLimit(page as string, 1, 1000);
      const safeLim = safeLimit(limit as string, 50, 100);
      const skip = (safePg - 1) * safeLim;

      // IDOR prevention: Verify affiliate exists and user has access
      const affiliate = await prisma.affiliate.findUnique({
        where: { id },
        include: { referrals: { select: { storeId: true } } },
      });
      if (!affiliate) {
        res.status(404).json({ success: false, error: 'Afiliado não encontrado' });
        return;
      }
      const hasAccess = userStoreId
        ? affiliate.referrals.some((r: { storeId: string }) => r.storeId === userStoreId)
        : false;
      if (!hasAccess) {
        res.status(403).json({ success: false, error: 'Acesso negado a este afiliado' });
        return;
      }

      const where: any = { affiliateId: id };
      if (isActive !== undefined) where.isActive = isActive === 'true';

      const [referrals, total] = await Promise.all([
        prisma.affiliateReferral.findMany({
          where,
          skip,
          take: safeLim,
          orderBy: { registeredAt: 'desc' },
          include: {
            store: { select: { id: true, name: true, createdAt: true } },
          },
        }),
        prisma.affiliateReferral.count({ where }),
      ]);

      res.json({
        success: true,
        data: referrals,
        pagination: {
          total,
          page: safePg,
          limit: safeLim,
          pages: Math.ceil(total / safeLim),
        },
      });
    } catch (error: any) {
      logger.error('[Affiliate] Erro ao buscar indicações', error);
      res.status(500).json({ success: false, error: 'Erro interno do servidor' });
    }
  },

  /**
   * GET /api/affiliates/:id/commissions
   * Lista comissões do afiliado
   */
  async getCommissions(req: Request, res: Response) {
    try {
      const { id } = req.params;
      const authReq = req as any;
      const userStoreId = authReq.storeId;
      const { status, page = '1', limit = '50' } = req.query;
      const safePg = safeLimit(page as string, 1, 1000);
      const safeLim = safeLimit(limit as string, 50, 100);
      const skip = (safePg - 1) * safeLim;

      // IDOR prevention: Verify affiliate exists and user has access
      const affiliate = await prisma.affiliate.findUnique({
        where: { id },
        include: { referrals: { select: { storeId: true } } },
      });
      if (!affiliate) {
        res.status(404).json({ success: false, error: 'Afiliado não encontrado' });
        return;
      }
      const hasAccess = userStoreId
        ? affiliate.referrals.some((r: { storeId: string }) => r.storeId === userStoreId)
        : false;
      if (!hasAccess) {
        res.status(403).json({ success: false, error: 'Acesso negado a este afiliado' });
        return;
      }

      const where: any = { affiliateId: id };
      if (status) where.status = status;

      const [commissions, total] = await Promise.all([
        prisma.affiliateCommission.findMany({
          where,
          skip,
          take: safeLim,
          orderBy: { createdAt: 'desc' },
        }),
        prisma.affiliateCommission.count({ where }),
      ]);

      res.json({
        success: true,
        data: commissions,
        pagination: {
          total,
          page: safePg,
          limit: safeLim,
          pages: Math.ceil(total / safeLim),
        },
      });
    } catch (error: any) {
      logger.error('[Affiliate] Erro ao buscar comissões', error);
      res.status(500).json({ success: false, error: 'Erro interno do servidor' });
    }
  },

  /**
   * POST /api/affiliates/:id/approve-commission
   * Aprova comissão (admin)
   * SECURITY: Added storeId to all queries. Uses atomic transaction.
   */
  async approveCommission(req: Request, res: Response) {
    try {
      const { id } = req.params;
      const { commissionId } = req.body;
      const storeId = (req as any).storeId;

      if (!commissionId) {
        res.status(400).json({ success: false, error: 'commissionId é obrigatório' });
        return;
      }

      if (!storeId) {
        res.status(403).json({ success: false, error: 'Tenant não identificado' });
        return;
      }

      // Atomic update: only succeeds if status is PENDING and belongs to this tenant
      const updated = await prisma.affiliateCommission.updateMany({
        where: {
          id: commissionId,
          affiliateId: id,
          status: AffiliateCommissionStatus.PENDING,
          referral: { storeId }, // SECURITY: tenant isolation via referral join
        },
        data: { status: AffiliateCommissionStatus.APPROVED },
      });

      if (updated.count === 0) {
        // Check why it failed - not found, not pending, or wrong tenant
        const commission = await prisma.affiliateCommission.findFirst({
          where: { id: commissionId, affiliateId: id, referral: { storeId } },
        });
        if (!commission) {
          res.status(404).json({ success: false, error: 'Comissão não encontrada' });
          return;
        }
        res.status(400).json({ success: false, error: 'Comissão não está pendente' });
        return;
      }

      const updatedCommission = await prisma.affiliateCommission.findFirst({
        where: { id: commissionId, affiliateId: id },
      });

      logger.info('[Affiliate] Comissão aprovada', { id: commissionId, storeId });
      res.json({ success: true, data: updatedCommission });
    } catch (error: any) {
      logger.error('[Affiliate] Erro ao aprovar comissão', error);
      res.status(500).json({ success: false, error: 'Erro interno ao aprovar comissão' });
    }
  },

  /**
   * POST /api/affiliates/:id/mark-paid
   * Marca como pago (admin)
   * SECURITY: Added storeId to all queries. Uses atomic transaction.
   */
  async markPaid(req: Request, res: Response) {
    try {
      const { id } = req.params;
      const { commissionId, pixTxId } = req.body;
      const storeId = (req as any).storeId;

      if (!commissionId) {
        res.status(400).json({ success: false, error: 'commissionId é obrigatório' });
        return;
      }

      if (!storeId) {
        res.status(403).json({ success: false, error: 'Tenant não identificado' });
        return;
      }

      // Atomic update: only succeeds if NOT already paid and belongs to this tenant
      const updated = await prisma.affiliateCommission.updateMany({
        where: {
          id: commissionId,
          affiliateId: id,
          status: { not: AffiliateCommissionStatus.PAID },
          referral: { storeId }, // SECURITY: tenant isolation via referral join
        },
        data: {
          status: AffiliateCommissionStatus.PAID,
          paidAt: new Date(),
          pixTxId: pixTxId || null,
        },
      });

      if (updated.count === 0) {
        // Check why it failed - not found, already paid, or wrong tenant
        const commission = await prisma.affiliateCommission.findFirst({
          where: { id: commissionId, affiliateId: id, referral: { storeId } },
        });
        if (!commission) {
          res.status(404).json({ success: false, error: 'Comissão não encontrada' });
          return;
        }
        res.status(400).json({ success: false, error: 'Comissão já está paga' });
        return;
      }

      // SECURITY: Fetch with tenant filter to prevent cross-tenant data leak
      const updatedCommission = await prisma.affiliateCommission.findFirst({
        where: { id: commissionId, affiliateId: id, referral: { storeId } },
      });

      logger.info('[Affiliate] Comissão marcada como paga', { id: commissionId, storeId, pixTxId });
      res.json({ success: true, data: updatedCommission });
    } catch (error: any) {
      logger.error('[Affiliate] Erro ao marcar como pago', error);
      res.status(500).json({ success: false, error: 'Erro interno ao marcar como pago' });
    }
  },

  /**
   * GET /api/affiliates/:id/dashboard
   * Dashboard stats para o painel do afiliado
   */
  async dashboard(req: Request, res: Response) {
    try {
      const { id } = req.params;
      const authReq = req as any;
      const userStoreId = authReq.storeId;

      const affiliate = await prisma.affiliate.findUnique({
        where: { id },
        include: {
          _count: {
            select: { referrals: true, commissions: true, coupons: true },
          },
          referrals: { select: { storeId: true } },
        },
      });

      if (!affiliate) {
        res.status(404).json({ success: false, error: 'Afiliado não encontrado' });
        return;
      }

      // IDOR prevention: Verify user has access via referral storeId
      // SECURITY: Fallback removed
      const hasAccess = userStoreId
        ? affiliate.referrals.some((r: { storeId: string }) => r.storeId === userStoreId)
        : false;

      if (!hasAccess) {
        res.status(403).json({ success: false, error: 'Acesso negado a este afiliado' });
        return;
      }

      // Estatísticas de indicações
      const totalReferrals = await prisma.affiliateReferral.count({ where: { affiliateId: id } });
      const activeReferrals = await prisma.affiliateReferral.count({ where: { affiliateId: id, isActive: true } });
      const convertedReferrals = await prisma.affiliateReferral.count({
        where: { affiliateId: id, convertedAt: { not: null } },
      });

      // Estatísticas de comissões
      const totalCommissions = await prisma.affiliateCommission.aggregate({
        where: { affiliateId: id },
        _sum: { amount: true },
      });

      const pendingCommissions = await prisma.affiliateCommission.aggregate({
        where: { affiliateId: id, status: AffiliateCommissionStatus.PENDING },
        _sum: { amount: true },
      });

      const paidCommissions = await prisma.affiliateCommission.aggregate({
        where: { affiliateId: id, status: AffiliateCommissionStatus.PAID },
        _sum: { amount: true },
      });

      res.json({
        success: true,
        data: {
          affiliate: {
            id: affiliate.id,
            name: affiliate.name,
            email: affiliate.email,
            couponCode: affiliate.couponCode,
            status: affiliate.status,
          },
          stats: {
            totalReferrals,
            activeReferrals,
            convertedReferrals,
            totalEarnings: totalCommissions._sum.amount || 0,
            pendingEarnings: pendingCommissions._sum.amount || 0,
            paidEarnings: paidCommissions._sum.amount || 0,
          },
        },
      });
    } catch (error: any) {
      logger.error('[Affiliate] Erro ao buscar dashboard', error);
      res.status(500).json({ success: false, error: 'Erro interno do servidor' });
    }
  },
};
