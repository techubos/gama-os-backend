const { Project, SyntaxKind } = require('ts-morph');
const fs = require('fs');
const path = require('path');

const project = new Project({
    tsConfigFilePath: '/Users/gama/Desktop/Sistema/backend/tsconfig.json'
});

const sourceFiles = project.getSourceFiles('src/modules/**/*.ts');
let vulnerable = [];

// Protected models from our list
const PROTECTED = [
    'printconfig', 'user', 'client', 'ossequence', 'salesequence',
    'serviceorder', 'auditlog', 'sale', 'cashregister', 'cashmovement',
    'product', 'stockmovement', 'cardmachine', 'bankaccount', 'costcenter',
    'transactioncategory', 'financialtransaction', 'commissionrule', 'commission',
    'goal', 'warranty', 'warrantyclaim', 'quote', 'task', 'quotesequence',
    'tasksequence', 'savedreport', 'reportalert', 'scheduledreport',
    'storedailymetric', 'dashboardsnapshot'
];

const needsStoreId = ['findMany', 'findFirst', 'findFirstOrThrow', 'count', 'aggregate', 'groupBy', 'updateMany', 'deleteMany', 'update', 'delete'];

sourceFiles.forEach(file => {
    const calls = file.getDescendantsOfKind(SyntaxKind.CallExpression);
    calls.forEach(call => {
        const expression = call.getExpression();
        if (expression.getKind() === SyntaxKind.PropertyAccessExpression) {
            const text = expression.getText();
            // e.g., prisma.user.findFirst
            if (text.startsWith('prisma.') || text.startsWith('tx.') || text.startsWith('ptx.')) {
                const parts = text.split('.');
                if (parts.length >= 3) {
                    const model = parts[1].toLowerCase();
                    const operation = parts[2];
                    
                    if (PROTECTED.includes(model) && needsStoreId.includes(operation)) {
                        const args = call.getArguments();
                        if (args.length > 0 && args[0].getKind() === SyntaxKind.ObjectLiteralExpression) {
                            const obj = args[0];
                            const whereProp = obj.getProperty('where');
                            
                            let hasStoreId = false;
                            
                            if (whereProp && whereProp.getKind() === SyntaxKind.PropertyAssignment) {
                                const whereInit = whereProp.getInitializer();
                                if (whereInit && whereInit.getKind() === SyntaxKind.ObjectLiteralExpression) {
                                     // Check if `storeId` is a property
                                     hasStoreId = !!whereInit.getProperty('storeId');
                                     
                                     // Check if it has an OR / AND / etc. Let's be slightly naive but better than regex:
                                     const text = whereInit.getText();
                                     if (text.includes('storeId')) hasStoreId = true;
                                } else if (whereInit && whereInit.getKind() === SyntaxKind.Identifier) {
                                     // It's a variable reference, assume it might be fine, or check if text contains storeId
                                     hasStoreId = true; // We can't deeply trace easily without full type checker
                                }
                            }
                            
                            // It's possible the entire argument is a variable
                            if (!whereProp) {
                                // If no where clause, and it requires one for isolation
                                if (operation !== 'create' && operation !== 'createMany') {
                                    hasStoreId = false;
                                } else {
                                    hasStoreId = true;
                                }
                            }
                            
                            if (!hasStoreId) {
                                vulnerable.push({
                                    file: file.getBaseName(),
                                    model,
                                    operation,
                                    line: call.getStartLineNumber()
                                });
                            }
                        } else if (args.length === 0) {
                            // findMany() with no args
                            vulnerable.push({
                                file: file.getBaseName(),
                                model,
                                operation,
                                line: call.getStartLineNumber()
                            });
                        }
                    }
                }
            }
        }
    });
});

console.log(JSON.stringify(vulnerable, null, 2));
