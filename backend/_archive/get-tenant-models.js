const fs = require('fs');
const content = fs.readFileSync('./prisma/schema.prisma', 'utf8');
const models = [];
let currentModel = null;
const lines = content.split('\n');
for (let line of lines) {
    line = line.trim();
    if (line.startsWith('model ')) {
        currentModel = line.split(' ')[1];
    }
    if (currentModel && line.includes('storeId')) {
        models.push(currentModel);
        currentModel = null; // move to next
    }
}
console.log(JSON.stringify(models));
