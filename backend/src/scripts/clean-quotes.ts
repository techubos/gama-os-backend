import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

async function cleanQuotes() {
    try {
        await prisma.$executeRawUnsafe('DELETE FROM "QuoteItem"');
        await prisma.$executeRawUnsafe('DELETE FROM "QuoteScenario"');
        await prisma.$executeRawUnsafe('DELETE FROM "Quote"');
        console.log('Quotes cleaned up successfully.');
    } catch (error) {
        console.error('Error cleaning quotes:', error);
    } finally {
        await prisma.$disconnect();
    }
}

cleanQuotes();
