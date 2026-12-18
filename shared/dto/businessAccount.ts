import type { BusinessAccount } from "../schema";
import type { EmbedHostSeen } from "../embedHosts";

// Product tier type
export type ProductTier = 'chroney' | 'jewelry_showcase' | 'jewelry_showcase_chroney';

export const isJewelryTier = (tier: ProductTier | string | null | undefined) =>
  tier === 'jewelry_showcase' || tier === 'jewelry_showcase_chroney';

/** Jewelry Showcase (Vista) is really on: a jewellery tier and, next to Website chat, the showcase switch on (same rule as the sidebar). */
export const isVistaOn = (ba: { productTier: ProductTier | string | null | undefined; jewelryShowcaseEnabled: boolean }) =>
  isJewelryTier(ba.productTier) && (ba.productTier === 'jewelry_showcase' || ba.jewelryShowcaseEnabled);

// System mode type - controls visible features for business users
export type SystemMode = 'full' | 'essential';

// BusinessAccountDto with normalized boolean feature flags for API/client
export type BusinessAccountDto = Omit<BusinessAccount, "shopifyEnabled" | "wooCommerceEnabled" | "answerCheckingEnabled" | "appointmentsEnabled" | "voiceModeEnabled" | "visualSearchEnabled" | "jewelryShowcaseEnabled" | "designStudioEnabled" | "supportTicketsEnabled" | "whatsappEnabled" | "instagramEnabled" | "facebookEnabled" | "chroneyEnabled" | "k12EducationEnabled" | "k12ImageUploadEnabled" | "k12ContentOnlyMode" | "k12VerbatimContentMode" | "jobPortalEnabled" | "demoOrdersEnabled" | "whatsappMarketingEnabled" | "leadsExportEnabled" | "leadPhoneMaskingEnabled" | "aiCallingEnabled" | "systemMode"> & {
  shopifyEnabled: boolean;
  wooCommerceEnabled: boolean;
  answerCheckingEnabled: boolean;
  appointmentsEnabled: boolean;
  voiceModeEnabled: boolean;
  visualSearchEnabled: boolean;
  jewelryShowcaseEnabled: boolean;
  designStudioEnabled: boolean;
  supportTicketsEnabled: boolean;
  whatsappEnabled: boolean;
  instagramEnabled: boolean;
  facebookEnabled: boolean;
  chroneyEnabled: boolean;
  k12EducationEnabled: boolean;
  k12ImageUploadEnabled: boolean;
  k12ContentOnlyMode: boolean;
  k12VerbatimContentMode: boolean;
  jobPortalEnabled: boolean;
  demoOrdersEnabled: boolean;
  whatsappMarketingEnabled: boolean;
  leadsExportEnabled: boolean;
  leadPhoneMaskingEnabled: boolean;
  aiCallingEnabled: boolean; // AI Calling (B)
  productTier: ProductTier;
  systemMode: SystemMode;
  isLive?: boolean;
  /** Super admin lists: when the account was last really used, and where (see server/services/accountActivity.ts). */
  lastActiveAt?: string | null;
  lastActiveChannel?: string | null;
  /** Super admin lists: sites where the website chat was really seen, newest first (server/services/embedHosts.ts). */
  embedHosts?: EmbedHostSeen[];
  embedHostCount?: number;
};

// Convert database BusinessAccount (text flags) to BusinessAccountDto (boolean flags)
export function toBusinessAccountDto(account: BusinessAccount): BusinessAccountDto {
  return {
    ...account,
    shopifyEnabled: account.shopifyEnabled === "true",
    wooCommerceEnabled: account.wooCommerceEnabled === "true",
    answerCheckingEnabled: account.answerCheckingEnabled === "true",
    appointmentsEnabled: account.appointmentsEnabled === "true",
    voiceModeEnabled: account.voiceModeEnabled === "true",
    visualSearchEnabled: account.visualSearchEnabled === "true",
    jewelryShowcaseEnabled: account.jewelryShowcaseEnabled === "true",
    designStudioEnabled: account.designStudioEnabled === "true",
    supportTicketsEnabled: account.supportTicketsEnabled === "true",
    whatsappEnabled: account.whatsappEnabled === "true",
    instagramEnabled: account.instagramEnabled === "true",
    facebookEnabled: account.facebookEnabled === "true",
    chroneyEnabled: account.chroneyEnabled === "true",
    k12EducationEnabled: account.k12EducationEnabled === "true",
    k12ImageUploadEnabled: account.k12ImageUploadEnabled === "true",
    k12ContentOnlyMode: account.k12ContentOnlyMode === "true",
    k12VerbatimContentMode: account.k12VerbatimContentMode === "true",
    jobPortalEnabled: account.jobPortalEnabled === "true",
    demoOrdersEnabled: account.demoOrdersEnabled === "true",
    whatsappMarketingEnabled: account.whatsappMarketingEnabled === "true",
    leadsExportEnabled: account.leadsExportEnabled === "true",
    leadPhoneMaskingEnabled: account.leadPhoneMaskingEnabled === "true",
    aiCallingEnabled: account.aiCallingEnabled === "true",
    productTier: (account.productTier || 'chroney') as ProductTier,
    systemMode: (account.systemMode || 'full') as SystemMode,
  };
}

// Convert BusinessAccountDto (boolean flags) back to database format (text flags)
export function fromBusinessAccountDto(dto: BusinessAccountDto): BusinessAccount {
  return {
    ...dto,
    shopifyEnabled: dto.shopifyEnabled ? "true" : "false",
    wooCommerceEnabled: dto.wooCommerceEnabled ? "true" : "false",
    answerCheckingEnabled: dto.answerCheckingEnabled ? "true" : "false",
    appointmentsEnabled: dto.appointmentsEnabled ? "true" : "false",
    voiceModeEnabled: dto.voiceModeEnabled ? "true" : "false",
    visualSearchEnabled: dto.visualSearchEnabled ? "true" : "false",
    jewelryShowcaseEnabled: dto.jewelryShowcaseEnabled ? "true" : "false",
    designStudioEnabled: dto.designStudioEnabled ? "true" : "false",
    supportTicketsEnabled: dto.supportTicketsEnabled ? "true" : "false",
    whatsappEnabled: dto.whatsappEnabled ? "true" : "false",
    instagramEnabled: dto.instagramEnabled ? "true" : "false",
    facebookEnabled: dto.facebookEnabled ? "true" : "false",
    chroneyEnabled: dto.chroneyEnabled ? "true" : "false",
    k12EducationEnabled: dto.k12EducationEnabled ? "true" : "false",
    k12ImageUploadEnabled: dto.k12ImageUploadEnabled ? "true" : "false",
    k12ContentOnlyMode: dto.k12ContentOnlyMode ? "true" : "false",
    k12VerbatimContentMode: dto.k12VerbatimContentMode ? "true" : "false",
    jobPortalEnabled: dto.jobPortalEnabled ? "true" : "false",
    demoOrdersEnabled: dto.demoOrdersEnabled ? "true" : "false",
    whatsappMarketingEnabled: dto.whatsappMarketingEnabled ? "true" : "false",
    leadsExportEnabled: dto.leadsExportEnabled ? "true" : "false",
    leadPhoneMaskingEnabled: dto.leadPhoneMaskingEnabled ? "true" : "false",
    aiCallingEnabled: dto.aiCallingEnabled ? "true" : "false",
    systemMode: dto.systemMode || 'full',
  };
}
