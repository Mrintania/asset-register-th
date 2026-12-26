// Words each organisation can change on the settings page. Safe to import from
// client components (they read them with useTerms()).
import type { Role } from "@prisma/client";
import { ROLE_LABEL } from "@/lib/labels";

export interface Terms {
  /** The item's own number (Asset.assetCode). */
  assetCode: string;
  /** The sub-unit an asset belongs to (AssetLocation). */
  section: string;
}

export const DEFAULT_TERMS: Terms = { assetCode: "เลขที่ใบเบิก", section: "แผนก" };
export const TERM_MAX = 30;

export const termsOf = (s: { termAssetCode: string; termSection: string }): Terms => ({
  assetCode: s.termAssetCode || DEFAULT_TERMS.assetCode,
  section: s.termSection || DEFAULT_TERMS.section,
});

/**
 * The separate requisition-number field. Organisations that use the requisition
 * number AS the item number (the original behaviour) don't get a second field
 * with the same name.
 */
export const showsRequisitionNo = (t: Terms) => t.assetCode !== DEFAULT_TERMS.assetCode;

export const roleLabel = (role: Role, t: Terms) => (role === "SECTION" ? `เจ้าหน้าที่${t.section}` : ROLE_LABEL[role]);
