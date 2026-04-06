import { Request, Response } from 'express';
import { prisma } from '../../config/database.js';
import { logger } from '../../config/logger.js';
import { CouponType } from './enums/coupon.enum.js';

export const CouponController = {
  /**
   * GET /api/coupons
   * Lista cupons (admin)
   */
  async list(req: Request, res: Response) {
    try {
      const { isActive, type, affiliateId, page = '1', limit = '50' } = req.query;
      const skip = (parseInt(page as string) - 1) * parseInt(limit as string);

      const where: any = {};
      if (isActive !== undefined) where.isActive = isActive === 'true';
      if (type) where.type = type;
      if (affiliateId) where.affiliateId = affiliateId;

      const [coupons, total] = await Promise.all([
        prisma.coupon.findMany({
          where,
          skip,
          take: parseInt(limit as string),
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
          page: parseInt(page as string),
          limit: parseInt(limit as string),
          pages: Math.ceil(total / parseInt(limit as string)),
        },
      });
    } catch (error: any) {
      logger.error('[Coupon] Erro ao listar cupons', error);
      res.status(500).json({ success: false, error: error.message });
    }
  },

  /**
   * POST /api/coupons
   * Cria cupom (admin)
   */
  async create(req: Request, res: Response) {
    try {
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

      // Validar código único
      const existing = await prisma.coupon.findUnique({ where: { code } });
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

      // ValidarBenefícios según tipo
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

      logger.info('[Coupon] Cupom criado', { id: coupon.id, code: coupon.code });
      res.status(201).json({ success: true, data: coupon });
    } catch (error: any) {
      logger.error('[Coupon] Erro ao criar cupom', error);
      res.status(500).json({ success: false, error: error.message });
    }
  },

  /**
   * GET /api/coupons/:id
   * Detalhe cupom
   */
  async getById(req: Request, res: Response) {
    try {
      const { id } = req.params;
      const coupon = await prisma.coupon.findUnique({
        where: { id },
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
      res.status(500).json({ success: false, error: error.message });
    }
  },

  /**
   * PATCH /api/coupons/:id
   * Atualiza cupom
   */
  async update(req: Request, res: Response) {
    try {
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

      const coupon = await prisma.coupon.findUnique({ where: { id } });
      if (!coupon) {
        res.status(404).json({ success: false, error: 'Cupom não encontrado' });
        return;
      }

      // Se mudar código, verificarunique
      if (code && code !== coupon.code) {
        const existing = await prisma.coupon.findUnique({ where: { code } });
        if (existing) {
          res.status(400).json({ success: false, error: 'Código já existe' });
          return;
        }
      }

      const updated = await prisma.coupon.update({
        where: { id },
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

      logger.info('[Coupon] Cupom atualizado', { id: updated.id });
      res.json({ success: true, data: updated });
    } catch (error: any) {
      logger.error('[Coupon] Erro ao atualizar cupom', error);
      res.status(500).json({ success: false, error: error.message });
    }
  },

  /**
   * DELETE /api/coupons/:id
   * Desativa cupom (soft delete)
   */
  async delete(req: Request, res: Response) {
    try {
      const { id } = req.params;
      const coupon = await prisma.coupon.findUnique({ where: { id } });
      if (!coupon) {
        res.status(404).json({ success: false, error: 'Cupom não encontrado' });
        return;
      }

      const updated = await prisma.coupon.update({
        where: { id },
        data: { isActive: false },
      });

      logger.info('[Coupon] Cupom desativado', { id });
      res.json({ success: true, data: updated });
    } catch (error: any) {
      logger.error('[Coupon] Erro ao desativar cupom', error);
      res.status(500).json({ success: false, error: error.message });
    }
  },

  /**
   * GET /api/coupons/validate/:code
   * Valida cupom (usado no cadastro)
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

      // Verificarse está ativo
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
      res.status(500).json({ success: false, error: error.message });
    }
  },

  /**
   * POST /api/coupons/:id/increment-usage
   * Incrementa contagem de uso (chamado após cadastro validado)
   * ATOMIC: Uses transaction with FOR UPDATE lock to prevent race conditions
   */
  async incrementUsage(req: Request, res: Response) {
    try {
      const { id } = req.params;

      // Use atomic transaction with FOR UPDATE lock to prevent race conditions
      const result = await prisma.$transaction(async (tx: typeof prisma) => {
        // Acquire row-level lock with FOR UPDATE to prevent race conditions
        // This ensures concurrent requests are serialized at this point
        const coupon = await tx.$queryRaw<{ id: string; maxUses: number | null; usedCount: number }[]>`
          SELECT id, "maxUses", "usedCount" FROM coupons WHERE id = ${id} FOR UPDATE
        `;

        if (!coupon || coupon.length === 0) {
          throw { code: 'NOT_FOUND', message: 'Cupom não encontrado' };
        }

        const couponData = coupon[0];

        if (couponData.maxUses !== null && couponData.usedCount >= couponData.maxUses) {
          throw { code: 'EXHAUSTED', message: 'Cupom atingiu limite de uso' };
        }

        const updated = await tx.coupon.update({
          where: { id },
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
      res.status(500).json({ success: false, error: error.message });
    }
  },
};