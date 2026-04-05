import { prisma } from './src/config/database.js';

async function checkColumns() {
    console.log('--- CHECK COLUMNS START ---');
    try {
        const columns: any = await prisma.$queryRaw`
            SELECT column_name, data_type 
            FROM information_schema.columns 
            WHERE table_name = 'Commission';
        `;
        console.log('Columns in Commission table:');
        columns.forEach((c: any) => console.log(`- ${c.column_name}: ${c.data_type}`));
        
        console.log('--- CHECK COLUMNS SUCCESS ---');
    } catch (error) {
        console.error('--- CHECK COLUMNS FAILED ---');
        console.error(error);
    } finally {
        await prisma.$disconnect();
    }
}

checkColumns();
