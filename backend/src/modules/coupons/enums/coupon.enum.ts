export enum CouponType {
  DISCOUNT_PCT = 'DISCOUNT_PCT',      // desconto percentual
  EXTRA_DAYS = 'EXTRA_DAYS',          // dias grátis extras
  CREDIT = 'CREDIT',                  // crédito em R$
  REFERRAL_STORE = 'REFERRAL_STORE',  // indicação entre lojistas
  INFLUENCER = 'INFLUENCER',          // cupom de influencer com comissão
}

export enum AffiliateStatus {
  ACTIVE = 'ACTIVE',
  PAUSED = 'PAUSED',
  TERMINATED = 'TERMINATED',
}

export enum AffiliateCommissionStatus {
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  PAID = 'PAID',
  CANCELLED = 'CANCELLED',
}