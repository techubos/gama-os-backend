import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/integration/**/*.test.ts'],
    // Excluir auth tests que precisam de setup específico
    exclude: ['**/auth*.test.ts'],
    testTimeout: 120000,
    hookTimeout: 300000,
    pool: 'forks',
    poolOptions: {
      forks: {
        singleFork: true,
      },
    },
    // RODAR UM ARQUIVO POR VEZ para evitar conflitos de banco
    fileParallelism: false,
  },
});
