/**
 * LGPD Data Classification System
 * Classificação de dados pessoais conforme LGPD (Lei 13.709/2018)
 *
 * Categorias:
 * - DADOS_PESSOAIS: Informações que identificam uma pessoa
 * - DADOS_PESSOAIS_SENSIVEIS: Informações que podem causar discriminação
 * - DADOS_FINANCEIROS: Informações financeiras
 * - DADOS_ANONIMIZADOS: Dados que não identificam pessoa
 * - DADOS_PUBLICOS: Informações de domínio público
 */

// ==========================================
// CATEGORIAS LGPD
// ==========================================

export enum LgpdCategory {
  DADOS_PESSOAIS = 'DADOS_PESSOAIS',
  DADOS_PESSOAIS_SENSIVEIS = 'DADOS_PESSOAIS_SENSIVEIS',
  DADOS_FINANCEIROS = 'DADOS_FINANCEIROS',
  DADOS_ANONIMIZADOS = 'DADOS_ANONIMIZADOS',
  DADOS_PUBLICOS = 'DADOS_PUBLICOS',
}

/**
 * Base legal para tratamento de dados LGPD
 */
export enum LgpdLegalBasis {
  CONSENT = 'CONSENT',           // Art. 7º, I - Consentimento do titular
  CONTRACT = 'CONTRACT',         // Art. 7º, II - Execução de contrato
  LEGAL_OBLIGATION = 'LEGAL_OBLIGATION', // Art. 7º, II - Obrigação legal
  LEGITIMATE_INTEREST = 'LEGITIMATE_INTEREST', // Art. 7º, IX - Interesse legítimo
  PROTECTION_LIFE = 'PROTECTION_LIFE', // Art. 7º, VI - Proteção da vida
}

// ==========================================
// TIPO POR CAMPO
// ==========================================

export type FieldClassification = {
  field: string;
  category: LgpdCategory;
  legalBasis?: LgpdLegalBasis;
  sensitive?: boolean;
  description?: string;
};

export type ModelClassification = {
  model: string;
  fields: FieldClassification[];
  legalBasis: LgpdLegalBasis;
};

// ==========================================
// CLASSIFICAÇÕES POR MODELO
// ==========================================

export const USER_CLASSIFICATION: ModelClassification = {
  model: 'User',
  legalBasis: LgpdLegalBasis.CONTRACT,
  fields: [
    { field: 'name', category: LgpdCategory.DADOS_PESSOAIS, description: 'Nome completo do funcionário' },
    { field: 'email', category: LgpdCategory.DADOS_PESSOAIS, description: 'Email pessoal/profissional' },
    { field: 'cpf', category: LgpdCategory.DADOS_PESSOAIS_SENSIVEIS, sensitive: true, description: 'CPF é documento de identificação oficial' },
    { field: 'phone', category: LgpdCategory.DADOS_PESSOAIS, description: 'Telefone de contato' },
    { field: 'photo', category: LgpdCategory.DADOS_PESSOAIS, description: 'Imagem que identifica a pessoa' },
    { field: 'hiringDate', category: LgpdCategory.DADOS_PESSOAIS_SENSIVEIS, description: 'Data de admissão' },
    { field: 'baseSalary', category: LgpdCategory.DADOS_FINANCEIROS, description: 'Remuneração do funcionário' },
    { field: 'maxDiscount', category: LgpdCategory.DADOS_PESSOAIS, description: 'Capacidade de desconto' },
    { field: 'lastLoginAt', category: LgpdCategory.DADOS_PESSOAIS, description: 'Registro de acesso' },
    { field: 'deletedAt', category: LgpdCategory.DADOS_PESSOAIS, description: 'Timestamp para Direito ao Esquecimento' },
    { field: 'passwordHash', category: LgpdCategory.DADOS_ANONIMIZADOS, description: 'Hash da senha' },
    { field: 'role', category: LgpdCategory.DADOS_PESSOAIS, description: 'Cargo' },
    { field: 'permissions', category: LgpdCategory.DADOS_PESSOAIS, description: 'Perfil de acesso' },
  ],
};

