import { Request, Response, NextFunction } from 'express';
import { AdminService, LeadFilters } from './admin.service.js';
import { TrialStatus } from '../../types/trial.js';
import { AuthenticatedRequest } from '../../types/index.js';
import { AppError } from '../../utils/errors.js';
import { logger } from '../../config/logger.js';
import { SecurityAuditService } from '../../services/security-audit.service.js';

export class AdminController {
  /**
   * GET /api/admin/leads
   * Lista leads com filtros e paginação.
   */
  static async listLeads(req: Request, res: Response, next: NextFunction) {
    try {
      const {
        status,
        businessType,
        state,
        channel,
        coupon,
        dateFrom,
        dateTo,
        page,
        limit,
      } = req.query;

      const filters: LeadFilters = {};

      if (status && Object.values(TrialStatus).includes(status as TrialStatus)) {
        filters.status = status as TrialStatus;
      }
      if (businessType) filters.businessType = businessType as string;
      if (state) filters.state = state as string;
      if (channel) filters.channel = channel as string;
      if (coupon) filters.coupon = coupon as string;
      if (dateFrom) filters.dateFrom = dateFrom as string;
      if (dateTo) filters.dateTo = dateTo as string;

      const pageNum = Math.max(1, parseInt(page as string) || 1);
      const limitNum = Math.min(100, Math.max(1, parseInt(limit as string) || 20));

      const result = await AdminService.listLeads(filters, pageNum, limitNum);

      res.json({
        success: true,
        items: result.data,
        pagination: result.pagination,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/admin/leads/:id
   * Detalha um lead pelo ID.
   */
  static async getLeadById(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = req.params as { id: string };
      const lead = await AdminService.getLeadById(id);

      res.json({
        success: true,
        items: lead,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /api/admin/leads/:id/extend-trial
   * Estende trial do lead por X dias.
   */
  static async extendTrial(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = req.params as { id: string };
      const { days, reason } = req.body;
      const authReq = req as AuthenticatedRequest;
      const adminUser = authReq.user;

      await AdminService.extendTrial(id, { days, reason: reason.trim() });

      logger.info('[AdminController] Trial extended', {
        leadId: id,
        adminId: adminUser?.sub,
        days,
      });

      // Audit log da ação administrativa
      await SecurityAuditService.logAdminAction({
        adminUserId: adminUser?.sub || 'unknown',
        adminEmail: (adminUser as any)?.email,
        action: 'EXTEND_TRIAL',
        targetType: 'TrialLead',
        targetId: id,
        reason: reason.trim(),
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
        metadata: { days },
      });

      res.json({
        success: true,
        message: `Trial estendido em ${days} dias`,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /api/admin/leads/:id/grant-plan
   * Concede plano gratuitamente por X meses.
   */
  static async grantPlan(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = req.params as { id: string };
      const { planType, months, reason } = req.body;
      const authReq = req as AuthenticatedRequest;
      const adminUser = authReq.user;

      await AdminService.grantPlan(id, {
        planType,
        months,
        reason: reason.trim(),
      });

      logger.info('[AdminController] Plan granted', {
        leadId: id,
        adminId: adminUser?.sub,
        planType,
        months,
      });

      // Audit log da ação administrativa
      await SecurityAuditService.logAdminAction({
        adminUserId: adminUser?.sub || 'unknown',
        adminEmail: (adminUser as any)?.email,
        action: 'GRANT_PLAN',
        targetType: 'TrialLead',
        targetId: id,
        reason: reason.trim(),
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
        metadata: { planType, months },
      });

      res.json({
        success: true,
        message: `Plano ${planType} concedido por ${months} meses`,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * PATCH /api/admin/leads/:id/vip
   * Atualiza flag VIP do lead.
   */
  static async updateVip(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = req.params as { id: string };
      const { isVip } = req.body;
      const authReq = req as AuthenticatedRequest;
      const adminUser = authReq.user;

      await AdminService.updateVip(id, isVip);

      logger.info('[AdminController] Lead VIP updated', {
        leadId: id,
        adminId: adminUser?.sub,
        isVip,
      });

      // Audit log da ação administrativa
      await SecurityAuditService.logAdminAction({
        adminUserId: adminUser?.sub || 'unknown',
        adminEmail: (adminUser as any)?.email,
        action: 'UPDATE_LEAD_VIP',
        targetType: 'TrialLead',
        targetId: id,
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
        metadata: { isVip },
      });

      res.json({
        success: true,
        message: isVip ? 'Lead marcado como VIP' : 'VIP removido do lead',
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * PATCH /api/admin/leads/:id/notes
   * Atualiza notas do lead.
   */
  static async updateNotes(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = req.params as { id: string };
      const { notes } = req.body;
      const authReq = req as AuthenticatedRequest;
      const adminUser = authReq.user;

      await AdminService.updateNotes(id, notes);

      logger.info('[AdminController] Lead notes updated', {
        leadId: id,
        adminId: adminUser?.sub,
      });

      // Audit log da ação administrativa
      await SecurityAuditService.logAdminAction({
        adminUserId: adminUser?.sub || 'unknown',
        adminEmail: (adminUser as any)?.email,
        action: 'UPDATE_LEAD_NOTES',
        targetType: 'TrialLead',
        targetId: id,
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });

      res.json({
        success: true,
        message: 'Notas atualizadas',
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /api/admin/leads/:id/send-whatsapp
   * Envia WhatsApp manual para o lead.
   */
  static async sendWhatsApp(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = req.params as { id: string };
      const { message } = req.body;
      const authReq = req as AuthenticatedRequest;
      const adminUser = authReq.user;

      await AdminService.sendWhatsApp(id, message.trim());

      logger.info('[AdminController] WhatsApp message sent', {
        leadId: id,
        adminId: adminUser?.sub,
      });

      // Audit log da ação administrativa
      await SecurityAuditService.logAdminAction({
        adminUserId: adminUser?.sub || 'unknown',
        adminEmail: (adminUser as any)?.email,
        action: 'SEND_WHATSAPP',
        targetType: 'TrialLead',
        targetId: id,
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });

      res.json({
        success: true,
        message: 'Mensagem enviada',
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/admin/leads/export
   * Exporta leads em CSV.
   */
  static async exportLeads(req: Request, res: Response, next: NextFunction) {
    try {
      const {
        status,
        businessType,
        state,
        channel,
        coupon,
        dateFrom,
        dateTo,
      } = req.query;

      const filters: LeadFilters = {};

      if (status && Object.values(TrialStatus).includes(status as TrialStatus)) {
        filters.status = status as TrialStatus;
      }
      if (businessType) filters.businessType = businessType as string;
      if (state) filters.state = state as string;
      if (channel) filters.channel = channel as string;
      if (coupon) filters.coupon = coupon as string;
      if (dateFrom) filters.dateFrom = dateFrom as string;
      if (dateTo) filters.dateTo = dateTo as string;

      const csv = await AdminService.exportLeads(filters);

      logger.info('[AdminController] Leads exported', {
        adminId: (req as AuthenticatedRequest).user?.sub,
        filters,
      });

      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename="leads-${Date.now()}.csv"`);
      res.send(csv);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/admin/growth/metrics
   * Retorna métricas de growth.
   */
  static async getGrowthMetrics(_req: Request, res: Response, next: NextFunction) {
    try {
      const metrics = await AdminService.getGrowthMetrics();

      res.json({
        success: true,
        items: metrics,
      });
    } catch (error) {
      next(error);
    }
  }
}
