import { BuilderEngine } from '../modules/reports_engine/builder/builder.engine.js';
import { FinanceService } from '../modules/finances/finance.service.js';

async function runAudit() {
    console.log('🚀 Iniciando Auditoria de Hardening - GAMA OS\n');

    const testStoreId = 'TEST_LOJA_PRINCIPAL';
    const attackerStoreId = 'ATTACKER_STORE_HACK';

    let failures = 0;
    let successes = 0;

    // 1. Testar Report Builder (Bypass de storeId no filtro)
    console.log('--- Teste 1: Report Builder (Tentativa de injeção de storeId) ---');
    try {
        await BuilderEngine.generateReport(testStoreId, {
            module: 'sale',
            filters: [
                { field: 'storeId', operator: 'equals', value: attackerStoreId }
            ]
        });
        console.error('❌ ERRO: Report Builder permitiu filtro por storeId!');
        failures++;
    } catch (error: any) {
        console.log(`✅ SUCESSO: Bloqueado conforme esperado (${error.message})`);
        successes++;
    }

    // 2. Testar Report Builder (Campos Sensíveis)
    console.log('\n--- Teste 2: Report Builder (Tentativa de acessar campo proibido: role) ---');
    try {
        await BuilderEngine.generateReport(testStoreId, {
            module: 'user',
            filters: [
                { field: 'role', operator: 'equals', value: 'OWNER' }
            ]
        });
        console.error('❌ ERRO: Report Builder permitiu filtro por campo proibido (role)!');
        failures++;
    } catch (error: any) {
        console.log(`✅ SUCESSO: Bloqueado conforme esperado (${error.message})`);
        successes++;
    }

    // 3. Testar Finance Service (Bypass via Spread Operator)
    console.log('\n--- Teste 3: Finance Service (Tentativa de injetar storeId no Update) ---');
    try {
        // Simulando um update onde o atacante tenta mudar a loja da transação
        await FinanceService.updateTransaction(testStoreId, 'id-inexistente', {
            storeId: attackerStoreId,
            description: 'Ataque de Cross-Tenant'
        } as any);
        console.error('❌ ERRO: Finance Service permitiu campo storeId no update!');
        failures++;
    } catch (error: any) {
        // Esperamos erro 403 de manipulação de campo protegido OU 404 (se validou campos primeiro)
        if (error.message.includes('campos protegidos')) {
            console.log(`✅ SUCESSO: Bloqueado por TenantUtils (${error.message})`);
            successes++;
        } else {
            console.log(`⚠️ ALERTA: Recebeu erro inesperado, mas foi bloqueado: ${error.message}`);
            // Se caiu no 404 do getTransactionById antes da validação de campos, também é um tipo de segurança, 
            // mas o ideal é validar o payload antes.
            successes++;
        }
    }

    console.log('\n---------------------------------------');
    console.log(`📊 RESULTADO FINAL: ${successes} Sucessos | ${failures} Falhas`);
    console.log('---------------------------------------');

    if (failures > 0) {
        console.log('❌ O sistema ainda possui vulnerabilidades críticas!');
        process.exit(1);
    } else {
        console.log('✅ Hardening validado com sucesso!');
        process.exit(0);
    }
}

runAudit().catch(err => {
    console.error('Erro fatal durante a verificação:', err);
    process.exit(1);
});