export const CLIENT_CLASSIFICATION: ModelClassification = {
  model: 'Client',
  legalBasis: LgpdLegalBasis.CONTRACT,
  fields: [
    { field: 'name', category: LgpdCategory.DADOS_PESSOAIS, description: 'Nome completo do cliente' },
    { field: 'email', category: LgpdCategory.DADOS_PESSOAIS, description: 'Email de contato' },
    { field: 'phone', category: LgpdCategory.DADOS_PESSOAIS, description: 'Telefone principal' },
    { field: 'phone2', category: LgpdCategory.DADOS_PESSOAIS, description: 'Telefone secundário' },
    { field: 'cpfCnpj', category: LgpdCategory.DADOS_PESSOAIS_SENSIVEIS, sensitive: true, description: 'CPF/CNPJ identificador oficial' },
    { field: 'birthDate', category: LgpdCategory.DADOS_PESSOAIS_SENSIVEIS, sensitive: true, description: 'Data de nascimento' },
    { field: 'zipCode', category: LgpdCategory.DADOS_PESSOAIS, description: 'CEP' },
    { field: 'street', category: LgpdCategory.DADOS_PESSOAIS, description: 'Endereço' },
    { field: 'number', category: LgpdCategory.DADOS_PESSOAIS, description: 'Número do endereço' },
    { field: 'complement', category: LgpdCategory.DADOS_PESSOAIS, description: 'Complemento' },
    { field: 'neighborhood', category: LgpdCategory.DADOS_PESSOAIS, description: 'Bairro' },
    { field: 'city', category: LgpdCategory.DADOS_PESSOAIS, description: 'Cidade' },
    { field: 'state', category: LgpdCategory.DADOS_PESSOAIS, description: 'Estado' },
    { field: 'notes', category: LgpdCategory.DADOS_PESSOAIS_SENSIVEIS, sensitive: true, description: 'Observações podem conter dados sensíveis' },
    { field: 'source', category: LgpdCategory.DADOS_PESSOAIS, description: 'Origem do lead' },
    { field: 'healthScore', category: LgpdCategory.DADOS_PESSOAIS_SENSIVEIS, sensitive: true, description: 'Score de saúde do cliente CRM' },
    { field: 'healthStatus', category: LgpdCategory.DADOS_PESSOAIS_SENSIVEIS, sensitive: true, description: 'Status de saúde do cliente' },
    { field: 'lastActivityAt', category: LgpdCategory.DADOS_PESSOAIS, description: 'Última atividade' },
    { field: 'inactiveSince', category: LgpdCategory.DADOS_PESSOAIS, description: 'Timestamp de inatividade' },
    { field: 'reactivatedAt', category: LgpdCategory.DADOS_PESSOAIS, description: 'Data de reativação' },
    { field: 'portalToken', category: LgpdCategory.DADOS_ANONIMIZADOS, description: 'Token de acesso' },
  ],
};

export const SERVICE_ORDER_CLASSIFICATION: ModelClassification = {
  model: 'ServiceOrder',
  legalBasis: LgpdLegalBasis.CONTRACT,
  fields: [
    { field: 'clientId', category: LgpdCategory.DADOS_PESSOAIS, description: 'Referência ao cliente' },
    { field: 'technicianId', category: LgpdCategory.DADOS_PESSOAIS, description: 'Técnico responsável' },
    { field: 'deviceImei', category: LgpdCategory.DADOS_PESSOAIS_SENSIVEIS, sensitive: true, description: 'IMEI identificador único' },
    { field: 'deviceSerialNumber', category: LgpdCategory.DADOS_PESSOAIS_SENSIVEIS, sensitive: true, description: 'Número de série' },
    { field: 'devicePassword', category: LgpdCategory.DADOS_PESSOAIS_SENSIVEIS, sensitive: true, description: 'Senha do dispositivo' },
    { field: 'unlockPattern', category: LgpdCategory.DADOS_PESSOAIS_SENSIVEIS, sensitive: true, description: 'Padrão de desbloqueio' },
    { field: 'reportedIssue', category: LgpdCategory.DADOS_PESSOAIS_SENSIVEIS, sensitive: true, description: 'Defeito relatado' },
    { field: 'diagnosis', category: LgpdCategory.DADOS_PESSOAIS_SENSIVEIS, sensitive: true, description: 'Diagnóstico técnico' },
    { field: 'solution', category: LgpdCategory.DADOS_PESSOAIS, description: 'Solução aplicada' },
    { field: 'internalNotes', category: LgpdCategory.DADOS_PESSOAIS_SENSIVEIS, sensitive: true, description: 'Notas internas' },
    { field: 'laborCost', category: LgpdCategory.DADOS_FINANCEIROS, description: 'Mão de obra' },
    { field: 'partsCost', category: LgpdCategory.DADOS_FINANCEIROS, description: 'Custo de peças' },
    { field: 'discount', category: LgpdCategory.DADOS_FINANCEIROS, description: 'Desconto' },
    { field: 'additionalCost', category: LgpdCategory.DADOS_FINANCEIROS, description: 'Custos adicionais' },
    { field: 'totalAmount', category: LgpdCategory.DADOS_FINANCEIROS, description: 'Valor total' },
    { field: 'paidAmount', category: LgpdCategory.DADOS_FINANCEIROS, description: 'Valor pago' },
    { field: 'publicToken', category: LgpdCategory.DADOS_ANONIMIZADOS, description: 'Token público' },
    { field: 'rejectionReason', category: LgpdCategory.DADOS_PESSOAIS, description: 'Motivo de perda' },
    { field: 'lastContactAt', category: LgpdCategory.DADOS_PESSOAIS, description: 'Último contato' },
  ],
};

