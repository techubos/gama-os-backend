export const SIM_CONFIG = {
    apiUrl: process.env.API_URL || 'http://localhost:3000/api',
    durationMinutes: Number(process.env.SIM_DURATION) || 10,
    stores: Number(process.env.SIM_STORES) || 20,
    users: Number(process.env.SIM_USERS) || 200,
    actionsPerUser: Number(process.env.SIM_ACTIONS_PER_USER) || 10,
    delayMinMs: 100,
    delayMaxMs: 500
};
