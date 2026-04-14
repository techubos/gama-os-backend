import { Request, Response } from 'express';
import { ServiceOrderService } from '../service-orders/service-order.service.js';
import { logger } from '../../config/logger.js';

export class OperationalController {
    /**
     * Get metrics and OS list for the Operational Hub
     */
    static async getHubData(req: Request, res: Response) {
        try {
            const storeId = (req as any).storeId;
            const data = await ServiceOrderService.getOperationalMetrics(storeId);

            return res.json(data);
        } catch (error: any) {
            logger.error('Error fetching operational hub data:', error);
            return res.status(500).json({ error: 'Internal server error' });
        }
    }

    /**
     * Update OS status/technician via Kanban drag-and-drop
     * SECURITY: Extract userId from auth request to maintain audit trail
     */
    static async updateKanban(req: Request, res: Response) {
        try {
            const { id } = req.params as { id: string };
            const { status, technicianId } = req.body;
            const storeId = (req as any).storeId;
            const userId = (req as any).user?.sub; // SECURITY: capture userId for audit

            if (!userId) {
                return res.status(401).json({ error: 'Unauthorized' });
            }

            const updated = await ServiceOrderService.updateKanbanStatus(storeId, id as string, userId, status, technicianId);

            return res.json(updated);
        } catch (error: any) {
            logger.error('Error updating kanban status:', error);
            return res.status(500).json({ error: 'Internal server error' });
        }
    }
}
