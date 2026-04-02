import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function testStockDeduction() {
    const storeId = 'cmm79j9xp00001y68sknw2wq7';
    const productId = 'cmm84xzuf00011yvzg8j4e9sc';

    // 1. Encontrar o produto para teste
    const product = await prisma.product.findUnique({
        where: { id: productId, storeId }
    });

    if (!product) {
        console.error('Nenhum produto encontrado para o teste.');
        return;
    }

    console.log(`Produto: ${product.name} | Estoque Atual: ${product.stock}`);

    const quantityToSell = 1;
    const newSale = await prisma.$transaction(async (tx) => {
        const sale = await tx.sale.create({
            data: {
                storeId,
                sellerId: (await tx.user.findFirst({ where: { storeId } }))?.id || '',
                totalAmount: product.price,
                discount: 0,
                finalAmount: product.price,
                paymentMethod: 'MONEY',
                status: 'COMPLETED',
                items: [{ productId: product.id, quantity: quantityToSell, price: product.price }]
            }
        });

        await tx.product.update({
            where: { id: product.id, storeId },
            data: { stock: { decrement: quantityToSell } }
        });

        await tx.stockMovement.create({
            data: {
                storeId,
                productId: product.id,
                type: 'SALE',
                quantity: quantityToSell,
                costPrice: product.costPrice,
                referenceId: sale.id,
                reason: 'Teste de Baixa de Estoque'
            }
        });

        return sale;
    });

    const updatedProduct = await prisma.product.findUnique({ where: { id: product.id } });
    console.log(`Nova Venda ID: ${newSale.id}`);
    console.log(`Novo Estoque: ${updatedProduct?.stock}`);

    if (updatedProduct?.stock === product.stock! - quantityToSell) {
        console.log('✅ SUCESSO: O estoque foi diminuído corretamente.');
    } else {
        console.log('❌ FALHA: O estoque não foi alterado conforme esperado.');
    }
}

testStockDeduction()
    .catch(console.error)
    .finally(() => prisma.$disconnect());
