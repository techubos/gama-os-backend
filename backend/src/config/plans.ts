// Plans configuration — GAMA OS SaaS
// Preços em centavos (R$ 49,90 = 4990 centavos)

export const PLANS = {
  ESSENCIAL: {
    name: 'Essencial',
    monthly: 4990,    // R$ 49,90
    yearly: 47904,    // ~R$ 479,04 (20% off)
    maxUsers: 1,
    maxStores: 1,
  },
  ESCALA: {
    name: 'Escala',
    monthly: 10990,   // R$ 109,90
    yearly: 105504,   // ~R$ 1.055,04 (20% off)
    maxUsers: 3,
    maxStores: 1,
  },
  IMPERIO: {
    name: 'Império',
    monthly: 14990,    // R$ 149,90
    yearly: 143904,   // ~R$ 1.439,04 (20% off)
    maxUsers: 5,
    maxStores: 999,
  },
};

export const TRIAL_DAYS = 14;
export const TRIAL_OS_LIMIT = null; // not implemented yet
export const TRIAL_PRODUCTS_LIMIT = null; // not implemented yet
