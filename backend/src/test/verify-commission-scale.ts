import { EmployeeService } from '../modules/employees/employee.service.js';
import { CommissionEngine } from '../services/commission-engine.js';
import { prisma } from '../config/database.js';

async function testScaleHardening() {
    console.log('🚀 Iniciando Teste de Regressão de Escala Monetária...');

    const storeId = 'test-store-id'; // Deve existir ou ser mockado
    const operatorId = 'admin-id';

    try {
        // 1. Simular Entrada do Frontend (Valores Nominais em Reais)
        const input = {
            name: 'Teste Escala',
            email: `teste.${Date.now()}@exemplo.com`,
            password: 'password123',
            role: 'SELLER',
            baseSalary: 1500.50, // R$ 1.500,50
            commissionRules: [
                { module: 'pdv', type: 'FIXED', base: 'GROSS', value: 50.75, isActive: true }, // R$ 50,75 fixo
                { module: 'os', type: 'PERCENTAGE', base: 'NET', value: 5.00, isActive: true } // 5%
            ]
        };

        console.log('--- Cenário: Criação de Colaborador ---');
        console.log(`Entrada: Salário R$ ${input.baseSalary}, Comissão Fixa R$ ${input.commissionRules[0].value}`);

        // Mock store para o teste não quebrar se não houver FK real
        // Nota: Em ambiente real de dev, use IDs existentes.
        
        // Vamos apenas testar a LÓGICA da transação se possível, ou rodar contra o banco de dev.
        // Como estamos em EXECUTION, vamos rodar contra o banco de dev (assumindo que existe uma store).
        const firstStore = await prisma.store.findFirst();
        if (!firstStore) {
            console.error('❌ Erro: Nenhuma store encontrada no banco para rodar o teste.');
            return;
        }

        const employee = await EmployeeService.create(firstStore.id, input as any, operatorId);

        // 2. Validar Persistência no Banco (Centavos)
        console.log('--- Validação de Persistência ---');
        console.log(`ID Criado: ${employee.id}`);
        console.log(`Salário no DB (Centavos): ${employee.baseSalary}`);

        if (employee.baseSalary === 150050) {
            console.log('✅ Salário: CORRETO (150050 cents)');
        } else {
            console.error(`❌ Salário: INCORRETO (Esperado 150050, obtido ${employee.baseSalary})`);
        }

        const rules = await prisma.commissionRule.findMany({ where: { userId: employee.id } });
        
        const fixedRule = rules.find((r: any) => r.type === 'FIXED');
        const pctRule = rules.find((r: any) => r.type === 'PERCENTAGE');

        console.log(`Regra Fixa no DB (Decimal): ${fixedRule?.value}`);
        console.log(`Regra Pct no DB (Decimal): ${pctRule?.value}`);

        if (Number(fixedRule?.value) === 5075) {
            console.log('✅ Regra Fixa: CORRETA (5075 cents)');
        } else {
            console.error(`❌ Regra Fixa: INCORRETA (Esperado 5075, obtido ${fixedRule?.value})`);
        }

        if (Number(pctRule?.value) === 5.00) {
            console.log('✅ Regra Percentual: PRESERVADA (5.00)');
        } else {
            console.error(`❌ Regra Percentual: ALTERADA (Esperado 5.00, obtido ${pctRule?.value})`);
        }

        // 3. Testar Cálculo no Engine
        console.log('--- Teste de Cálculo (Engine) ---');
        const mockInput = {
            storeId: firstStore.id,
            userId: employee.id,
            module: 'pdv',
            grossAmount: 100000, // R$ 1.000,00
            netAmount: 100000,
            profitAmount: 20000
        };

        await prisma.$transaction(async (tx: any) => {
            await CommissionEngine.generate(tx as any, mockInput);
        });

        const commission = await prisma.commission.findFirst({
            where: { userId: employee.id, saleId: undefined },
            orderBy: { createdAt: 'desc' }
        });

        console.log(`Comissão Gerada (Centavos): ${commission?.amount}`);
        if (commission?.amount === 5075) {
            console.log('✅ Cálculo Engine: CORRETO (5075 cents aplicada)');
        } else {
            console.error(`❌ Cálculo Engine: INCORRETO (Esperado 5075, obtido ${commission?.amount})`);
        }

        // Limpeza (Opcional)
        // await prisma.user.delete({ where: { id: employee.id } });

    } catch (error) {
        console.error('❌ Erro durante o teste:', error);
    } finally {
        await prisma.$disconnect();
    }
}

testScaleHardening();
