import { PrintService } from './src/modules/print/print.service';

async function testModels() {
    const mockData = {
        id: '123456789',
        osNumber: '1001',
        client: { name: 'João Silva', phone: '11999999999' },
        deviceBrand: 'Apple',
        deviceModel: 'iPhone 13',
        reportedIssue: 'Tela quebrada',
        store: { name: 'GAMA IPHONE', cnpj: '00.000.000/0001-00' }
    };

    const config = { name: 'GAMA IPHONE', cnpj: '00.000.000/0001-00' };

    const models = ['classic', 'modern', 'compact'] as const;
    const formats = ['A4', '80mm'] as const;

    console.log('--- TESTANDO MODELOS DE IMPRESSÃO ---');

    for (const model of models) {
        for (const format of formats) {
            const options = { model, format };
            const html = await (PrintService as any).getBaseTemplate(
                await (PrintService as any).getOSInputTemplate(mockData, options),
                mockData.store,
                options
            );

            console.log(`\n[MODELO: ${model.toUpperCase()} | FORMATO: ${format}]`);
            if (html.includes(`model-${model}`)) {
                console.log('✅ Classe de modelo injetada corretamente.');
            } else {
                console.log('❌ Classe de modelo AUSENTE!');
            }

            if (model === 'modern' && html.includes('--primary: #2563eb')) {
                console.log('✅ CSS Moderno (Azul) detectado.');
            }
            if (model === 'compact' && html.includes('JetBrains Mono')) {
                console.log('✅ Fonte Compacta (Mono) detectada.');
            }
        }
    }
}

testModels().catch(console.error);
