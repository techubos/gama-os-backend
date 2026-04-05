import fs from 'fs';

const filePath = 'prisma/schema.prisma';
let content = fs.readFileSync(filePath, 'utf-8');

// Removemos a duplicata no Store (perto da linha 112) e mantemos no Goal (perto da linha 970)
content = content.replace(
    /model Goal \{([\s\S]+?)updatedAt DateTime @updatedAt/g,
    (match) => {
        if (!match.includes('commissions Commission[]')) {
             return match + '\n  commissions Commission[]';
        }
        return match;
    }
);

content = content.replace(
    /model Store \{([\s\S]+?)updatedAt DateTime @updatedAt\n  commissions Commission\[\]/g,
    (match) => {
        return match.replace('\n  commissions Commission[]', '');
    }
);

fs.writeFileSync(filePath, content);
console.log('Schema fixed - Goal relation restored, Store duplication removed');
