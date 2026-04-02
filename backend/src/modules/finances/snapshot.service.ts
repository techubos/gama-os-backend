import { prisma } from '../../config/database.js';
import { FinanceReportService } from './finance-report.service.js';
import { GoalService } from '../goals/goal.service.js';
import { AppError } from '../../utils/errors.js';

export interface SnapshotData {
    revenue: number;
    profit: number;
    finance: any; // Dump completo do DRE/Dashboard
    goalsSummary: any[];
    individualRanking: any[];
    teamRanking: any[];
    generatedAt: string;
    sourcePeriod: {
        month: number;
        year: number;
    };
}

export class SnapshotService {
    /**
     * Captura o estado atual das métricas e salva como um snapshot imutável.
     */
    static async capture(storeId: string, month: number, year: number) {
        // 1. Preparar intervalo temporal
        const startDate = new Date(year, month - 1, 1);
        const endDate = new Date(year, month, 0, 23, 59, 59, 999);
        const monthStr = `${year}-${String(month).padStart(2, '0')}`;

        // 2. Coletar Métricas de Finanças e Performance
        const financeDump = await FinanceReportService.getRawConsolidatedData(storeId, startDate, endDate);
        const perfData = await GoalService.getRawPerformanceData(storeId, { startDate, endDate });
        
        // 3. Coletar Rankings e Metas (GoalService)
        // Usar motores CORE (puros) para evitar circularidade em meses fechados
        const rawRanking = await GoalService.coreGetRanking(storeId, monthStr);
        const individualRanking = rawRanking.map((r: any, idx: number) => ({
            userId: r.id,
            name: r.name,
            revenue: r.revenue,
            rank: idx + 1
        }));

        const rawTeamRanking = await GoalService.coreGetTeamRanking(storeId, monthStr) as any[];
        const teamRanking = rawTeamRanking.map((r: any, idx: number) => ({
            teamId: r.id, // O coreGetTeamRanking retorna 'id' para o time
            name: r.name,
            revenue: r.revenue,
            progress: r.progress,
            rank: idx + 1
        }));

        const goals = await GoalService.coreListWithProgress(storeId);
        // Filtrar apenas metas que terminam neste mês
        const goalsSummary = goals
            .filter((g: any) => {
                const gEnd = new Date(g.endDate);
                return gEnd.getMonth() + 1 === month && gEnd.getFullYear() === year;
            })
            .map((g: any) => ({
                id: g.id,
                type: g.type,
                userId: g.userId,
                teamId: g.teamId,
                target: Number(g.target),
                achieved: Number(g.achieved),
                percentage: g.progress?.percentage || 0
            }));

        // 4. Montar Payload Final
        const snapshotData: SnapshotData = {
            revenue: financeDump.grossRevenue, // Faturamento bruto para o indicador principal
            profit: financeDump.netProfit,      // Lucro líquido para o indicador principal
            finance: financeDump as any,       // Dump completo para DRE e Dashboards financeiros
            goalsSummary,
            individualRanking,
            teamRanking,
            generatedAt: new Date().toISOString(),
            sourcePeriod: { month, year }
        };

        // 5. Persistir no Banco (Upsert para garantir unicidade)
        return await prisma.monthlySnapshot.upsert({
            where: {
                storeId_month_year: { storeId, month, year }
            },
            update: {
                data: snapshotData as any
            },
            create: {
                storeId,
                month,
                year,
                data: snapshotData as any
            }
        });
    }

    /**
     * Busca um snapshot existente. Retorna null se não houver.
     */
    static async getSnapshot(storeId: string, month: number, year: number) {
        return await prisma.monthlySnapshot.findUnique({
            where: {
                storeId_month_year: { storeId, month, year }
            }
        });
    }

    /**
     * Regra rígida de leitura: Se o mês está fechado, EXIGE snapshot.
     */
    static async getRequiredSnapshot(storeId: string, month: number, year: number) {
        const snapshot = await this.getSnapshot(storeId, month, year);
        if (!snapshot) {
            throw new AppError(
                `Atenção: O mês ${month}/${year} está fechado, mas o snapshot de performance não foi encontrado. Entre em contato com o suporte.`,
                500,
                'SNAPSHOT_NOT_FOUND'
            );
        }
        return snapshot;
    }
}
