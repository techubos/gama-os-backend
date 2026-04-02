import { beforeAll, afterAll, afterEach } from 'vitest';
import { prisma } from '../../src/config/database.js';

// Cleanup after each test
afterEach(async () => {
  // Clean up test data if needed
});

// Global teardown
afterAll(async () => {
  await prisma.$disconnect();
});
