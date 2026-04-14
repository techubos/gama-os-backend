// backend/src/modules/subscription/features/upgrade-messages.const.ts

import { FeatureKey } from './plan-features.const';

type UpgradeMessage = {
  requiredPlan: string;
  message: string;
  cta: string;
};

export const UPGRADE_MESSAGES: Partial<Record<FeatureKey, UpgradeMessage>> = {
  // FUNCIONARIOS
  FUNCIONARIOS: {
    requiredPlan: 'Escala',
    message: 'Gerencie sua equipe com o plano Escala',
    cta: 'Fazer upgrade para Escala',
  },
  FUNCIONARIOS_RANKING: {
    requiredPlan: 'Escala',
    message: 'Ranking de vendedores disponível no plano Escala',
    cta: 'Fazer upgrade para Escala',
  },
  FUNCIONARIOS_COMISSAO: {
    requiredPlan: 'Escala',
    message: 'Controle de comissões no plano Escala',
    cta: 'Fazer upgrade para Escala',
  },
  FUNCIONARIOS_REGRAS_COMISSAO: {
    requiredPlan: 'Escala',
    message: 'Regras de comissão no plano Escala',
    cta: 'Fazer upgrade para Escala',
  },
  FUNCIONARIOS_LOGS: {
    requiredPlan: 'Escala',
    message: 'Logs de auditoria por usuário no plano Escala',
    cta: 'Fazer upgrade para Escala',
  },

  // ORCAMENTOS
  ORCAMENTOS: {
    requiredPlan: 'Escala',
    message: 'Orçamentos profissionais no plano Escala',
    cta: 'Fazer upgrade para Escala',
  },
  ORCAMENTOS_PIPELINE: {
    requiredPlan: 'Escala',
    message: 'Kanban de orçamentos no plano Escala',
    cta: 'Fazer upgrade para Escala',
  },
  ORCAMENTOS_ENGINE: {
    requiredPlan: 'Escala',
    message: 'Motor de orçamentos no plano Escala',
    cta: 'Fazer upgrade para Escala',
  },
  ORCAMENTOS_CONVERSAO_OS: {
    requiredPlan: 'Escala',
    message: 'Conversão de orçamentos em OS no plano Escala',
    cta: 'Fazer upgrade para Escala',
  },

  // OS
  OS_PORTAL_CLIENTE: {
    requiredPlan: 'Escala',
    message: 'Portal do cliente disponível no plano Escala',
    cta: 'Fazer upgrade para Escala',
  },
  OS_PAGAMENTOS: {
    requiredPlan: 'Escala',
    message: 'Pagamentos na OS no plano Escala',
    cta: 'Fazer upgrade para Escala',
  },
  OS_METRICAS_AVANCADAS: {
    requiredPlan: 'Escala',
    message: 'Métricas operacionais avançadas no plano Escala',
    cta: 'Fazer upgrade para Escala',
  },

  // VENDAS
  VENDAS_EXPORT_PDF: {
    requiredPlan: 'Escala',
    message: 'Exportar vendas em PDF no plano Escala',
    cta: 'Fazer upgrade para Escala',
  },
  VENDAS_EXPORT_EXCEL: {
    requiredPlan: 'Escala',
    message: 'Exportar vendas em Excel no plano Escala',
    cta: 'Fazer upgrade para Escala',
  },
  VENDAS_POR_VENDEDOR: {
    requiredPlan: 'Escala',
    message: 'Relatórios de vendas por vendedor no plano Escala',
    cta: 'Fazer upgrade para Escala',
  },

  // MAQUININHAS
  MAQUININHAS: {
    requiredPlan: 'Escala',
    message: 'Máquinhas de cartão no plano Escala',
    cta: 'Fazer upgrade para Escala',
  },
  MAQUININHAS_SIMULACAO_TAXAS: {
    requiredPlan: 'Escala',
    message: 'Simulação de taxas no plano Escala',
    cta: 'Fazer upgrade para Escala',
  },
  MAQUININHAS_SIMULACAO_VOLUME: {
    requiredPlan: 'Escala',
    message: 'Simulação por volume no plano Escala',
    cta: 'Fazer upgrade para Escala',
  },
  MAQUININHAS_INSIGHTS: {
    requiredPlan: 'Império',
    message: 'Insights de máquinhas no plano Império',
    cta: 'Fazer upgrade para Império',
  },
  MAQUININHAS_CONCILIACAO: {
    requiredPlan: 'Império',
    message: 'Conciliação de máquinhas no plano Império',
    cta: 'Fazer upgrade para Império',
  },

  // FINANCEIRO
  FINANCEIRO_CONTAS_BANCARIAS: {
    requiredPlan: 'Escala',
    message: 'Contas bancárias no plano Escala',
    cta: 'Fazer upgrade para Escala',
  },
  FINANCEIRO_CENTROS_CUSTO: {
    requiredPlan: 'Escala',
    message: 'Centros de custo no plano Escala',
    cta: 'Fazer upgrade para Escala',
  },
  FINANCEIRO_DASHBOARD: {
    requiredPlan: 'Escala',
    message: 'Dashboard financeiro no plano Escala',
    cta: 'Fazer upgrade para Escala',
  },
  FINANCEIRO_COMISSOES: {
    requiredPlan: 'Escala',
    message: 'Comissões no plano Escala',
    cta: 'Fazer upgrade para Escala',
  },
  FINANCEIRO_PERIODOS: {
    requiredPlan: 'Escala',
    message: 'Períodos financeiros no plano Escala',
    cta: 'Fazer upgrade para Escala',
  },
  FINANCEIRO_DRE: {
    requiredPlan: 'Império',
    message: 'DRE disponível no plano Império',
    cta: 'Fazer upgrade para Império',
  },
  FINANCEIRO_CONCILIACAO: {
    requiredPlan: 'Império',
    message: 'Conciliação bancária no plano Império',
    cta: 'Fazer upgrade para Império',
  },

  // APARELHOS
  APARELHOS_TRADEIN: {
    requiredPlan: 'Escala',
    message: 'Trade-in de aparelhos no plano Escala',
    cta: 'Fazer upgrade para Escala',
  },
  APARELHOS_DEMANDAS: {
    requiredPlan: 'Império',
    message: 'Demandas de aparelhos no plano Império',
    cta: 'Fazer upgrade para Império',
  },
  APARELHOS_VENDAS: {
    requiredPlan: 'Império',
    message: 'Vendas de aparelhos no plano Império',
    cta: 'Fazer upgrade para Império',
  },

  // GARANTIAS
  MOTOR_GARANTIAS: {
    requiredPlan: 'Império',
    message: 'Motor de garantias no plano Império',
    cta: 'Fazer upgrade para Império',
  },
  GARANTIAS_CLAIMS: {
    requiredPlan: 'Império',
    message: 'Claims de garantia no plano Império',
    cta: 'Fazer upgrade para Império',
  },

  // CATALOGO
  CATALOGO_PUBLICO: {
    requiredPlan: 'Império',
    message: 'Catálogo online disponível no plano Império',
    cta: 'Fazer upgrade para Império',
  },
  LINK_BIO: {
    requiredPlan: 'Império',
    message: 'Link Bio disponível no plano Império',
    cta: 'Fazer upgrade para Império',
  },

  // RELATORIOS
  RELATORIOS_AVANCADOS: {
    requiredPlan: 'Escala',
    message: 'Relatórios avançados no plano Escala',
    cta: 'Fazer upgrade para Escala',
  },
  RELATORIOS_CONSTRUTOR: {
    requiredPlan: 'Império',
    message: 'Construtor de relatórios no plano Império',
    cta: 'Fazer upgrade para Império',
  },
  RELATORIOS_SALVOS: {
    requiredPlan: 'Império',
    message: 'Relatórios salvos no plano Império',
    cta: 'Fazer upgrade para Império',
  },
  RELATORIOS_ALERTAS: {
    requiredPlan: 'Império',
    message: 'Alertas agendados no plano Império',
    cta: 'Fazer upgrade para Império',
  },
  RELATORIOS_EXPORT_FULL: {
    requiredPlan: 'Império',
    message: 'Exportação completa no plano Império',
    cta: 'Fazer upgrade para Império',
  },

  // DASHBOARD
  DASHBOARD_OPERACIONAL: {
    requiredPlan: 'Escala',
    message: 'Dashboard operacional no plano Escala',
    cta: 'Fazer upgrade para Escala',
  },
  DASHBOARD_EXECUTIVO: {
    requiredPlan: 'Império',
    message: 'Dashboard executivo no plano Império',
    cta: 'Fazer upgrade para Império',
  },
  DASHBOARD_MODO_TV: {
    requiredPlan: 'Império',
    message: 'Modo TV disponível no plano Império',
    cta: 'Fazer upgrade para Império',
  },

  // METAS E EQUIPES
  METAS: {
    requiredPlan: 'Império',
    message: 'Metas e equipes no plano Império',
    cta: 'Fazer upgrade para Império',
  },
  EQUIPES: {
    requiredPlan: 'Império',
    message: 'Equipes no plano Império',
    cta: 'Fazer upgrade para Império',
  },
  METAS_RANKING: {
    requiredPlan: 'Império',
    message: 'Ranking de equipes no plano Império',
    cta: 'Fazer upgrade para Império',
  },
  METAS_SIMULACAO: {
    requiredPlan: 'Império',
    message: 'Simulação de metas no plano Império',
    cta: 'Fazer upgrade para Império',
  },

  // TAREFAS
  TAREFAS_OPERACIONAIS: {
    requiredPlan: 'Escala',
    message: 'Tarefas operacionais no plano Escala',
    cta: 'Fazer upgrade para Escala',
  },
  TAREFAS_AVANCADAS: {
    requiredPlan: 'Império',
    message: 'Tarefas avançadas no plano Império',
    cta: 'Fazer upgrade para Império',
  },

  // IMPRESSAO
  IMPRESSAO_ORCAMENTO: {
    requiredPlan: 'Escala',
    message: 'Impressão de orçamento no plano Escala',
    cta: 'Fazer upgrade para Escala',
  },
  IMPRESSAO_TRADEIN: {
    requiredPlan: 'Escala',
    message: 'Impressão de trade-in no plano Escala',
    cta: 'Fazer upgrade para Escala',
  },
  IMPRESSAO_LISTA_COMPRAS: {
    requiredPlan: 'Escala',
    message: 'Impressão de lista de compras no plano Escala',
    cta: 'Fazer upgrade para Escala',
  },
  IMPRESSAO_FECHAMENTO: {
    requiredPlan: 'Escala',
    message: 'Impressão de fechamento no plano Escala',
    cta: 'Fazer upgrade para Escala',
  },
  IMPRESSAO_TEMPLATES: {
    requiredPlan: 'Império',
    message: 'Templates de impressão no plano Império',
    cta: 'Fazer upgrade para Império',
  },
  IMPRESSAO_GLOBAL_CONFIG: {
    requiredPlan: 'Império',
    message: 'Configuração global de impressão no plano Império',
    cta: 'Fazer upgrade para Império',
  },
  IMPRESSAO_PREVIEW_HTML: {
    requiredPlan: 'Império',
    message: 'Preview HTML no plano Império',
    cta: 'Fazer upgrade para Império',
  },

  // AUDITORIA
  AUDITORIA_LOGS: {
    requiredPlan: 'Império',
    message: 'Auditoria completa no plano Império',
    cta: 'Fazer upgrade para Império',
  },
  AUDITORIA_CRITICOS: {
    requiredPlan: 'Império',
    message: 'Eventos críticos no plano Império',
    cta: 'Fazer upgrade para Império',
  },
  AUDITORIA_POR_USUARIO: {
    requiredPlan: 'Império',
    message: 'Auditoria por usuário no plano Império',
    cta: 'Fazer upgrade para Império',
  },

  // SUGESTOES
  SUGESTOES: {
    requiredPlan: 'Império',
    message: 'Sistema de sugestões no plano Império',
    cta: 'Fazer upgrade para Império',
  },

  // CRM
  CRM_COMPLETO: {
    requiredPlan: 'Império',
    message: 'CRM completo no plano Império',
    cta: 'Fazer upgrade para Império',
  },

  // MULTI-LOJA
  MULTI_LOJA: {
    requiredPlan: 'Império',
    message: 'Multi-loja disponível no plano Império',
    cta: 'Fazer upgrade para Império',
  },
};