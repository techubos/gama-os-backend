export enum TrialStatus {
  PENDING = 'PENDING',
  ACTIVE = 'ACTIVE',
  EXPIRED = 'EXPIRED',
  CONVERTED = 'CONVERTED',
  CANCELLED = 'CANCELLED',
}

export interface TrialLead {
  id: string;
  storeId: string;
  name: string;
  whatsapp: string;
  email: string;
  storeName: string;
  city: string;
  state: string;
  howFound: string;
  businessType: string;
  technicianCount?: string;
  couponCode?: string;
  couponId?: string;
  affiliateId?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmContent?: string;
  ipAddress?: string;
  userAgent?: string;
  confirmationToken?: string;
  tokenExpiresAt?: Date;
  trialStartedAt: Date;
  trialEndsAt: Date;
  trialStatus: TrialStatus;
  emailConfirmedAt?: Date;
  onboardingCompleted: boolean;
  osCreatedCount: number;
  productsCreated: number;
  notes?: string;
  isVip: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateTrialInput {
  name: string;
  whatsapp: string;
  email: string;
  storeName: string;
  city: string;
  state: string;
  howFound: string;
  businessType: string;
  techniciansCount?: string;
  couponCode?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmContent?: string;
  ipAddress?: string;
  userAgent?: string;
  password: string;
}