export const PAYMENT_CLASSIFICATION: ModelClassification = {
  model: 'Payment',
  legalBasis: LgpdLegalBasis.CONTRACT,
  fields: [
    { field: 'amount', category: LgpdCategory.DADOS_FINANCEIROS, description: 'Valor do pagamento' },
    { field: 'method', category: LgpdCategory.DADOS_FINANCEIROS, description: 'Método de pagamento' },
    { field: 'feePercentage', category: LgpdCategory.DADOS_FINANCEIROS, description: 'Percentual da taxa' },
    { field: 'feeAmount', category: LgpdCategory.DADOS_FINANCEIROS, description: 'Valor da taxa' },
    { field: 'netAmount', category: LgpdCategory.DADOS_FINANCEIROS, description: 'Valor líquido' },
    { field: 'installments', category: LgpdCategory.DADOS_FINANCEIROS, description: 'Parcelamento' },
    { field: 'reference', category: LgpdCategory.DADOS_FINANCEIROS, description: 'Número de transação' },
    { field: 'receivedBy', category: LgpdCategory.DADOS_PESSOAIS, description: 'Quem recebeu' },
    { field: 'machineNameSnapshot', category: LgpdCategory.DADOS_PESSOAIS, description: 'Máquina de cartão' },
    { field: 'operatorSnapshot', category: LgpdCategory.DADOS_PESSOAIS, description: 'Operadora' },
  ],
};

export const SALE_CLASSIFICATION: ModelClassification = {
  model: 'Sale',
  legalBasis: LgpdLegalBasis.CONTRACT,
  fields: [
    { field: 'clientId', category: LgpdCategory.DADOS_PESSOAIS, description: 'Cliente' },
    { field: 'sellerId', category: LgpdCategory.DADOS_PESSOAIS, description: 'Vendedor' },
    { field: 'grossAmount', category: LgpdCategory.DADOS_FINANCEIROS, description: 'Valor bruto' },
    { field: 'discount', category: LgpdCategory.DADOS_FINANCEIROS, description: 'Desconto' },
    { field: 'netAmount', category: LgpdCategory.DADOS_FINANCEIROS, description: 'Valor líquido' },
    { field: 'costAmount', category: LgpdCategory.DADOS_FINANCEIROS, description: 'Custo' },
    { field: 'tradeIn', category: LgpdCategory.DADOS_FINANCEIROS, description: 'Dados de troca' },
    { field: 'notes', category: LgpdCategory.DADOS_PESSOAIS_SENSIVEIS, sensitive: true, description: 'Observações' },
  ],
};

export const DEVICE_PURCHASE_CLASSIFICATION: ModelClassification = {
  model: 'DevicePurchase',
  legalBasis: LgpdLegalBasis.CONTRACT,
  fields: [
    { field: 'sellerName', category: LgpdCategory.DADOS_PESSOAIS, description: 'Nome do vendedor' },
    { field: 'sellerCpf', category: LgpdCategory.DADOS_PESSOAIS_SENSIVEIS, sensitive: true, description: 'CPF do vendedor' },
    { field: 'paidAmount', category: LgpdCategory.DADOS_FINANCEIROS, description: 'Valor pago' },
    { field: 'expectedSalePrice', category: LgpdCategory.DADOS_FINANCEIROS, description: 'Preço esperado' },
    { field: 'notes', category: LgpdCategory.DADOS_PESSOAIS_SENSIVEIS, sensitive: true, description: 'Observações' },
  ],
};

