import { Request, Response, NextFunction } from 'express';
import { QuotesService as QuoteService } from '../quotes_engine/services/quotes.service.js';
import { AuthenticatedRequest } from '../../types/index.js';

export class QuoteController {
    static async list(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const filters = req.query;
            const result = await QuoteService.list(authReq.storeId!, filters);
            res.json({ success: true, data: result });
        } catch (error) {
            next(error);
        }
    }

    static async listSellers(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const sellers = await QuoteService.listSellers(authReq.storeId!);
            res.json({ success: true, data: sellers });
        } catch (error) {
            next(error);
        }
    }

    static async preview(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const result = await QuoteService.calculateEngine(authReq.storeId!, req.body);
            res.json({ success: true, data: result });
        } catch (error) {
            next(error);
        }
    }

    static async create(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            if (!authReq.user?.sub) return res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } });
            const quote = await QuoteService.create(authReq.storeId!, authReq.user.sub, req.body);
            res.status(201).json({ success: true, data: quote });
        } catch (error) {
            next(error);
        }
    }

    static async getById(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const id = req.params.id as string;
            const quote = await QuoteService.getById(authReq.storeId!, id);
            res.json({ success: true, data: quote });
        } catch (error) {
            next(error);
        }
    }

    static async update(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const id = req.params.id as string;
            const quote = await QuoteService.update(authReq.storeId!, id, req.body);
            res.json({ success: true, data: quote });
        } catch (error) {
            next(error);
        }
    }

    static async updateStatus(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const id = req.params.id as string;
            const { status, lostReason } = req.body;
            const quote = await QuoteService.updateStatus(authReq.storeId!, id, status, lostReason);
            res.json({ success: true, data: quote });
        } catch (error) {
            next(error);
        }
    }

    static async delete(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const id = req.params.id as string;
            await QuoteService.delete(authReq.storeId!, id);
            res.json({ success: true, message: 'Orçamento excluído com sucesso.' });
        } catch (error) {
            next(error);
        }
    }

    static async convertToOrder(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            if (!authReq.user?.sub) return res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } });
            const id = req.params.id as string;
            const { scenarioId } = req.body;
            const order = await QuoteService.convertToOrder(authReq.storeId!, id, authReq.user.sub, scenarioId);
            res.json({ success: true, data: order });
        } catch (error) {
            next(error);
        }
    }

    static async getDashboardStats(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const { startDate, endDate } = req.query;
            const stats = await QuoteService.getDashboardStats(
                authReq.storeId!,
                startDate ? new Date(startDate as string) : undefined,
                endDate ? new Date(endDate as string) : undefined
            );
            res.json({ success: true, data: stats });
        } catch (error) {
            next(error);
        }
    }

    static async getPipelineData(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const pipeline = await QuoteService.getPipelineData(authReq.storeId!);
            res.json({ success: true, data: pipeline });
        } catch (error) {
            next(error);
        }
    }

    static async getAdvancedMetrics(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const period = (req.query.period as 'week' | 'month' | 'quarter' | 'year') || 'month';
            const metrics = await QuoteService.getAdvancedMetrics(authReq.storeId!, period);
            res.json({ success: true, data: metrics });
        } catch (error) {
            next(error);
        }
    }

    // ========== PUBLIC API (sem autenticação) ==========

    static async getPublicQuote(req: Request, res: Response, next: NextFunction) {
        try {
            const id = req.params.id as string;
            const token = req.query.token as string | undefined;
            const quote = await QuoteService.getPublicQuote(id, token);
            res.json({ success: true, data: quote });
        } catch (error) {
            next(error);
        }
    }

    static async approvePublicQuote(req: Request, res: Response, next: NextFunction) {
        try {
            const id = req.params.id as string;
            const { scenarioId, token } = req.body;
            if (!token) return res.status(400).json({ success: false, error: 'Token é obrigatório' });
            const quote = await QuoteService.approvePublicQuote(id, scenarioId, token);
            res.json({ success: true, data: quote, message: 'Orçamento aprovado com sucesso!' });
        } catch (error) {
            next(error);
        }
    }

    static async rejectPublicQuote(req: Request, res: Response, next: NextFunction) {
        try {
            const id = req.params.id as string;
            const { reason, token } = req.body;
            if (!token) return res.status(400).json({ success: false, error: 'Token é obrigatório' });
            const quote = await QuoteService.rejectPublicQuote(id, reason, token);
            res.json({ success: true, data: quote, message: 'Orçamento recusado.' });
        } catch (error) {
            next(error);
        }
    }

    // ==========================================
    // EXPIRAÇÃO + CONVERSÃO SEGURA
    // ==========================================
    static async expireQuotes(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const result = await QuoteService.expireQuotes(authReq.storeId!);
            res.json({ success: true, data: result });
        } catch (error) {
            next(error);
        }
    }

    static async getApprovedWithoutOs(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const result = await QuoteService.getApprovedWithoutOs(authReq.storeId!);
            res.json({ success: true, data: result });
        } catch (error) {
            next(error);
        }
    }

    static async validateConversion(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const { quoteId, scenarioId } = req.body;
            const result = await QuoteService.validateConversion(authReq.storeId!, quoteId, scenarioId);
            res.json({ success: true, data: result });
        } catch (error) {
            next(error);
        }
    }
}
