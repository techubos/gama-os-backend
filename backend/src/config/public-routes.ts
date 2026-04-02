/**
 * DOCUMENTAÇÃO DE ROTAS PÚBLICAS
 * 
 * Este documento lista todas as rotas públicas intencionais do sistema.
 * Rotas públicas não requerem autenticação nem validação de storeId.
 * 
 * IMPORTANTE: Cada rota pública deve ter justification clara.
 */

/**
 * ROTAS PÚBLICAS AUTORIZADAS
 */

export const PUBLIC_ROUTES = {
  /**
   * AUTENTICAÇÃO
   * Justificativa: Usuários precisam de acesso público para login/register
   */
  '/api/auth/login': {
    public: true,
    justification: 'Endpoint de login público para usuários autenticarem',
    auth: false,
    tenant: false
  },
  '/api/auth/register': {
    public: true,
    justification: 'Endpoint de registro público para novos usuários',
    auth: false,
    tenant: false
  },

  /**
   * SAÚDE E METRICAS
   * Justificativa: Monitoramento externo precisa de acesso público
   */
  '/api/health': {
    public: true,
    justification: 'Health check para load balancers e monitors',
    auth: false,
    tenant: false
  },
  '/api/system/health': {
    public: true,
    justification: 'Health check detalhado do sistema',
    auth: false,
    tenant: false
  },
  '/api/system/metrics': {
    public: true,
    justification: 'Métricas para Prometheus/monitoring',
    auth: false,
    tenant: false
  },

  /**
   * ORÇAMENTOS PÚBLICOS (PORTAL DO CLIENTE)
   * Justificativa: Clientes acessam orçamentos via link público com token
   */
  '/api/public/quotes/:id': {
    public: true,
    justification: 'Cliente visualiza orçamento via link público (token único)',
    auth: false,
    tenant: false,
    note: 'Validação por token público, não por storeId'
  },
  '/api/public/quotes/:id/approve': {
    public: true,
    justification: 'Cliente aprova orçamento via link público',
    auth: false,
    tenant: false,
    note: 'Validação por token público'
  },
  '/api/public/quotes/:id/reject': {
    public: true,
    justification: 'Cliente rejeita orçamento via link público',
    auth: false,
    tenant: false,
    note: 'Validação por token público'
  },

  /**
   * ORDEM DE SERVIÇO PÚBLICA (PORTAL DO CLIENTE)
   * Justificativa: Clientes acessam OS via link público com token
   */
  '/api/public/os/:token': {
    public: true,
    justification: 'Cliente visualiza OS via portal público (token único)',
    auth: false,
    tenant: false,
    note: 'Validação por portalToken'
  },

  /**
   * GARANTIAS PÚBLICAS (PORTAL DO CLIENTE)
   * Justificativa: Clientes acessam garantias via link público com token
   */
  '/api/public/warranties/:token': {
    public: true,
    justification: 'Cliente visualiza garantia via portal público (token único)',
    auth: false,
    tenant: false,
    note: 'Validação por portalToken'
  },

  /**
   * LINK BIO PÚBLICO
   * Justificativa: Página de Link Bio é pública por design (marketing)
   */
  '/api/public/link-bio': {
    public: true,
    justification: 'Dados públicos do Link Bio para exibição em site público',
    auth: false,
    tenant: false,
    note: 'Dados configurados pelo dono da loja para exposição pública'
  },
};

/**
 * Verifica se uma rota é pública
 */
export function isPublicRoute(path: string): boolean {
  return Object.keys(PUBLIC_ROUTES).some(route => {
    // Simple prefix match
    const routePattern = route.replace(/:[\w]+/g, '[^/]+');
    const regex = new RegExp(`^${routePattern}`);
    return regex.test(path);
  });
}

/**
 * Obtém justificativa de rota pública
 */
export function getPublicRouteJustification(path: string): string | undefined {
  const route = Object.keys(PUBLIC_ROUTES).find(r => {
    const routePattern = r.replace(/:[\w]+/g, '[^/]+');
    const regex = new RegExp(`^${routePattern}`);
    return regex.test(path);
  });
  
  return route ? PUBLIC_ROUTES[route as keyof typeof PUBLIC_ROUTES].justification : undefined;
}