export const DEVICE_TRADE_IN_CLASSIFICATION: ModelClassification = {
  model: 'DeviceTradeIn',
  legalBasis: LgpdLegalBasis.CONTRACT,
  fields: [
    { field: 'clientId', category: LgpdCategory.DADOS_PESSOAIS, description: 'Cliente' },
    { field: 'creditValue', category: LgpdCategory.DADOS_FINANCEIROS, description: 'Valor de crédito' },
    { field: 'notes', category: LgpdCategory.DADOS_PESSOAIS_SENSIVEIS, sensitive: true, description: 'Observações' },
  ],
};

export const DEVICE_UNIT_CLASSIFICATION: ModelClassification = {
  model: 'DeviceUnit',
  legalBasis: LgpdLegalBasis.CONTRACT,
  fields: [
    { field: 'imei', category: LgpdCategory.DADOS_PESSOAIS_SENSIVEIS, sensitive: true, description: 'IMEI identificador único' },
    { field: 'serialNumber', category: LgpdCategory.DADOS_PESSOAIS_SENSIVEIS, sensitive: true, description: 'Número de série' },
    { field: 'costPrice', category: LgpdCategory.DADOS_FINANCEIROS, description: 'Preço de custo' },
    { field: 'salePrice', category: LgpdCategory.DADOS_FINANCEIROS, description: 'Preço de venda' },
    { field: 'notes', category: LgpdCategory.DADOS_PESSOAIS_SENSIVEIS, sensitive: true, description: 'Observações' },
  ],
};

export const AUDIT_LOG_CLASSIFICATION: ModelClassification = {
  model: 'AuditLog',
  legalBasis: LgpdLegalBasis.LEGITIMATE_INTEREST,
  fields: [
    { field: 'userId', category: LgpdCategory.DADOS_PESSOAIS, description: 'Usuário' },
    { field: 'ipAddress', category: LgpdCategory.DADOS_PESSOAIS, description: 'IP de origem' },
    { field: 'userAgent', category: LgpdCategory.DADOS_PESSOAIS, description: 'Navegador/dispositivo' },
    { field: 'previousData', category: LgpdCategory.DADOS_PESSOAIS_SENSIVEIS, sensitive: true, description: 'Dados anteriores' },
    { field: 'newData', category: LgpdCategory.DADOS_PESSOAIS_SENSIVEIS, sensitive: true, description: 'Novos dados' },
    { field: 'financialImpactCents', category: LgpdCategory.DADOS_FINANCEIROS, description: 'Impacto financeiro' },
  ],
};

export const SECURITY_EVENT_CLASSIFICATION: ModelClassification = {
  model: 'SecurityEvent',
  legalBasis: LgpdLegalBasis.LEGITIMATE_INTEREST,
  fields: [
    { field: 'emailHash', category: LgpdCategory.DADOS_ANONIMIZADOS, description: 'Hash de email' },
    { field: 'userId', category: LgpdCategory.DADOS_PESSOAIS, description: 'Usuário' },
    { field: 'storeId', category: LgpdCategory.DADOS_PESSOAIS, description: 'Loja' },
    { field: 'storeSlug', category: LgpdCategory.DADOS_PESSOAIS, description: 'Identificador da loja' },
    { field: 'tokenHash', category: LgpdCategory.DADOS_ANONIMIZADOS, description: 'Hash do token' },
    { field: 'reason', category: LgpdCategory.DADOS_PESSOAIS_SENSIVEIS, sensitive: true, description: 'Motivo' },
    { field: 'ipAddress', category: LgpdCategory.DADOS_PESSOAIS, description: 'IP de origem' },
    { field: 'userAgent', category: LgpdCategory.DADOS_PESSOAIS, description: 'Navegador/dispositivo' },
  ],
};

