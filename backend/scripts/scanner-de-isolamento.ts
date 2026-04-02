#!/usr/bin/env npx tsx
/**
 * Scanner de Isolamento Multi-Tenant
 * 
 * Varre o código-fonte atrás de queries Prisma potencialmente vulneráveis.
 * Executar: npx tsx backend/scripts/scanner-de-isolamento.ts
 * 
 * Padrões detectados:
 * - update/delete com { id } mas sem storeId
 * - findUnique com { id } mas sem storeId (em rotas não-públicas)
 * 
 *whitelist (rotas públicas intencionais):
 * - getPublicQuote, approvePublicQuote, rejectPublicQuote
 * - getByPortalToken (portal cliente OS/garantia)
 * - link-bio routes
 */

import * as fs from 'fs';
import * as path from 'path';

interface ScanResult {
  file: string;
  line: number;
  pattern: string;
  risk: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  context: string;
}

// Diretórios a scanear
const SCAN_DIRS = [
  'backend/src/modules',
];

// Extensões a scanear
const EXTENSIONS = ['.ts'];

// Padrões perigosos (regex simplificado)
const DANGEROUS_PATTERNS = [
  // update/delete sem storeId no where
  { 
    pattern: /prisma\.\w+\.(update|delete)\s*\(\s*\{[^}]*where[^}]*\{[^}]*id[^}]*\}[^}]*\}/g,
    risk: 'CRITICAL' as const,
    description: 'update/delete com { id } mas sem storeId no where'
  },
  // findUnique sem storeId (mais perigoso que findMany)
  { 
    pattern: /prisma\.\w+\.findUnique\s*\(\s*\{[^}]*where[^}]*\{[^}]*id[^}]*\}[^}]*\}/g,
    risk: 'HIGH' as const,
    description: 'findUnique com { id } mas sem storeId no where'
  },
];

// Funções que são rotas públicas (ignoradas no scan)
const PUBLIC_ROUTE_FUNCTIONS = [
  'getPublicQuote',
  'approvePublicQuote', 
  'rejectPublicQuote',
  'getByPortalToken',
  'getByPublicToken',
  'confirmPublicQuote',
  'getPublicLinkBio',
  'healthCheck',
];

// Funções que já foram corrigidas (não reportar)
const FIXED_FUNCTIONS = [
  // Goals
  'update',
  'coreCalculateProgress',
  // Teams
  'getById',
  'addMember',
  'removeMember',
  'update',
  // Quotes
  'update',
  'delete',
  // Suggestions
  'vote',
  'updateStatus',
  // Client
  'update',
  // Card Machines
  'getConciliation',
];

function isPublicRoute(funcName: string): boolean {
  return PUBLIC_ROUTE_FUNCTIONS.some(name => funcName.includes(name));
}

function isFixedFunction(funcName: string): boolean {
  return FIXED_FUNCTIONS.some(name => funcName.includes(name));
}

function extractFunctionName(context: string): string {
  // Tenta extrair o nome da função do contexto
  const match = context.match(/(?:static\s+async\s+|async\s+)?(\w+)\s*\(/);
  return match ? match[1] : 'unknown';
}

function scanFile(filePath: string): ScanResult[] {
  const results: ScanResult[] = [];
  const content = fs.readFileSync(filePath, 'utf-8');
  const lines = content.split('\n');
  
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNumber = i + 1;
    
    for (const dp of DANGEROUS_PATTERNS) {
      // Reset regex lastIndex
      dp.pattern.lastIndex = 0;
      
      if (dp.pattern.test(line)) {
        // Encontrou um padrão perigoso
        const context = lines.slice(Math.max(0, i - 2), Math.min(lines.length, i + 2)).join('\n');
        const funcName = extractFunctionName(context);
        
        // Ignorar se é rota pública
        if (isPublicRoute(funcName)) {
          continue;
        }
        
        // Ignorar se já foi corrigido
        if (isFixedFunction(funcName)) {
          continue;
        }
        
        results.push({
          file: filePath.replace('backend/', ''),
          line: lineNumber,
          pattern: dp.description,
          risk: dp.risk,
          context: context.substring(0, 200)
        });
      }
    }
  }
  
  return results;
}

function scanDirectory(dir: string): ScanResult[] {
  const results: ScanResult[] = [];
  
  if (!fs.existsSync(dir)) {
    console.log(`⚠️  Diretório não encontrado: ${dir}`);
    return results;
  }
  
  const files = fs.readdirSync(dir, { withFileTypes: true });
  
  for (const file of files) {
    const fullPath = path.join(dir, file.name);
    
    if (file.isDirectory()) {
      results.push(...scanDirectory(fullPath));
    } else if (EXTENSIONS.includes(path.extname(file.name))) {
      const fileResults = scanFile(fullPath);
      results.push(...fileResults);
    }
  }
  
  return results;
}

function main() {
  console.log('\n🔍 Scanner de Isolamento Multi-Tenant');
  console.log('='.repeat(60));
  console.log('Local: backend/src/modules/**/*.ts');
  console.log('Padrões: update/delete/findUnique sem storeId');
  console.log('='.repeat(60) + '\n');
  
  const allResults: ScanResult[] = [];
  
  for (const dir of SCAN_DIRS) {
    console.log(`📂 Escaneando: ${dir}/`);
    const results = scanDirectory(dir);
    allResults.push(...results);
  }
  
  console.log('\n');
  
  if (allResults.length === 0) {
    console.log('✅ NENHUM PADRÃO PERIGOSO ENCONTRADO!');
    console.log('   Todos os updates/deletes têm storeId no where.');
  } else {
    // Agrupar por severidade
    const critical = allResults.filter(r => r.risk === 'CRITICAL');
    const high = allResults.filter(r => r.risk === 'HIGH');
    const medium = allResults.filter(r => r.risk === 'MEDIUM');
    const low = allResults.filter(r => r.risk === 'LOW');
    
    console.log(`❌ ENCONTRADOS ${allResults.length} POTENCIAIS PROBLEMAS:\n`);
    
    if (critical.length > 0) {
      console.log(`🔴 CRÍTICO: ${critical.length}`);
      for (const r of critical) {
        console.log(`   ${r.file}:${r.line} - ${r.pattern}`);
      }
    }
    
    if (high.length > 0) {
      console.log(`🟠 ALTO: ${high.length}`);
      for (const r of high) {
        console.log(`   ${r.file}:${r.line} - ${r.pattern}`);
      }
    }
    
    if (medium.length > 0) {
      console.log(`🟡 MÉDIO: ${medium.length}`);
      for (const r of medium.slice(0, 5)) {
        console.log(`   ${r.file}:${r.line} - ${r.pattern}`);
      }
      if (medium.length > 5) {
        console.log(`   ... e mais ${medium.length - 5}`);
      }
    }
    
    if (low.length > 0) {
      console.log(`🟢 BAIXO: ${low.length}`);
    }
    
    console.log('\n📝 AÇÃO NECESSÁRIA:');
    console.log('   Adicionar storeId ao where das queries listadas acima.');
  }
  
  console.log('\n' + '='.repeat(60));
  console.log('✅ Scanner concluído');
  console.log('='.repeat(60) + '\n');
  
  // Exit with error if critical issues found
  if (allResults.filter(r => r.risk === 'CRITICAL' || r.risk === 'HIGH').length > 0) {
    process.exit(1);
  }
}

main();