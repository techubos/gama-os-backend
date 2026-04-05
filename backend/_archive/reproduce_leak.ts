import { prisma, unsafePrisma } from "./src/config/database.ts";

async function runAudit() {
  const storeA = "cmn6k44e500001yyxbgokyt3g"; // Gama Digital
  const storeB = "cmn6u2icr00001yt5gea7jn17"; // GAMA Store (Nova)

  console.log("=== AUDITORIA DE ISOLAMENTO CROSS-TENANT ===");

  const modules = [
    { name: "Clientes", model: prisma.client },
    { name: "OS", model: prisma.serviceOrder },
    { name: "Produtos", model: prisma.product },
    { name: "Vendas", model: prisma.sale },
    { name: "Financeiro", model: prisma.financialTransaction },
  ];

  for (const mod of modules) {
    try {
      // Tentar buscar SEM storeId (O Guard deve barrar)
      console.log(`\nVerificando ${mod.name}...`);
      try {
        await (mod.model as any).findMany({});
        console.log(`❌ FAIL: ${mod.name} permitiu query sem storeId! (Vazamento Global)`);
      } catch (e: any) {
        console.log(`✅ OK: Guard bloqueou query sem storeId em ${mod.name}`);
      }

      // Tentar buscar COM storeId da Loja B, ver se vem dados da Loja A
      const dataB = await (mod.model as any).findMany({
        where: { storeId: storeB }
      });

      const leaked = dataB.filter((item: any) => item.storeId !== storeB);
      if (leaked.length > 0) {
        console.log(`❌ LEAK: ${mod.name} retornou ${leaked.length} registros de outras lojas mesmo pedindo storeId da Loja B!`);
      } else {
        console.log(`✅ OK: ${mod.name} retornou apenas dados da Loja B (${dataB.length} registros)`);
      }

      // ⚠️ TESTE CRÍTICO: Buscar todos via unsafePrisma para ver o real estado
      const all = await (unsafePrisma as any)[(mod.model as any).name || mod.name].findMany();
      const storeACount = all.filter((i: any) => i.storeId === storeA).length;
      const storeBCount = all.filter((i: any) => i.storeId === storeB).length;
      console.log(`Estatísticas Reais: Loja A: ${storeACount} | Loja B: ${storeBCount}`);

    } catch (err: any) {
      console.error(`Erro ao auditar ${mod.name}:`, err.message);
    }
  }
}

runAudit().finally(() => process.exit());