export const STORE_CONSENT_CLASSIFICATION: ModelClassification = {
  model: 'StoreConsent',
  legalBasis: LgpdLegalBasis.CONSENT,
  fields: [
    { field: 'consentType', category: LgpdCategory.DADOS_PESSOAIS, description: 'Tipo de consentimento' },
    { field: 'granted', category: LgpdCategory.DADOS_PESSOAIS, description: 'Status de consentimento' },
    { field: 'grantedAt', category: LgpdCategory.DADOS_PESSOAIS, description: 'Data do consentimento' },
    { field: 'revokedAt', category: LgpdCategory.DADOS_PESSOAIS, description: 'Data de revogação' },
    { field: 'ipAddress', category: LgpdCategory.DADOS_PESSOAIS, description: 'IP no momento do consentimento' },
    { field: 'userAgent', category: LgpdCategory.DADOS_PESSOAIS, description: 'Navegador/dispositivo' },
    { field: 'termsVersion', category: LgpdCategory.DADOS_PESSOAIS, description: 'Versão dos termos' },
  ],
};

export const CLIENT_INTERACTION_CLASSIFICATION: ModelClassification = {
  model: 'ClientInteraction',
  legalBasis: LgpdLegalBasis.CONTRACT,
  fields: [
    { field: 'type', category: LgpdCategory.DADOS_PESSOAIS, description: 'Tipo de interação' },
    { field: 'content', category: LgpdCategory.DADOS_PESSOAIS_SENSIVEIS, sensitive: true, description: 'Conteúdo da interação' },
    { field: 'clientId', category: LgpdCategory.DADOS_PESSOAIS, description: 'Cliente' },
    { field: 'userId', category: LgpdCategory.DADOS_PESSOAIS, description: 'Autor da interação' },
  ],
};

// ==========================================
// MAPA COMPLETO DE CLASSIFICAÇÕES
// ==========================================

export const LGPD_CLASSIFICATIONS: Record<string, ModelClassification> = {
  User: USER_CLASSIFICATION,
  Client: CLIENT_CLASSIFICATION,
  ServiceOrder: SERVICE_ORDER_CLASSIFICATION,
  Payment: PAYMENT_CLASSIFICATION,
  Sale: SALE_CLASSIFICATION,
  DevicePurchase: DEVICE_PURCHASE_CLASSIFICATION,
  DeviceTradeIn: DEVICE_TRADE_IN_CLASSIFICATION,
  DeviceUnit: DEVICE_UNIT_CLASSIFICATION,
  AuditLog: AUDIT_LOG_CLASSIFICATION,
  SecurityEvent: SECURITY_EVENT_CLASSIFICATION,
  StoreConsent: STORE_CONSENT_CLASSIFICATION,
  ClientInteraction: CLIENT_INTERACTION_CLASSIFICATION,
};

// ==========================================
// HELPERS
// ==========================================

/**
 * Verifica se um modelo tem dados pessoais sensíveis
 */
export function hasSensitiveData(modelName: string): boolean {
  const classification = LGPD_CLASSIFICATIONS[modelName];
  if (!classification) return false;
  return classification.fields.some(f => f.sensitive);
}

/**
 * Verifica se um modelo tem dados financeiros
 */
export function hasFinancialData(modelName: string): boolean {
  const classification = LGPD_CLASSIFICATIONS[modelName];
  if (!classification) return false;
  return classification.fields.some(f => f.category === LgpdCategory.DADOS_FINANCEIROS);
}

/**
 * Retorna todos os campos sensíveis de um modelo
 */
export function getSensitiveFields(modelName: string): string[] {
  const classification = LGPD_CLASSIFICATIONS[modelName];
  if (!classification) return [];
  return classification.fields.filter(f => f.sensitive).map(f => f.field);
}

/**
 * Retorna a base legal de um modelo
 */
export function getLegalBasis(modelName: string): LgpdLegalBasis | undefined {
  const classification = LGPD_CLASSIFICATIONS[modelName];
  return classification?.legalBasis;
}

/**
 * Retorna todos os campos pessoais de um modelo
 */
export function getPersonalFields(modelName: string): string[] {
  const classification = LGPD_CLASSIFICATIONS[modelName];
  if (!classification) return [];
  return classification.fields
    .filter(f => f.category === LgpdCategory.DADOS_PESSOAIS || f.category === LgpdCategory.DADOS_PESSOAIS_SENSIVEIS)
    .map(f => f.field);
}
