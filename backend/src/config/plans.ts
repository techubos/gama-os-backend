// Plans configuration — to be implemented in Module 4 (Asaas integration)
export const PLANS = {
  STARTER: {
    name: 'Starter',
    monthly: 9700,   // cents
    yearly: 93120,
    maxUsers: 2,
    features: ['os', 'pdv_basic', 'finance_basic', 'stock', 'clients'],
  },
  PROFESSIONAL: {
    name: 'Profissional',
    monthly: 19700,
    yearly: 189120,
    maxUsers: 5,
    features: ['os', 'pdv', 'finance', 'stock', 'clients', 'reports', 'commissions', 'crm'],
  },
  BUSINESS: {
    name: 'Business',
    monthly: 39700,
    yearly: 381120,
    maxUsers: 999,
    features: ['all', 'multi_store', 'api_access', 'priority_support'],
  },
};

export const TRIAL_DAYS = 14;
export const TRIAL_OS_LIMIT = null; // not implemented yet
export const TRIAL_PRODUCTS_LIMIT = null; // not implemented yet
