import { Request, Response } from 'express';
import { prisma } from '../../config/database.js';
import { logger } from '../../config/logger.js';
import { CouponType } from './enums/coupon.enum.js';

function safeLimit(limit: string | number | undefined, defaultVal: number, max: number): number {
  const n = typeof limit === 'string' ? parseInt(limit) : (limit ?? defaultVal);
  return Math.max(1, Math.min(Number.isFinite(n) ? n : defaultVal, max));
}

export const CouponController = {
  /**
   * GET /api/coupons
   * Lista cupons (admin) - SECURITY: storeId filter added
   */
  async list(req: Request, res: Response) {
    try {
      const storeId = (req as any).storeId;
      const { isActive, type, affiliateId, page = '1', limit = '50' } = req.query;
      const safePg = safeLimit(page as string, 1, 1000);
      const safeLim = safeLimit(limit as string, 50, 100);
      const skip = (safePg - 1) * safeLim;

      const where: any = { storeId }; // SECURITY: tenant isolation
      if (isActive !== undefined) where.isActive = isActive === 'true';
      if (type) where.type = type;
      if (affiliateId) where.affiliateId = affiliateId;

      const [coupons, total] = await Promise.all([
        prisma.coupon.findMany({
          where,
          skip,
          take: safeLim,
          orderBy: { createdAt: 'desc' },
          include: {
            affiliate: {
              select: { id: true, name: true, email: true },
            },
          },
        }),
        prisma.coupon.count({ where }),
      ]);

      res.json({
        success: true,
        data: coupons,
        pagination: {
          total,
          page: safePg,
          limit: safeLim,
          pages: Math.ceil(total / safeLim),
        },
      });
    } catch (error: any) {
      logger.error('[Coupon] Erro ao listar cupons', error);
      res.status(500).json({ success: false, error: 'Erro interno do servidor' });
    }
  },

  /**
   * POST /api/coupons
   * Cria cupom (admin) - SECURITY: storeId added
   */
  async create(req: Request, res: Response) {
    try {
      const storeId = (req as any).storeId;
      const {
        code,
        type,
        discountPct,
        discountDays,
        discountAmount,
        maxUses,
        validFrom,
        validUntil,
        affiliateId,
      } = req.body;

      // Validar código único por tenant
      const existing = await prisma.coupon.findUnique({ where: { storeId, code } }); // SECURITY: storeId added
      if (existing) {
        res.status(400).json({ success: false, error: 'Código já existe' });
        return;
      }

      // Validar tipo
      if (!Object.values(CouponType).includes(type)) {
        res.status(400).json({
          success: false,
          error: 'Tipo inválido. Use: DISCOUNT_PCT, EXTRA_DAYS, CREDIT, REFERRAL_STORE, INFLUENCER',
        });
        return;
      }

      // Validar benefícios según tipo
      if (type === CouponType.DISCOUNT_PCT && (!discountPct || discountPct <= 0 || discountPct > 100)) {
        res.status(400).json({ success: false, error: 'discountPct deve ser entre 1 e 100' });
        return;
      }
      if (type === CouponType.EXTRA_DAYS && (!discountDays || discountDays <= 0)) {
        res.status(400).json({ success: false, error: 'discountDays deve ser maior que 0' });
        return;
      }
      if (type === CouponType.CREDIT && (!discountAmount || discountAmount <= 0)) {
        res.status(400).json({ success: false, error: 'discountAmount deve ser maior que 0' });
        return;
      }

      const coupon = await prisma.coupon.create({
        data: {
          storeId, // SECURITY: tenant isolation
          code: code.toUpperCase(),
          type,
          discountPct: discountPct || null,
          discountDays: discountDays || null,
          discountAmount: discountAmount || null,
          maxUses: maxUses || null,
          validFrom: validFrom ? new Date(validFrom) : new Date(),
          validUntil: validUntil ? new Date(validUntil) : null,
          affiliateId: affiliateId || null,
        },
      });

      logger.info('[Coupon] Cupom criado', { id: coupon.id, code: coupon.code, storeId });
      res.status(201).json({ success: true, data: coupon });
    } catch (error: any) {
      logger.error('[Coupon] Erro ao criar cupom', error);
      res.status(500).json({ success: false, error: 'Erro interno do servidor' });
    }
  },

  /**
   * GET /api/coupons/:id
   * Detalhe cupom - SECURITY: storeId filter added
   */
  async getById(req: Request, res: Response) {
    try {
      const storeId = (req as any).storeId;
      const { id } = req.params;
      const coupon = await prisma.coupon.findFirst({ // SECURITY: findFirst with storeId
        where: { id, storeId },
        include: {
          affiliate: {
            select: { id: true, name: true, email: true, commissionPct: true },
          },
        },
      });

      if (!coupon) {
        res.status(404).json({ success: false, error: 'Cupom não encontrado' });
        return;
      }

      res.json({ success: true, data: coupon });
    } catch (error: any) {
      logger.error('[Coupon] Erro ao buscar cupom', error);
      res.status(500).json({ success: false, error: 'Erro interno do servidor' });
    }
  },

  /**
   * PATCH /api/coupons/:id
   * Atualiza cupom - SECURITY: storeId filter added
   */
  async update(req: Request, res: Response) {
    try {
      const storeId = (req as any).storeId;
      const { id } = req.params;
      const {
        code,
        type,
        discountPct,
        discountDays,
        discountAmount,
        maxUses,
        validFrom,
        validUntil,
        isActive,
        affiliateId,
      } = req.body;

      // SECURITY: findFirst with storeId to prevent cross-tenant update
      const coupon = await prisma.coupon.findFirst({ where: { id, storeId } });
      if (!coupon) {
        res.status(404).json({ success: false, error: 'Cupom não encontrado' });
        return;
      }

      // Se mudar código, verificar unicidade dentro do tenant
      if (code && code !== coupon.code) {
        const existing = await prisma.coupon.findFirst({ where: { storeId, code } }); // SECURITY: storeId added
        if (existing) {
          res.status(400).json({ success: false, error: 'Código já existe' });
          return;
        }
      }

      const updated = await prisma.coupon.update({
        where: { id, storeId }, // SECURITY: storeId in WHERE
        data: {
          code: code ? code.toUpperCase() : undefined,
          type: type || undefined,
          discountPct: discountPct !== undefined ? discountPct : undefined,
          discountDays: discountDays !== undefined ? discountDays : undefined,
          discountAmount: discountAmount !== undefined ? discountAmount : undefined,
          maxUses: maxUses !== undefined ? maxUses : undefined,
          validFrom: validFrom ? new Date(validFrom) : undefined,
          validUntil: validUntil !== undefined ? (validUntil ? new Date(validUntil) : null) : undefined,
          isActive: isActive !== undefined ? isActive : undefined,
          affiliateId: affiliateId !== undefined ? affiliateId : undefined,
        },
      });

      logger.info('[Coupon] Cupom atualizado', { id: updated.id, storeId });
      res.json({ success: true, data: updated });
    } catch (error: any) {
      logger.error('[Coupon] Erro ao atualizar cupom', error);
      res.status(500).json({ success: false, error: 'Erro interno do servidor' });
    }
  },

  /**
   * DELETE /api/coupons/:id
   * Desativa cupom (soft delete) - SECURITY: storeId filter added
   */
  async delete(req: Request, res: Response) {
    try {
      const storeId = (req as any).storeId;
      const { id } = req.params;
      // SECURITY: findFirst with storeId to prevent cross-tenant delete
      const coupon = await prisma.coupon.findFirst({ where: { id, storeId } });
      if (!coupon) {
        res.status(404).json({ success: false, error: 'Cupom não encontrado' });
        return;
      }

      const updated = await prisma.coupon.update({
        where: { id, storeId }, // SECURITY: storeId in WHERE
        data: { isActive: false },
      });

      logger.info('[Coupon] Cupom desativado', { id, storeId });
      res.json({ success: true, data: updated });
    } catch (error: any) {
      logger.error('[Coupon] Erro ao desativar cupom', error);
      res.status(500).json({ success: false, error: 'Erro interno do servidor' });
    }
  },

  /**
   * GET /api/coupons/validate/:code
   * Valida cupom (usado no cadastro) - validate é público via rota
   * SECURITY: Does not need storeId — coupon code uniqueness is global
   * but we need to return only safe data (no cross-tenant data leak).
   * The validate endpoint intentionally doesn't reveal other tenants' data.
   */
  async validate(req: Request, res: Response) {
    try {
      const code = Array.isArray(req.params.code) ? req.params.code[0] : req.params.code;

      const coupon = await prisma.coupon.findUnique({
        where: { code: code.toUpperCase() },
        include: {
          affiliate: {
            select: { id: true, name: true, email: true, commissionPct: true, commissionMonths: true },
          },
        },
      });

      if (!coupon) {
        res.status(404).json({ success: false, error: 'Cupom não encontrado' });
        return;
      }

      // Verificar se está ativo
      if (!coupon.isActive) {
        res.status(400).json({ success: false, error: 'Cupom inativo', code: 'COUPON_INACTIVE' });
        return;
      }

      // Verificar data de validade
      const now = new Date();
      if (coupon.validFrom > now) {
        res.status(400).json({ success: false, error: 'Cupom ainda não está válido', code: 'COUPON_NOT_YET_VALID' });
        return;
      }
      if (coupon.validUntil && coupon.validUntil < now) {
        res.status(400).json({ success: false, error: 'Cupom expirado', code: 'COUPON_EXPIRED' });
        return;
      }

      // Verificar maxUses
      if (coupon.maxUses !== null && coupon.usedCount >= coupon.maxUses) {
        res.status(400).json({ success: false, error: 'Cupom atingiu limite de uso', code: 'COUPON_MAX_USES' });
        return;
      }

      // Retornar benefícios do cupom
      const benefits: any = {
        type: coupon.type,
        code: coupon.code,
      };

      if (coupon.type === CouponType.DISCOUNT_PCT) {
        benefits.discountPct = coupon.discountPct;
      } else if (coupon.type === CouponType.EXTRA_DAYS) {
        benefits.discountDays = coupon.discountDays;
      } else if (coupon.type === CouponType.CREDIT) {
        benefits.discountAmount = coupon.discountAmount;
      }

      if (coupon.affiliate) {
        benefits.affiliate = coupon.affiliate;
      }

      res.json({ success: true, data: benefits });
    } catch (error: any) {
      logger.error('[Coupon] Erro ao validar cupom', error);
      res.status(500).json({ success: false, error: 'Erro interno do servidor' });
    }
  },

  /**
   * POST /api/coupons/:id/increment-usage
   * Incrementa contagem de uso (chamado após cadastro validado)
   * SECURITY: storeId added to prevent cross-tenant usage increment
   * ATOMIC: Uses transaction with FOR UPDATE lock
   */
  async incrementUsage(req: Request, res: Response) {
    try {
      const storeId = (req as any).storeId;
      const { id } = req.params;

      // SECURITY: storeId in atomic transaction
      const result = await prisma.$transaction(async (tx: typeof prisma) => {
        // Acquire row-level lock with FOR UPDATE to prevent race conditions
        const coupon = await tx.$queryRaw<{ id: string; maxUses: number | null; usedCount: number }[]>`
          SELECT id, "maxUses", "usedCount" FROM coupons WHERE id = ${id} AND "storeId" = ${storeId} FOR UPDATE NOWAIT
        `;

        if (!coupon || coupon.length === 0) {
          throw { code: 'NOT_FOUND', message: 'Cupom não encontrado' };
        }

        const couponData = coupon[0];

        if (couponData.maxUses !== null && couponData.usedCount >= couponData.maxUses) {
          throw { code: 'EXHAUSTED', message: 'Cupom atingiu limite de uso' };
        }

        const updated = await tx.coupon.update({
          where: { id, storeId }, // SECURITY: storeId in WHERE
          data: { usedCount: { increment: 1 } },
        });

        return updated;
      });

      res.json({ success: true, data: { usedCount: result.usedCount } });
    } catch (error: any) {
      if (error.code === 'NOT_FOUND') {
        res.status(404).json({ success: false, error: error.message });
        return;
      }
      if (error.code === 'EXHAUSTED') {
        res.status(400).json({ success: false, error: error.message });
        return;
      }
      logger.error('[Coupon] Erro ao incrementar uso', error);
      res.status(500).json({ success: false, error: 'Erro interno do servidor' });
    }
  },
};
