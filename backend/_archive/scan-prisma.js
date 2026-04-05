const fs = require('fs');
const path = require('path');

function scanDir(dir, results) {
    const files = fs.readdirSync(dir);
    for (const f of files) {
        const full = path.join(dir, f);
        if (fs.statSync(full).isDirectory()) scanDir(full, results);
        else if (full.endsWith('.ts')) {
            const content = fs.readFileSync(full, 'utf-8');
            let match;
            const regex = /prisma\.[a-zA-Z]+\.(findMany|findFirst|aggregate|count|groupBy)\s*\(\s*\{([\s\S]*?)\}/g;
            while ((match = regex.exec(content)) !== null) {
                const inner = match[2];
                if (!inner.includes('where:') || (inner.includes('where:') && !inner.includes('storeId') && !inner.includes('storeName') && !inner.includes('storeSlug'))) {
                   results.push(`${full}:${match.index} -> missing storeId filter`);
                }
            }
        }
    }
}

const res = [];
scanDir('./src/modules', res);
console.log('SUSPICIOUS PRISMA QUERIES:');
console.log(res.join('\n'));
