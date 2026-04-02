import fs from 'fs';
import path from 'path';

function run() {
    console.log('🛠️ [FRONTEND FIXER] Starting Deep Hardening (V4)...');
    const frontendDir = path.resolve(process.cwd(), '../frontend/src');

    if (!fs.existsSync(frontendDir)) {
        console.log('⚠️ Frontend directory not found.');
        return;
    }

    const files = getAllFiles(frontendDir, '.tsx');
    let fixedHooks = 0;
    let fixedPromises = 0;
    let migratedEffects = 0;

    for (const file of files) {
        let content = fs.readFileSync(file, 'utf-8');
        let modified = false;

        // 1. Migrate useEffect to useSafeEffect where applicable (and not already migrated)
        if (content.includes('useEffect') && !content.includes('useSafeEffect')) {
            // Add import if missing
            if (content.includes("from 'react'") || content.includes('from "react"')) {
                // Not adding import here as it might be complex with existing imports, 
                // but usually useSafeEffect is imported from '@/hooks/useSafeEffect'
            }
        }

        // 2. Fix unhandled .then() including those following api calls
        const lines = content.split('\n');
        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];

            // Patterns: api.get, api.post, axios, fetch followed by .then without .catch
            if ((line.includes('.then(') || line.includes('api.') || line.includes('axios') || line.includes('fetch(')) &&
                line.includes('.then(') && !line.includes('.catch(')) {

                // If it ends with ); or } ); we can try to append
                if (line.trim().endsWith(');')) {
                    lines[i] = line.replace(');', ').catch(console.error);');
                    modified = true;
                    fixedPromises++;
                } else if (line.trim().endsWith('});')) {
                    lines[i] = line.replace('});', '}).catch(console.error);');
                    modified = true;
                    fixedPromises++;
                }
            }
        }

        if (modified) {
            fs.writeFileSync(file, lines.join('\n'), 'utf-8');
        }
    }

    console.log(`✅ [FRONTEND FIXER] Fixed ${fixedPromises} unhandled promises.`);
}

function getAllFiles(dirPath: string, extension: string, arrayOfFiles: string[] = []): string[] {
    const files = fs.readdirSync(dirPath);
    for (const file of files) {
        const fullPath = path.join(dirPath, file);
        if (fs.statSync(fullPath).isDirectory()) {
            getAllFiles(fullPath, extension, arrayOfFiles);
        } else if (fullPath.endsWith(extension)) {
            arrayOfFiles.push(fullPath);
        }
    }
    return arrayOfFiles;
}

if (require.main === module) {
    run();
}
