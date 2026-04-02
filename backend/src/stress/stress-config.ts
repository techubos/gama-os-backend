import dotenv from 'dotenv';
dotenv.config();

export const STRESS_CONFIG = {
    stores: Number(process.env.STRESS_STORES) || 50,
    usersPerStore: Number(process.env.STRESS_USERS_PER_STORE) || 10,
    salesPerMinute: Number(process.env.STRESS_SALES_PER_MIN) || 200,
    serviceOrdersPerMinute: Number(process.env.STRESS_OS_PER_MIN) || 100,
    apiReadsPerMinute: Number(process.env.STRESS_READS_PER_MIN) || 500,
    durationMinutes: Number(process.env.STRESS_DURATION_MINS) || 5, // Default 5 minutes
    apiUrl: process.env.STRESS_API_URL || 'http://localhost:3001/api',
};

// Ensure JWT secret is present to generate tokens
export const JWT_SECRET = process.env.JWT_SECRET || 'gama-os-secret-key';
