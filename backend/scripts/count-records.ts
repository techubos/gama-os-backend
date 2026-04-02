import { prisma } from '../src/config/database.js';

async function main() {
    try {
        const firstStore = await prisma.store.findFirst();
        if (!firstStore) {
            console.log('Nenhuma loja encontrada.');
            return;
        }

        const storeId = firstStore.id;
        console.log(`Usando Store ID: ${storeId}`);

        const sales = await prisma.sale.count({ where: { storeId } });
        const os = await prisma.serviceOrder.count({ where: { storeId } });
        const products = await prisma.product.count({ where: { storeId } });
        const transactions = await prisma.financialTransaction.count({ where: { storeId } });

        console.log('--- DATABASE COUNTS ---');
        console.log(`Vendas: ${sales}`);
        console.log(`Ordens de Serviço: ${os}`);
        console.log(`Produtos: ${products}`);
        console.log(`Transações: ${transactions}`);
        console.log('-----------------------');
    } catch (error) {
        console.error('Erro ao contar registros:', error);
    } finally {
        await prisma.$disconnect();
    }
}

main();
