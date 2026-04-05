import fs from 'fs';

const filePath = 'prisma/schema.prisma';
let content = fs.readFileSync(filePath, 'utf-8');

// 1. Garante que Commission tem o campo goal (relacao)
if (!content.includes('goal   Goal?   @relation(fields: [goalId], references: [id])')) {
    content = content.replace(
        /goalId String\?([\s\S]+?)period String\? \/\//g,
        'goalId String?\n  goal   Goal?   @relation(fields: [goalId], references: [id])\n  period String? //'
    );
}

// 2. Garante que Goal tem EXATAMENTE UM campo commissions Commission[]
// Primeiro removemos qualquer duplicata ou ocorrencia existente para limpar
const goalBlockRegex = /model Goal \{([\s\S]+?)\}/g;
content = content.replace(goalBlockRegex, (match) => {
    // Removemos todas as ocorrencias de commissions Commission[] dentro do bloco Goal
    let cleanBlock = match.replace(/  commissions Commission\[\]\n?/g, '');
    // Inserimos uma nova após o updatedAt
    cleanBlock = cleanBlock.replace('updatedAt DateTime @updatedAt', 'updatedAt DateTime @updatedAt\n\n  commissions Commission[]');
    return cleanBlock;
});

// 3. Remove duplicatas acidentais fora de Goal se houver (Store)
content = content.replace(
    /model Store \{([\s\S]+?)\}/g,
    (match) => {
        // No Store o commissions ja existia e deve permanecer (mas apenas 1 vez)
        // Se houver mais de uma, o script acima nao pegaria pq o regex eh pra Goal
        return match; 
    }
);

fs.writeFileSync(filePath, content);
console.log('Schema fixed - Final precision logic applied');
