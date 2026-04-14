export interface SalesOverview {
    totalRevenue: number;
    ticketMedio: number;
    totalSales: number;
    chartData: { date: string; revenue: number }[];
    growth: number;
    taxProjection: number;
    dailyAverage: number;
}

export interface FinancesOverview {
    totalIn: number;
    totalOut: number;
    netBalance: number;
    growth: number;
}

export interface OSStats {
    total: number;
    completedCount: number;
    pending: number;
    averageTurnaroundHours: number;
    avgRevenue: number;
    completionRate: number;
    averageTurnaroundDays: number;
}

export interface InventoryOverview {
    totalCost: number;
    expectedRevenue: number;
    lowStockCount: number;
    outOfStockCount: number;
    totalProducts: number;
    estimatedMargin: number;
}

export interface TeamPerformance {
    id: string;
    name: string;
    role: string;
    revenue: number;
    salesCount: number;
    osCount: number;
}

export interface BusinessHealthReport {
    global: {
        score: number;
        prevScore: number;
        status: string;
        description: string;
        latency: number;
        errors: number;
    };
    dimensions: {
        finance: { score: number; margin: number; revenue: number; growth: number; readyValue: number };
        ops: { score: number; delayRate: number; avgResolutionDays: number; totalActive: number; delayedCount: number };
        commercial: { score: number; conversionRate: number; ticketMedio: number; growth: number };
        inventory: { score: number; stagnantValue: number; stockoutCount: number };
        quality: { score: number; qualityRate: number; activeWarranties: number };
    };
    alerts: { type: 'red' | 'yellow' | 'blue'; title: string; description: string }[];
    projections: {
        expectedRevenue: number;
        expectedGrowth: number;
    };
}

export interface ReportAlert {
    id: string;
    storeId: string;
    userId: string;
    name: string;
    metric: string;
    condition: string;
    value: number;
    notifyVia: string;
    isActive: boolean;
    lastTrigger: Date | null;
    createdAt: Date;
    updatedAt: Date;
}
