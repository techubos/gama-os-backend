import { WarrantyType, WarrantyStatus } from '@prisma/client';

export interface CreateWarrantyInput {
    type: WarrantyType;
    clientId: string;
    serviceOrderId?: string | null;
    saleId?: string | null;
    productId?: string | null;
    description: string;
    startDate?: Date;
    endDate: Date;
    notes?: string | null;
}

export interface ClaimWarrantyInput {
    reason: string;
    cost: number;
    technicianId?: string | null;
    resolution?: string | null;
    photos?: string[];
}

export interface WarrantyMetrics {
    totalActive: number;
    expiringSoon: number;
    claimedRate: number;
    totalLoss: number;
    techReturnRate: Array<{
        name: string;
        rate: number;
    }>;
}
