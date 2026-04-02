export interface MonthlySnapshotData {
    revenue: number;
    profit: number;
    salesCount: number;
    osCount: number;
    goalsSummary?: Array<{
        id: string;
        type: string;
        target: number;
        achieved: number;
        userId?: string | null;
        teamId?: string | null;
    }>;
}

export interface FinancialPeriodInfo {
    month: number;
    year: number;
    status: 'OPEN' | 'CLOSED';
    closedAt?: Date | null;
}

// Tipos para agregação de comissões
export interface CommissionBonus {
    id: string;
    amount: number;
    status: string;
    goalType: string;
    period: string;
}

export interface UserCommissionSummary {
    userName: string;
    userId: string;
    total: number;
    paid: number;
    pending: number;
    count: number;
    bonusesTotal: number;
    bonuses: CommissionBonus[];
    requiresReview: boolean;
}

export interface CommissionsReportResult {
    month: string;
    items: UserCommissionSummary[];
    totalPaid: number;
    totalPending: number;
    totalAmt: number;
    totalCount: number;
    totalBonusesAmt: number;
    totalBonusesCount: number;
    pendingList: Array<{
        id: string;
        userId: string;
        userName: string;
        amount: number;
        status: string;
        period: string;
        goalId: string | null;
        isGoalBonus: boolean;
        description: string;
    }>;
}
