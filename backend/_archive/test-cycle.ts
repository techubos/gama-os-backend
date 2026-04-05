async function run() {
    console.log('Importing ReportsController...');
    const { ReportsController } = await import('./modules/reports_engine/controllers/reports.controller.js');
    console.log('ReportsController OK');

    console.log('Importing report.routes...');
    const reportRoutes = await import('./modules/reports_engine/report.routes.js');
    console.log('report.routes OK');

    console.log('CYCLE TEST PASSED');
}

run().catch(err => {
    console.error('CYCLE TEST FAILED:', err);
    process.exit(1);
});
