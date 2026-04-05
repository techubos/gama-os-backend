// diag-employees.ts
import { env } from './config/env.js';
import { logger } from './config/logger.js';

async function diag() {
    const modules = [
        './modules/employees/employee.schemas.js',
        './modules/employees/employee-pdf.service.js',
        './modules/employees/employee.service.js',
        './modules/employees/employee.controller.js',
        './modules/employees/employee.routes.js'
    ];

    for (const mod of modules) {
        console.log(`[DIAG_EMP] importing ${mod}...`);
        try {
            await import(mod);
            console.log(`[DIAG_EMP] ${mod} OK`);
        } catch (e) {
            console.error(`[DIAG_EMP] ${mod} FAILED:`, e);
        }
    }
}

diag();
