import { Request, Response, NextFunction } from 'express';
import { ProductService } from './product.service.js';
import { AuditService } from '../../services/audit-service.js';
import { AuthenticatedRequest } from '../../types/index.js';
import { logger } from '../../config/logger.js';
import { ListMovementsInput } from './product.schemas.js';

export class ProductController {
    static async list(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const result = await ProductService.list(authReq.storeId!, {
                page: Number(req.query.page) || 1,
                limit: Number(req.query.limit) || 20,
                search: req.query.search as string,
                category: req.query.category as string,
                brand: req.query.brand as string,
                status: (req.query.status as 'all' | 'in_stock' | 'low_stock' | 'out_of_stock') || 'all',
                sortBy: (req.query.sortBy as 'name' | 'stock' | 'salePrice' | 'createdAt') || 'createdAt',
                sortOrder: (req.query.sortOrder as 'asc' | 'desc') || 'desc',
                onlyAvailable: !!req.query.onlyAvailable,
            });

            res.json({ success: true, data: result });
        } catch (error) {
            next(error);
        }
    }

    static async create(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            if (!authReq.user?.sub) return res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } });
            const product = await ProductService.create(authReq.storeId!, req.body);

            // Audit
            AuditService.log({
                storeId: authReq.storeId!,
                userId: authReq.user.sub,
                action: 'PRODUCT_CREATED',
                module: 'products',
                recordId: product.id,
                recordType: 'Product',
                newData: product,
            });

            res.status(201).json({ success: true, data: product });
        } catch (error) {
            next(error);
        }
    }

    static async getById(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const product = await ProductService.getById(authReq.storeId!, req.params.id as string);

            res.json({ success: true, data: product });
        } catch (error) {
            next(error);
        }
    }

    static async update(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            if (!authReq.user?.sub) return res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } });

            // Pegar dados antigos para audit
            const previous = await ProductService.getById(authReq.storeId!, req.params.id as string);

            const product = await ProductService.update(authReq.storeId!, req.params.id as string, req.body);

            // Audit
            AuditService.log({
                storeId: authReq.storeId!,
                userId: authReq.user.sub,
                action: 'PRODUCT_UPDATED',
                module: 'products',
                recordId: product.id,
                recordType: 'Product',
                previousData: previous,
                newData: product,
            });

            res.json({ success: true, data: product });
        } catch (error) {
            next(error);
        }
    }

    static async stockEntry(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            if (!authReq.user?.sub) return res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } });

            const product = await ProductService.addStockEntry(
                authReq.storeId!,
                req.params.id as string,
                authReq.user.sub,
                req.body
            );

            // Audit
            AuditService.log({
                storeId: authReq.storeId!,
                userId: authReq.user.sub,
                action: 'STOCK_ENTRY',
                module: 'products',
                recordId: product.id,
                recordType: 'Product',
                newData: { addedQuantity: req.body.quantity, newStock: product.stock },
            });

            res.json({ success: true, data: product });
        } catch (error) {
            next(error);
        }
    }

    static async listMovements(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const result = await ProductService.listMovements(authReq.storeId!, {
                page: Number(req.query.page) || 1,
                limit: Number(req.query.limit) || 20,
                productId: req.query.productId as string,
                type: req.query.type as ListMovementsInput['type'],
                startDate: req.query.startDate as string,
                endDate: req.query.endDate as string,
            });

            res.json({ success: true, data: result });
        } catch (error) {
            next(error);
        }
    }

    static async getCriticalProducts(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const includeOut = req.query.includeOutOfStock !== 'false';
            const includeLow = req.query.includeLowStock !== 'false';

            const result = await ProductService.getCriticalProducts(authReq.storeId!, {
                includeOutOfStock: includeOut,
                includeLowStock: includeLow,
            });

            res.json({ success: true, data: result });
        } catch (error: any) {
            logger.error('getCriticalProducts error:', error);
            res.status(500).json({ success: false, error: { message: 'Erro interno do servidor', code: 'CRITICAL_ERROR' } });
        }
    }

    static async listPublic(req: Request, res: Response, next: NextFunction) {
        try {
            const result = await ProductService.listPublic();
            res.json({ success: true, data: result });
        } catch (error) {
            next(error);
        }
    }

    static async validateForOs(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const { items } = req.body as { items: { productId: string; quantity: number }[] };

            if (!items || !Array.isArray(items)) {
                res.status(400).json({ success: false, error: 'Items array required' });
                return;
            }

            const result = await ProductService.validateProductsForOs(authReq.storeId!, items);

            res.json({ success: true, data: result });
        } catch (error) {
            next(error);
        }
    }
}
