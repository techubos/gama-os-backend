export interface DashboardMetrics {
    monthInfo: {
        daysInMonth: number;
        currentDay: number;
        daysLeft: number;
        monthName: string;
        year: number;
    };
    dailyEvolution: DailyPerformance[];
    history12Months: MonthlyHistory[];
}

export interface DailyPerformance {
    day: number;
    realized: number;
    expected: number;
}

export interface MonthlyHistory {
    month: string;
    year: number;
    percentage: number;
    fat: number;
    target: number;
}

export interface RawPerformanceData {
    revenue: number;    // Realizado (Vendas + OS Pagas)
    pipeline: number;   // Projetado (OS Aprovadas/Em Andamento sem pagamento)
    count: number;
    profit: number;
    salesCount: number;
    osCount: number;
    deliveredCount: number; // Métrica operacional separada
}

export interface SimulateGoalInput {
    lucro: number;
    margem?: number;
    ticket?: number;
    dias?: number;
}

export interface SimulateGoalOutput {
    fat: number;
    os: number;
    osDia: number;
    fatDia: number;
    suggestedTarget: number;
    growthExpected: number;
}
