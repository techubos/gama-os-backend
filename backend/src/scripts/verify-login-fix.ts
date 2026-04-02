import { AuthService } from '../modules/auth/auth.service.js';
import { prisma } from '../config/database.js';

async function verify() {
  try {
    console.log('Testing login for test@example.com...');
    const result = await AuthService.login({
      email: 'test@example.com',
      password: 'password123',
      storeSlug: 'test-store'
    });

    console.log('Login successful! Checking RefreshToken in database...');
    
    const refreshTokens = await prisma.refreshToken.findMany({
      where: { userId: result.user.id, storeId: result.store.id }
    });

    if (refreshTokens.length > 0 && refreshTokens[0].storeId) {
      console.log('Success! RefreshToken created with storeId:', refreshTokens[0].storeId);
    } else {
      console.error('Failure! RefreshToken missing storeId or not created.', refreshTokens);
    }
  } catch (error) {
    console.error('Login test failed:', error);
  } finally {
    await prisma.$disconnect();
  }
}

verify();
