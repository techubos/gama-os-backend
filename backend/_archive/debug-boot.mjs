console.log('Starting import test...');
import('./src/app.js').then(m => {
    console.log('app.js loaded!');
    process.exit(0);
}).catch(e => {
    console.error('Error:', e.message, e.stack);
    process.exit(1);
});