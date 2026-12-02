// Only generated, absolute affiliate destinations bypass Router resolution.
// Internal, malformed and unrelated links must keep original Link behavior.
export function isPublicAmazonAffiliateHref(value:string):boolean {
  return /^https:\/\/www\.amazon\.(?:com|ca|co\.uk|de|it|fr|es)\/dp\/[A-Z0-9]{10}\?tag=[a-z0-9][a-z0-9_-]{1,79}$/i.test(value);
}

export const AMAZON_PRIMARY_CTA_LABEL = "View on Amazon";
export const BROWSE_PICKS_LABEL = "Browse Picks";
export const HOME_HERO_EYEBROW = "Buying Guides & Curated Picks";
export const HOME_HERO_TITLE =
  "Research products with confidence before you buy on Amazon.";
export const DEALS_PAGE_TITLE = "Browse Curated Product Picks";

export const INLINE_AFFILIATE_DISCLOSURE =
  "Affiliate disclosure: As an Amazon Associate, we earn from qualifying purchases. DealsRky may earn a commission when you continue through eligible product links and make a purchase. Final pricing and availability are always shown on the retailer page.";

export const AMAZON_DESTINATION_NOTE =
  "You will leave DealsRky and continue to Amazon for current pricing, delivery details, reviews, and checkout.";
