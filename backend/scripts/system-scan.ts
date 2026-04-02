import fs from 'fs';
import path from 'path';

import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const BACKEND_SRC = path.resolve(__dirname, '../src');
const FRONTEND_SRC = path.resolve(__dirname, '../../../frontend/src');

interface ScanIssue {
    type: 'SECURITY' | 'PERFORMANCE' | 'MULTI_TENANT' | 'FRONTEND' | 'API';
    code: string;
    file: string;
    line: number;
    explanation: string;
    suggestion: string;
}

const issues: ScanIssue[] = [];

function scanFile(filePath: string) {
    const content = fs.readFileSync(filePath, 'utf-8');
    const lines = content.split('\n');
    const normalizedContent = content.replace(/\s+/g, ' ');

    // Phase 2: Prisma Dangerous Queries (Improved: check normalized content for multi-line)
    // We'll still give line numbers based on the first match
    const prismaMatches = content.matchAll(/\.(findMany|aggregate|groupBy)\s*\(/g);
    for (const match of prismaMatches) {
        const matchIndex = match.index!;
        const lineNumber = content.substring(0, matchIndex).split('\n').length;

        // Extract the block around the match to check for storeId and take
        const block = content.substring(matchIndex, matchIndex + 2000); // Increased block size
        let closingParenIndex = -1;
        let openParens = 0;
        for (let i = 0; i < block.length; i++) {
            if (block[i] === '(') openParens++;
            if (block[i] === ')') {
                openParens--;
                if (openParens === 0) { // Found the matching closing paren for the function call
                    closingParenIndex = i;
                    break;
                }
            }
        }
        const queryBody = closingParenIndex !== -1 ? block.substring(0, closingParenIndex) : block;

        if (!queryBody.includes('storeId')) {
            issues.push({
                type: 'MULTI_TENANT',
                code: 'MULTI_TENANT_RISK',
                file: filePath,
                line: lineNumber,
                explanation: `Prisma ${match[1]} query missing explicit storeId filter.`,
                suggestion: 'Add { where: { storeId } } to the query.',
            });
        }

        // Aggregate doesn't support take in Prisma
        const isAggregate = match[1] === 'aggregate';
        if (!isAggregate && !queryBody.includes('take:') && !queryBody.includes('findFirst')) {
            issues.push({
                type: 'PERFORMANCE',
                code: 'QUERY_MISSING_TAKE',
                file: filePath,
                line: lineNumber,
                explanation: `Prisma ${match[1]} query missing take (limit).`,
                suggestion: 'Add take: 50 or a dynamic limit to the query.',
            });
        }
    }

    // Phase 3: N+1 Queries
    const loopMatches = content.matchAll(/\.(map|forEach)\s*\(\s*async/g);
    for (const match of loopMatches) {
        const matchIndex = match.index!;
        const lineNumber = content.substring(0, matchIndex).split('\n').length;
        const block = content.substring(matchIndex, matchIndex + 300);
        if (block.includes('prisma.') || block.includes('tx.')) {
            issues.push({
                type: 'PERFORMANCE',
                code: 'N_PLUS_ONE_QUERY',
                file: filePath,
                line: lineNumber,
                explanation: 'Potential N+1 query detected inside an async loop.',
                suggestion: 'Use a single query with "in" or $transaction, or use Promise.all properly if isolated.',
            });
        }
    }

    // Phase 4: Broken Imports
    const importMatches = content.matchAll(/import\s+.*\s+from\s+['"](.*)['"]/g);
    for (const match of importMatches) {
        const importPath = match[1];
        const matchIndex = match.index!;
        const lineNumber = content.substring(0, matchIndex).split('\n').length;

        if (importPath.startsWith('.') || importPath.startsWith('@/')) {
            let absoluteImportPath = '';
            if (importPath.startsWith('@/')) {
                const base = filePath.includes('frontend') ? FRONTEND_SRC : BACKEND_SRC;
                absoluteImportPath = path.resolve(base, importPath.replace('@/', ''));
            } else {
                absoluteImportPath = path.resolve(path.dirname(filePath), importPath);
            }

            // ESM Fix: If it ends in .js, check the corresponding .ts file
            let searchPath = absoluteImportPath;
            if (searchPath.endsWith('.js')) {
                searchPath = searchPath.slice(0, -3);
            }

            const possibleExtensions = ['', '.ts', '.tsx', '.js', '.jsx', '/index.ts', '/index.tsx'];
            let exists = false;
            for (const ext of possibleExtensions) {
                if (fs.existsSync(searchPath + ext) || fs.existsSync(absoluteImportPath + ext)) {
                    exists = true;
                    break;
                }
            }

            if (!exists) {
                issues.push({
                    type: 'FRONTEND', // Or API depending on file
                    code: 'BROKEN_IMPORT',
                    file: filePath,
                    line: lineNumber,
                    explanation: `Import path "${importPath}" not found.`,
                    suggestion: 'Check the file path and extension.',
                });
            }
        }
    }

    // Phase 6: React Loop Risk
    if (filePath.endsWith('.tsx') && content.includes('useEffect')) {
        const useEffectBlocks = content.matchAll(/useEffect\s*\(\s*\(\)\s*=>\s*\{([\s\S]*?)\}\s*,\s*\[([\s\S]*?)\]\s*\)/g);
        for (const blockMatch of useEffectBlocks) {
            const body = blockMatch[1];
            const deps = blockMatch[2];
            const matchIndex = blockMatch.index!;
            const lineNumber = content.substring(0, matchIndex).split('\n').length;

            if (body.includes('set') && deps.trim() === '') {
                // Empty dependency array used for initial load, usually safe if just setOnce
            } else if (body.includes('set')) {
                // Check if any setter call might depend on values in deps
                // This is still simplified but better than before
                issues.push({
                    type: 'FRONTEND',
                    code: 'REACT_LOOP_RISK',
                    file: filePath,
                    line: lineNumber,
                    explanation: 'useEffect with state setter and dependencies. Potential loop if not carefully guarded.',
                    suggestion: 'Verify dependencies and ensure state updates are conditional.',
                });
            }
        }
    }

    // Phase 7: Forced Redirect
    if (content.includes('window.location.href')) {
        const redirectMatches = content.matchAll(/window\.location\.href\s*=/g);
        for (const match of redirectMatches) {
            const matchIndex = match.index!;
            const lineNumber = content.substring(0, matchIndex).split('\n').length;
            issues.push({
                type: 'API',
                code: 'FORCED_REDIRECT',
                file: filePath,
                line: lineNumber,
                explanation: 'Forced redirection via window.location.href bypasses client-side routing.',
                suggestion: 'Use router.push() for internal navigation.',
            });
        }
    }

    // Phase 8: Filter Injection Risk
    // This phase remains line-based as it's looking for a specific pattern on a single line
    lines.forEach((line, index) => {
        const lineNumber = index + 1;
        if (line.includes('filters') && (line.includes('prisma.') || line.includes('tx.'))) {
            if (!line.includes('storeId')) {
                issues.push({
                    type: 'SECURITY',
                    code: 'FILTER_INJECTION_RISK',
                    file: filePath,
                    line: lineNumber,
                    explanation: 'Dynamic filters might be injected without enforcing storeId.',
                    suggestion: 'Always spread the filter while ensuring storeId is present: { ...filters, storeId }.',
                });
            }
        }
    });
}

function scanSidebarRoutes() {
    const sidebarPath = path.resolve(FRONTEND_SRC, 'components/ui/sidebar.tsx');
    if (!fs.existsSync(sidebarPath)) return;

    const content = fs.readFileSync(sidebarPath, 'utf-8');
    const hrefMatches = content.matchAll(/href:\s*['"](.*?)['"]/g);

    for (const match of hrefMatches) {
        const route = match[1];
        if (route.startsWith('http') || route === '#') continue;

        // Check if route exists in frontend/src/app
        // Next.js routes can be in (groups) or [params]
        const appDir = path.resolve(FRONTEND_SRC, 'app');

        const checkRoute = (currentDir: string, parts: string[]): boolean => {
            if (parts.length === 0) {
                return fs.existsSync(path.join(currentDir, 'page.tsx'));
            }

            const part = parts[0];
            const remaining = parts.slice(1);

            const entries = fs.readdirSync(currentDir);
            for (const entry of entries) {
                const fullPath = path.join(currentDir, entry);
                if (fs.statSync(fullPath).isDirectory()) {
                    if (entry === part) {
                        if (checkRoute(fullPath, remaining)) return true;
                    } else if (entry.startsWith('(') && entry.endsWith(')')) {
                        // Group folder, look inside
                        if (checkRoute(fullPath, parts)) return true;
                    } else if (entry.startsWith('[') && entry.endsWith(']')) {
                        // Param folder, matches any part
                        if (checkRoute(fullPath, remaining)) return true;
                    }
                }
            }
            return false;
        };

        const routeParts = route === '/' ? [] : route.split('/').filter(Boolean);
        if (!checkRoute(appDir, routeParts)) {
            issues.push({
                type: 'FRONTEND',
                code: 'BROKEN_ROUTE',
                file: 'frontend/src/components/ui/sidebar.tsx',
                line: 0,
                explanation: `Route "${route}" defined in sidebar does not exist in the app directory.`,
                suggestion: 'Verify if the page.tsx exists for this route.',
            });
        }
    }
}

function deepScanModules() {
    const criticalModules = [
        'reports_engine',
        'warranty_engine',
        'quotes_engine',
        'finance',
        'pdv'
    ];

    criticalModules.forEach(mod => {
        const modPath = path.resolve(BACKEND_SRC, 'modules', mod);
        if (fs.existsSync(modPath)) {
            // Already scanned by walk, but we can add specific checks here if needed
            // For now, walk does the job. 
        }
    });
}

function walk(dir: string) {
    if (!fs.existsSync(dir)) return;
    const files = fs.readdirSync(dir);
    files.forEach((file) => {
        const fullPath = path.join(dir, file);
        if (fs.statSync(fullPath).isDirectory()) {
            if (file !== 'node_modules' && file !== '.next' && file !== 'dist') {
                walk(fullPath);
            }
        } else if (file.match(/\.(ts|tsx)$/)) {
            scanFile(fullPath);
        }
    });
}

console.log('🚀 Starting Global System Scan...');
walk(BACKEND_SRC);
walk(FRONTEND_SRC);
scanSidebarRoutes();
deepScanModules();

const reportPath = path.resolve(__dirname, '../../SYSTEM_SCAN_REPORT.md');
let report = '# SYSTEM SCAN REPORT\n\nGenerated at: ' + new Date().toLocaleString() + '\n\n';

const sections: (ScanIssue['type'])[] = ['SECURITY', 'PERFORMANCE', 'MULTI_TENANT', 'FRONTEND', 'API'];

sections.forEach((section) => {
    report += `## ${section}\n\n`;
    const sectionIssues = issues.filter((i) => i.type === section);
    if (sectionIssues.length === 0) {
        report += '✅ No issues detected.\n\n';
    } else {
        sectionIssues.forEach((issue) => {
            report += `### ${issue.code}\n`;
            report += `- **File:** ${issue.file}\n`;
            report += `- **Line:** ${issue.line}\n`;
            report += `- **Explanation:** ${issue.explanation}\n`;
            report += `- **Suggestion:** ${issue.suggestion}\n\n`;
        });
    }
});

fs.writeFileSync(reportPath, report);
console.log(`✅ Scan complete! Report generated at: ${reportPath}`);
console.log(`📊 Found ${issues.length} issues.`);
