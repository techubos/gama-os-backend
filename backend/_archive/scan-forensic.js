const fs = require('fs');
const path = require('path');

const report = {};

function scanDir(dir, ext, callback) {
    if (!fs.existsSync(dir)) return;
    const files = fs.readdirSync(dir);
    for (const f of files) {
        const full = path.join(dir, f);
        if (fs.statSync(full).isDirectory()) {
            if (f !== 'node_modules' && f !== '.next' && f !== 'dist') scanDir(full, ext, callback);
        } else if (full.endsWith(ext) || full.endsWith(ext + 'x')) {
            callback(full, fs.readFileSync(full, 'utf-8'));
        }
    }
}

// 1. Prisma Query Analysis (missing storeId)
const prismaIssues = [];
scanDir(path.resolve(__dirname, 'src/modules'), '.ts', (file, content) => {
    let match;
    const regex = /prisma\.[a-zA-Z]+\.(findMany|findFirst|aggregate|count|groupBy|updateMany|deleteMany)\s*\(\s*\{([\s\S]*?)\}/g;
    while ((match = regex.exec(content)) !== null) {
        const inner = match[2];
        if (!inner.includes('storeId') && !inner.includes('storeName') && !inner.includes('storeSlug') && !inner.includes('tenantId')) {
            // Check if it's querying a glboal table like User without storeId, or Plan, etc.
            const model = content.substring(match.index, match.index + 50);
            if (!model.includes('.plan') && !model.includes('.store') && !model.includes('.webhook')) {
                prismaIssues.push(`- **${path.basename(file)}**: Possible missing \`storeId\` in query at index ${match.index}.`);
            }
        }
    }
});
report.prisma = prismaIssues;

// 2. React useEffect loops (missing deps)
const frontendHooksLoc = path.resolve(__dirname, '../../frontend/src/hooks');
const frontendCompsLoc = path.resolve(__dirname, '../../frontend/src/components');
const frontendAppLoc = path.resolve(__dirname, '../../frontend/src/app');

const useEffectIssues = [];
const scanUseEffect = (dir) => {
    scanDir(dir, '.ts', (file, content) => {
        let match;
        const regex = /useEffect\s*\(\s*\(\s*\)\s*=>\s*\{([\s\S]*?)\}\s*\)/g;
        while ((match = regex.exec(content)) !== null) {
            useEffectIssues.push(`- **${path.basename(file)}**: \`useEffect\` with NO dependency array detected. High risk of infinite render loop.`);
        }
    });
};
scanUseEffect(frontendHooksLoc);
scanUseEffect(frontendCompsLoc);
scanUseEffect(frontendAppLoc);
report.useEffect = useEffectIssues.slice(0, 50); // limit

// 3. Large Components (>400 lines)
const largeComponents = [];
const scanLines = (dir) => {
    scanDir(dir, '.tsx', (file, content) => {
        const lines = content.split('\n').length;
        if (lines > 400) {
            largeComponents.push(`- **${path.basename(file)}**: ${lines} lines`);
        }
    });
};
scanLines(frontendCompsLoc);
scanLines(frontendAppLoc);
report.largeComponents = largeComponents.sort((a, b) => {
    return parseInt(b.split(':')[1]) - parseInt(a.split(':')[1]);
}).slice(0, 20);

// 4. useQuery missing enabled guards on potential null IDs
const useQueryIssues = [];
scanDir(frontendHooksLoc, '.ts', (file, content) => {
    const lines = content.split('\n');
    let inQuery = false;
    let hasEnabled = false;
    let queryName = '';

    for (let i = 0; i < lines.length; i++) {
        if (lines[i].includes('useQuery({')) {
            inQuery = true;
            hasEnabled = false;
            queryName = lines[i].trim();
        }
        if (inQuery && lines[i].includes('enabled:')) {
            hasEnabled = true;
        }
        if (inQuery && lines[i].includes('})') && !lines[i].includes('} )')) { // simplistic end of useQuery
            if (!hasEnabled && content.substring(content.indexOf(queryName), content.indexOf(queryName) + 300).includes('id')) {
                useQueryIssues.push(`- **${path.basename(file)}**: \`useQuery\` referencing parameters but might be missing \`enabled\` guard.`);
            }
            inQuery = false;
        }
    }
});
report.useQuery = [...new Set(useQueryIssues)].slice(0, 20);

fs.writeFileSync(path.resolve(__dirname, 'forensic-report.json'), JSON.stringify(report, null, 2));
console.log('Forensic scan completed. Report saved to forensic-report.json');
